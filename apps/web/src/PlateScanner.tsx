import { demoVehicles, findDemoVehicle } from './data/demoVehicles';
import { useEffect, useRef, useState } from 'react';
import { scanPlate, lookupInspectionHistory, lookupDemoVehicle, listInspections, requestAPI, type VehicleHistory, type DemoRegistryVehicle } from './data/apiClient';

export function PlateScanner({onFound}:{onFound:(number:string,history:VehicleHistory|null,demo?:ReturnType<typeof findDemoVehicle>)=>void}){
  const [camera,setCamera]=useState<MediaStream|null>(null);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [number,setNumber]=useState('');
  const [history,setHistory]=useState<VehicleHistory|null>(null);
  const [registry,setRegistry]=useState<DemoRegistryVehicle|null>(null);
  const [drivers,setDrivers]=useState<{name:string;reference:string}[]>([]);
  const lookupVersion=useRef(0);
  const [photo,setPhoto]=useState<File|null>(null);
  const [preview,setPreview]=useState('');
  const video=useRef<HTMLVideoElement>(null);
  const file=useRef<HTMLInputElement>(null);
  useEffect(()=>{if(video.current)video.current.srcObject=camera;
    return ()=>camera?.getTracks().forEach(t=>t.stop());},[camera]);
  useEffect(()=>{
    if(!photo){setPreview('');return;}
    const url=URL.createObjectURL(photo);setPreview(url);
    return ()=>URL.revokeObjectURL(url);
  },[photo]);
  const start=async()=>{
    setMessage('');
    try{if(!navigator.mediaDevices?.getUserMedia)throw new Error();
      setCamera(await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'user'}},audio:false}));}
    catch{setMessage('Camera unavailable. Choose a photo instead.');}
  };
  const find=async(registration:string)=>{
    const version=++lookupVersion.current;
    setBusy(true);setHistory(null);setRegistry(null);setDrivers([]);setMessage('');
    const clean=registration.toUpperCase().replace(/[^A-Z0-9]/g,'');
    if(!clean){setBusy(false);return;}
    setNumber(clean);
    if(/\d{4}$/.test(clean)){
      try{
        const record=await lookupDemoVehicle(clean.slice(-4),clean);
        setRegistry(record);
        const category=record.type==='Car'||record.type==='SUV'?'Car':record.type==='Bus'?'Passenger bus':'';
        onFound(clean,null,{registration_number:clean,vehicle_category:category,vehicle_make:'',vehicle_model:record.model,model_year:'',color:''});
        setMessage('Fictional demo registry record found.');setBusy(false);return;
      }catch{/* No matching demo record or demo service unavailable. Continue with inspection history. */}
    }
    const demo=findDemoVehicle(clean);
    if(demo){onFound(clean,null,demo);setMessage('Demo vehicle details filled. Review before saving.');setBusy(false);return;}
    void (async()=>{
      try{
        const inspections=await listInspections();
        const matches=inspections.filter(i=>i.vehicle?.registration_number?.toUpperCase().replace(/[^A-Z0-9]/g,'')===clean).slice(0,5);
        const details=await Promise.all(matches.map(i=>requestAPI<{reference_number:string;persons:{person_type:string;display_name:string}[]}>('/cash-goods/inspection/'+i.id)));
        if(version===lookupVersion.current)setDrivers(details.flatMap(d=>(d.persons??[])
          .filter(p=>p.person_type==='driver'&&p.display_name)
          .map(p=>({name:p.display_name,reference:d.reference_number}))));
      }catch{/* Driver history may be unavailable; never infer a name from the plate. */}
    })();
    try{
      const result=await lookupInspectionHistory(clean);
      setHistory(result);onFound(clean,result);
      setMessage(result.total_inspections?'Vehicle history retrieved. Verify the number and details.':'No previous inspections found. Vehicle number filled.');
    }catch(e){onFound(clean,null);setMessage('Number filled. '+(e instanceof Error?e.message:'History could not be loaded.'));}
    finally{setBusy(false);}
  };
  const scan=async(image:File)=>{
    setCamera(null);setPhoto(image);setBusy(true);setMessage('Reading number plate…');setHistory(null);setRegistry(null);
    try{const result=await scanPlate(image);
      if(!result.detected_plate_text){setMessage('No plate read. Try a clearer photo or enter the number manually.');return;}
      await find(result.detected_plate_text);
    }catch(e){setMessage(e instanceof Error?e.message:'Plate scan failed.');}
    finally{setBusy(false);}
  };
  const liveScan=useRef<(image:File)=>Promise<void>>(async()=>{});
  liveScan.current=async(image)=>{
    try{
      const result=await scanPlate(image);
      if(result.detected_plate_text){
        setPhoto(image);
        setCamera(null);setBusy(true);await find(result.detected_plate_text);
      }else if(result.processing_status==='easyocr_not_available'){
        setCamera(null);setMessage('Plate OCR is unavailable on the server.');
      }
    }catch(e){setCamera(null);setMessage(e instanceof Error?e.message:'Live scan failed.');}
  };
  useEffect(()=>{
    if(!camera)return;
    let scanning=false;
    const timer=window.setInterval(()=>{
      const v=video.current;
      if(scanning||!v?.videoWidth)return;
      scanning=true;
      const canvas=document.createElement('canvas');canvas.width=v.videoWidth;canvas.height=v.videoHeight;
      canvas.getContext('2d')?.drawImage(v,0,0);
      canvas.toBlob(blob=>{
        if(!blob){scanning=false;return;}
        void liveScan.current(new File([blob],'live-plate.jpg',{type:'image/jpeg'}))
          .finally(()=>{scanning=false;});
      },'image/jpeg',.9);
    },6000);
    return ()=>window.clearInterval(timer);
  },[camera]);
  const capture=()=>{
    const v=video.current;if(!v?.videoWidth){setMessage('Camera is not ready yet.');return;}
    const canvas=document.createElement('canvas');canvas.width=v.videoWidth;canvas.height=v.videoHeight;
    canvas.getContext('2d')?.drawImage(v,0,0);
    canvas.toBlob(blob=>{if(blob)void scan(new File([blob],'plate.jpg',{type:'image/jpeg'}));},'image/jpeg',.95);
  };
  return <section className="form-section panel" style={{padding:16,marginBottom:16}}>
    <h3>Scan vehicle number</h3><p>Capture or choose a plate photo, verify the detected number, then fetch available details.</p>
    <div className="form-actions">
      <button type="button" className="btn primary" disabled={busy} onClick={()=>void start()}>Open front camera</button>
      <button type="button" className="btn secondary" disabled={busy} onClick={()=>file.current?.click()}>Choose photo</button>
      <input ref={file} hidden type="file" accept="image/jpeg,image/png" capture="environment"
        onChange={e=>{const f=e.target.files?.[0];if(f)void scan(f);e.target.value='';}}/>
    </div>
    {camera&&<div><p role="status">Front camera live · scanning every 6 seconds. Keep the plate in view.</p><video ref={video} autoPlay playsInline muted style={{width:'100%',maxWidth:420}}/>
      <button type="button" className="btn primary" onClick={capture}>Capture and scan</button>
      <button type="button" className="btn secondary" onClick={()=>setCamera(null)}>Close camera</button></div>}
    {preview&&<img src={preview} alt="Captured vehicle plate" style={{maxWidth:'100%',maxHeight:240,objectFit:'contain'}}/>}
    <label>Demo vehicle (optional)<select defaultValue="" onChange={e=>{setPhoto(null);if(e.target.value)void find(e.target.value);}}><option value="">Choose a demo plate</option>{demoVehicles.map(v=><option key={v.registration_number} value={v.registration_number}>{v.registration_number} · {v.vehicle_make}</option>)}
      <option value="KA01AA1234">KA 01 AA 1234 · Demo owner record</option><option value="KA03AA1234">KA 03 AA 1234 · Demo owner record</option></select></label><label>Detected number (editable)<input value={number} onChange={e=>{++lookupVersion.current;setNumber(e.target.value.toUpperCase());setRegistry(null);setHistory(null);setDrivers([]);setPhoto(null);}}/></label>
    <button type="button" className="btn secondary" disabled={busy||!number.trim()} onClick={()=>void find(number)}>Fetch vehicle and owner details</button>
    {busy&&<p role="status">Processing…</p>}{message&&<p role="status">{message}</p>}
    {registry&&<article className="panel form-section"><h3>Vehicle and owner details · Fictional demo</h3>
      <dl>{Object.entries({'Registration':registry.registration,'Owner name':registry.owner,'Recorded demo driver':registry.driver_name??'Not recorded','Vehicle type':registry.type,
        'Model':registry.model,'Registration status':registry.registration_status,'Insurance status':registry.insurance_status,
        'Fitness status':registry.fitness_status}).map(([label,value])=><div key={label}><dt><strong>{label}</strong></dt><dd>{value}</dd></div>)}</dl>
    </article>}
    {drivers.length>0&&<article className="panel form-section"><h3>Previously recorded drivers</h3>
      {drivers.map((d,i)=><p key={i}><strong>{d.name}</strong> · Inspection {d.reference}</p>)}
      <small>These names came from previous inspections. Confirm the current driver separately.</small>
    </article>}
    {history&&<article><strong>{history.registration_number}</strong>
      <p>{[history.vehicle_make,history.vehicle_model,history.vehicle_category].filter(Boolean).join(' · ')||'Vehicle details unavailable'}</p>
      <p>{history.total_inspections} previous inspections</p>
      {history.records.map(r=><p key={r.inspection_id}>{r.reference_number} · {r.status} · {r.checkpost_name}</p>)}</article>}
  </section>;
}

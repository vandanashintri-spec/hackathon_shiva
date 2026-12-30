import { createPortal } from 'react-dom';
import { DemoPhotoReview } from './DemoPhotoReview';
import { useInspectionPhotos, ReportPhotoGallery } from './InspectionPhotoGallery';
import { useEffect, useRef, useState } from 'react';
import {
  listInspections, uploadEvidence, savePhotoReview, lookupDemoVehicle,
  requestAPI, loadEvidenceContent, type APIInspection,
} from './data/apiClient';

type Outcome = 'suspicious'|'not_detected';

export function PhotoReviewScreen({onNewInspection}:{onNewInspection:()=>void}) {
  const [demo,setDemo]=useState(false);
  return <>
    <div className="form-actions">
      <button className="btn secondary" onClick={()=>setDemo(d=>!d)}>{demo?'Switch to saved inspections':'Try demo photo review'}</button>
      {!demo&&<button className="btn primary" onClick={onNewInspection}>Create vehicle inspection</button>}
    </div>
    {demo?<DemoPhotoReview/>:<LivePhotoReview onNewInspection={onNewInspection}/>}
  </>;
}
function LivePhotoReview({onNewInspection}:{onNewInspection:()=>void}) {
  const [inspections,setInspections]=useState<APIInspection[]>([]);
  const [inspectionId,setInspectionId]=useState('');
  const [loading,setLoading]=useState(true);
  const [loadError,setLoadError]=useState('');
  const [reload,setReload]=useState(0);
  const [file,setFile]=useState<File|null>(null);
  const [existing,setExisting]=useState('');
  const [available,setAvailable]=useState<{id:string;evidence_reference:string;mime_type:string;inspection_id:string|null}[]>([]);
  const [evidenceError,setEvidenceError]=useState('');
  const [preview,setPreview]=useState('');
  const [outcome,setOutcome]=useState<Outcome|null>(null);
  const [revision,setRevision]=useState(0);
  const [printPreview,setPrintPreview]=useState(false);
  const {photos,error:photoError}=useInspectionPhotos(inspectionId,revision);
  const [remarks,setRemarks]=useState('');
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [details,setDetails]=useState<Record<string,string>|null>(null);
  const [camera,setCamera]=useState<MediaStream|null>(null);
  const remarksInput=useRef<HTMLTextAreaElement>(null);
  const video=useRef<HTMLVideoElement>(null);
  const uploaded=useRef<string|null>(null);
  const selected=inspections.find(i=>i.id===inspectionId);
  const registration=selected?.vehicle?.registration_number??'';
  useEffect(()=>{
    let cancelled=false;
    setLoading(true);setLoadError('');
    listInspections().then(rows=>{if(!cancelled)setInspections(rows);})
      .catch(e=>{if(!cancelled)setLoadError(e instanceof Error?e.message:'Could not load inspections.');})
      .finally(()=>{if(!cancelled)setLoading(false);});
    return ()=>{cancelled=true;};
  },[reload]);
  useEffect(()=>{
    let active=true;
    setAvailable([]);setEvidenceError('');
    if(inspectionId)void requestAPI<{id:string;evidence_reference:string;mime_type:string;inspection_id:string|null}[]>('/evidence-repository?limit=500')
      .then(rows=>{if(active)setAvailable(rows.filter(r=>r.inspection_id===inspectionId&&r.mime_type.startsWith('image/')));})
      .catch(e=>{if(active)setEvidenceError(e instanceof Error?e.message:'Could not load uploaded photos.');});
    return ()=>{active=false;};
  },[inspectionId]);
  useEffect(()=>{
    let active=true;let url='';
    setPreview('');
    if(file){url=URL.createObjectURL(file);setPreview(url);}
    else if(existing)void loadEvidenceContent(existing).then(blob=>{
      if(active){url=URL.createObjectURL(blob);setPreview(url);}
    }).catch(e=>{if(active)setMessage(e instanceof Error?e.message:'Could not preview photo.');});
    return ()=>{active=false;if(url)URL.revokeObjectURL(url);};
  },[file,existing]);
  useEffect(()=>{if(video.current)video.current.srcObject=camera;
    return ()=>camera?.getTracks().forEach(t=>t.stop());},[camera]);
  const selectFile=(next:File|null)=>{
    setFile(next);setExisting('');setOutcome(null);setMessage('');uploaded.current=null;
  };
  const startCamera=async()=>{
    try{setCamera(await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'},audio:false}));}
    catch{setMessage('Camera unavailable. Choose an image instead.');}
  };
  const capture=()=>{
    const v=video.current;if(!v?.videoWidth)return;
    const canvas=document.createElement('canvas');canvas.width=v.videoWidth;canvas.height=v.videoHeight;
    canvas.getContext('2d')?.drawImage(v,0,0);
    canvas.toBlob(blob=>{if(blob){selectFile(new File([blob],'photo-review.jpg',{type:'image/jpeg'}));setCamera(null);}},'image/jpeg',0.9);
  };
  const showDetails=async()=>{
    setDetails(null);setMessage('');
    if(!selected)return;
    const base:Record<string,string>={
      'Registration':registration||'Unavailable',
      'Inspection':selected.reference_number,
      'Checkpost':selected.checkpost?.name??'Unavailable',
      'Inspection status':selected.status,
      'Recording officer':selected.officer?.display_name??'Unavailable',
    };
    setDetails(base);
    // Demo registry lookup only. Never presents synthetic owners as real.
    const suffix=registration.match(/(\d{4})\s*$/)?.[1];
    if(suffix){
      try{
        const demo=await lookupDemoVehicle(suffix,registration);
        setDetails({...base,'Demo owner (fictional)':demo.owner,'Demo model':demo.model});
      }catch{/* No matching demo record is available. */}
    }
  };
  const addToReport=async(result:Outcome)=>{
    if((!file&&!existing)||!inspectionId||busy)return;
    setBusy(true);setMessage('');setOutcome(result);
    try{
      if(!uploaded.current&&existing)uploaded.current=existing;
      if(!uploaded.current&&file){
        const evidence=await uploadEvidence(file,inspectionId);
        uploaded.current=evidence.id;
      }
      if(!uploaded.current)throw new Error('Choose a photo first.');
      await savePhotoReview({inspection_id:inspectionId,evidence_id:uploaded.current,
        outcome:result,remarks});
      setRevision(n=>n+1);
      setMessage('Photo and result added to the inspection report.');
      setFile(null);setExisting('');setOutcome(null);setRemarks('');uploaded.current=null;
    }catch(e){setMessage(e instanceof Error?e.message:'Could not add photo to report.');}
    finally{setBusy(false);}
  };
  return <>
    <div className="page-header"><div><p>CheckPost Operations</p><h1>Photo Review</h1>
      <span>Review inspection photos and record the officer’s observation</span></div></div>
    <section className="panel form-panel">
      <label>Inspection<select value={inspectionId} disabled={busy||!!uploaded.current} onChange={e=>{setInspectionId(e.target.value);setExisting('');setDetails(null);setPrintPreview(false);}}>
        <option value="">{loading?'Loading inspections…':'Select an inspection'}</option>
        {inspections.map(i=><option key={i.id} value={i.id}>{i.reference_number} · {i.vehicle?.registration_number??'Vehicle'}</option>)}
      </select></label>
      {loadError&&<p role="alert">{loadError} <button className="btn secondary" onClick={()=>setReload(n=>n+1)}>Retry</button></p>}
      {!loading&&!loadError&&inspections.length===0&&<div className="data-connection info" role="status">
        No saved inspections are available. Create and save an inspection, or use demo photo review above.
        <button className="btn primary" onClick={onNewInspection}>Create vehicle inspection</button>
      </div>}
      {selected&&<button className="btn secondary" onClick={()=>void showDetails()}>
        {registration||'View inspection'} · Show details
      </button>}
      {details&&<div className="panel" style={{padding:16,marginTop:12}}>
        <h3>Linked inspection details</h3>
        <dl>{Object.entries(details).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        <small>Owner information is available only for matching fictional demo records.</small>
      </div>}
      <div className="form-actions">
        <label className="btn secondary">Choose photo<input type="file" accept="image/jpeg,image/png" hidden disabled={busy}
          onChange={e=>{selectFile(e.target.files?.[0]??null);e.target.value='';}}/></label>
        <button className="btn secondary" disabled={busy} onClick={()=>void startCamera()}>Open camera</button>
        {(file||existing)&&<button className="btn secondary" disabled={busy} onClick={()=>selectFile(null)}>Clear photo</button>}
      </div>
      {inspectionId&&<label>Previously uploaded photo<select value={existing} disabled={busy||!!uploaded.current} onChange={e=>{
        setExisting(e.target.value);setFile(null);setOutcome(null);setMessage('');uploaded.current=null;
      }}><option value="">Choose an uploaded photo</option>{available.map(p=><option key={p.id} value={p.id}>{p.evidence_reference}</option>)}</select></label>}
      {evidenceError&&<p role="alert">Uploaded photos: {evidenceError}</p>}
      {camera&&<div><video ref={video} autoPlay playsInline muted style={{width:'100%',maxWidth:480}}/>
        <button className="btn primary" onClick={capture}>Capture photo</button>
        <button className="btn secondary" onClick={()=>setCamera(null)}>Close camera</button></div>}
      {preview&&<img src={preview} alt="Selected inspection evidence" style={{width:'100%',maxHeight:380,objectFit:'contain'}}/>}
      <div className="form-section"><h2>Review result</h2>
        <p>Choose a result to upload this photo and add it to the selected inspection report.</p>
        <label>Optional observations<textarea ref={remarksInput} value={remarks} maxLength={2000}
          onChange={e=>setRemarks(e.target.value)}/></label>
        <div className="form-actions">
          <button className="btn" disabled={(!file&&!existing)||!inspectionId||busy}
            style={{background:'#b3261e',color:'white'}}
            onClick={()=>void addToReport('suspicious')}>Suspicious — add to report</button>
          <button className="btn" disabled={(!file&&!existing)||!inspectionId||busy}
            style={{background:'#237a45',color:'white'}}
            onClick={()=>void addToReport('not_detected')}>Not detected — add to report</button>
        </div>
        {busy&&<p role="status">Adding photo to report…</p>}
        {outcome&&!busy&&<p role="status">Result not saved yet. Retry the matching button.</p>}
      </div>
      {inspectionId&&<div className="form-section">
        <h2>Report photos</h2>
        {photoError&&<p role="alert">{photoError}</p>}
        <ReportPhotoGallery photos={photos}/>
        {photos.length>0&&<button className="btn primary" onClick={()=>setPrintPreview(true)}>Preview / Print photo report</button>}
      </div>}
      {printPreview&&selected&&<div className="panel" style={{padding:16}}>
        <h2>Photo report preview</h2>
        <p>Inspection {selected.reference_number} · {registration}</p>
        <ReportPhotoGallery photos={photos}/>
        <button className="btn primary" onClick={()=>window.print()}>Print report</button>
        <button className="btn secondary" onClick={()=>setPrintPreview(false)}>Close</button>
        {createPortal(<>
          <style>{`
            .inspection-report-print { display:none; }
            @media print {
              body > *:not(.inspection-report-print) {display:none!important;}
              body > .inspection-report-print {display:block!important;color:#000;background:white;padding:12mm;}
              .inspection-report-print img {max-width:100%;max-height:170mm;object-fit:contain;}
              .inspection-report-print figure {break-inside:avoid;}
            }
          `}</style>
          <div className="inspection-report-print"><h1>Vehicle inspection photo report</h1>
            <p>Inspection {selected.reference_number} · {registration}</p>
            <ReportPhotoGallery photos={photos}/>
          </div>
        </>,document.body)}
      </div>}
      {message&&<div className="data-connection info" role="status">{message}</div>}
    </section>
  </>;
}

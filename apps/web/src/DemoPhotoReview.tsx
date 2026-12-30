import { useEffect, useState } from 'react';
import { demoInspections } from './data/inspectionDemoData';

type Outcome='suspicious'|'not_detected';
type Review={id:string;inspection:string;file:Blob;outcome:Outcome;remarks:string;created:string};
function database():Promise<IDBDatabase>{
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open('checksetu-demo-photo-reviews',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('reviews',{keyPath:'id'});
    req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
  });
}
async function records():Promise<Review[]>{
  const db=await database();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('reviews','readonly');const req=tx.objectStore('reviews').getAll();
    req.onsuccess=()=>resolve(req.result as Review[]);req.onerror=()=>reject(req.error);
    tx.oncomplete=()=>db.close();tx.onerror=()=>{db.close();reject(tx.error);};
  });
}
async function store(review:Review){
  const db=await database();
  return new Promise<void>((resolve,reject)=>{
    const tx=db.transaction('reviews','readwrite');tx.objectStore('reviews').add(review);
    tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>{db.close();reject(tx.error);};
  });
}
function Photo({file}:{file:Blob}){
  const [url,setUrl]=useState('');
  useEffect(()=>{const u=URL.createObjectURL(file);setUrl(u);return ()=>URL.revokeObjectURL(u);},[file]);
  return url?<img src={url} alt="Demo review photo" style={{maxWidth:'100%',maxHeight:320,objectFit:'contain'}}/>:null;
}
export function DemoPhotoReview(){
  const [inspection,setInspection]=useState('');
  const [file,setFile]=useState<File|null>(null);
  const [remarks,setRemarks]=useState('');
  const [reviews,setReviews]=useState<Review[]>([]);
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const [print,setPrint]=useState(false);
  useEffect(()=>{void records().then(setReviews).catch(()=>setMessage('Could not load browser demo records.'));},[]);
  const save=async(outcome:Outcome)=>{
    if(!inspection||!file||busy)return;
    setBusy(true);setMessage('');
    try{
      const review:Review={id:crypto.randomUUID(),inspection,file,outcome,remarks,created:new Date().toISOString()};
      await store(review);setReviews(old=>[...old,review]);setFile(null);setRemarks('');
      setMessage('Demo review saved in this browser.');
    }catch{setMessage('Could not save the demo review in this browser.');}finally{setBusy(false);}
  };
  const linked=reviews.filter(r=>r.inspection===inspection);
  return <section className="panel form-panel">
    <p className="data-connection info">Demo mode · sample inspections. Reviews stay in this browser.</p>
    <label>Demo inspection<select value={inspection} onChange={e=>setInspection(e.target.value)}>
      <option value="">Select a demo inspection</option>{demoInspections.map(i=><option key={i.id} value={i.id}>{i.referenceNumber} · {i.vehicleRegistration}</option>)}
    </select></label>
    <div className="form-actions">
      <label className="btn secondary">Choose photo<input type="file" accept="image/jpeg,image/png" hidden onChange={e=>{setFile(e.target.files?.[0]??null);e.target.value='';}}/></label>
      <label className="btn secondary">Take photo<input type="file" accept="image/*" capture="environment" hidden onChange={e=>{setFile(e.target.files?.[0]??null);e.target.value='';}}/></label>
      {file&&<button className="btn secondary" onClick={()=>setFile(null)}>Clear photo</button>}
    </div>
    {file&&<Photo file={file}/>}
    <label>Observations<textarea value={remarks} onChange={e=>setRemarks(e.target.value)} maxLength={2000}/></label>
    <div className="form-actions">
      <button className="btn" style={{background:'#b3261e',color:'white'}} disabled={!inspection||!file||busy} onClick={()=>void save('suspicious')}>Suspicious — add to report</button>
      <button className="btn" style={{background:'#237a45',color:'white'}} disabled={!inspection||!file||busy} onClick={()=>void save('not_detected')}>Not detected — add to report</button>
    </div>
    {message&&<p role="status">{message}</p>}
    {inspection&&<><h2>Demo report photos</h2>
      {linked.length===0?<p>No photos added yet.</p>:linked.map(r=><article className="panel person-entry" key={r.id}>
        <Photo file={r.file}/><strong>{r.outcome==='suspicious'?'Suspicious':'Not detected'}</strong><p>{r.remarks}</p><small>{new Date(r.created).toLocaleString()}</small>
      </article>)}
      {linked.length>0&&<button className="btn primary" onClick={()=>setPrint(p=>!p)}>{print?'Close report preview':'Preview report'}</button>}
      {print&&<div className="panel form-section"><h2>Demo photo report · {inspection}</h2>
        {linked.map(r=><div key={r.id}><Photo file={r.file}/><p>{r.outcome==='suspicious'?'Suspicious':'Not detected'} · {r.remarks}</p></div>)}
      </div>}
    </>}
  </section>;
}

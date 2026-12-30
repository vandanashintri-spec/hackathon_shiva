import { useEffect, useState } from 'react';
import { requestAPI, getInspection, type APIInspection } from './data/apiClient';

type Match={id:string;reference_number:string;status:string;created_at:string;
  inspection_started_at:string|null;checkpost:{name:string;code:string}|null};
export function DuplicateInspectionAlert({registration}:{registration:string}){
  const plate=registration.toUpperCase().replace(/[^A-Z0-9]/g,'');
  const [hours,setHours]=useState(24);
  const [matches,setMatches]=useState<Match[]>([]);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState('');
  const [dismissed,setDismissed]=useState('');
  const [detail,setDetail]=useState<APIInspection|null>(null);
  const [detailError,setDetailError]=useState('');
  const ready=plate.length>=7&&/\d{4}$/.test(plate);
  useEffect(()=>{
    let active=true;const controller=new AbortController();
    setMatches([]);setError('');setLoading(ready);setDismissed('');setDetail(null);
    if(!ready)return ()=>{active=false;controller.abort();};
    const timer=window.setTimeout(()=>{
      setLoading(true);
      void requestAPI<Match[]>('/inspection-duplicates?'+new URLSearchParams({registration:plate,hours:String(hours)}),
        {signal:controller.signal})
        .then(rows=>{if(active)setMatches(rows);})
        .catch(e=>{if(active)setError(e instanceof Error?e.message:'Recent inspection lookup unavailable.');})
        .finally(()=>{if(active)setLoading(false);});
    },500);
    return ()=>{active=false;window.clearTimeout(timer);controller.abort();};
  },[plate,hours,ready]);
  const showDetail=async(id:string)=>{
    setDetailError('');
    try{setDetail(await getInspection(id));}
    catch(e){setDetailError(e instanceof Error?e.message:'Could not load inspection details.');}
  };
  if(!ready)return null;
  return <section className="form-section" aria-label="Duplicate inspection check">
    <div className="form-actions"><strong>Recent inspection check</strong>
      <label>Look back<select value={hours} onChange={e=>setHours(Number(e.target.value))}>
        <option value={24}>24 hours</option><option value={72}>3 days</option><option value={168}>7 days</option>
      </select></label></div>
    {loading&&<p role="status">Checking recent inspections…</p>}
    {error&&<p role="status">Recent inspection check unavailable. {error}</p>}
    {!loading&&!error&&matches.length===0&&<small>No matching recent inspections found in the selected period.</small>}
    {matches.length>0&&dismissed!==plate&&<div className="data-connection info" role="status">
      <strong>Possible duplicate inspection</strong>
      <p>{plate} has {matches.length} recent matching inspection{matches.length===1?'':'s'}. Review before continuing.</p>
      {matches.map(m=><div className="form-actions" key={m.id}>
        <span>{m.reference_number} · {m.checkpost?.name??'Checkpost unavailable'} · {m.status.replace('_',' ')} · {new Date(m.created_at).toLocaleString()}</span>
        <button className="btn secondary" onClick={()=>void showDetail(m.id)}>View inspection</button>
      </div>)}
      <button className="btn secondary" onClick={()=>setDismissed(plate)}>Continue with new inspection</button>
    </div>}
    {detailError&&<p role="alert">{detailError}</p>}
    {detail&&<div className="modal-backdrop"><section className="modal small-modal" role="dialog" aria-modal="true" aria-label="Previous inspection">
      <h2>Previous inspection</h2><dl>
        <div><dt>Reference</dt><dd>{detail.reference_number}</dd></div>
        <div><dt>Vehicle</dt><dd>{detail.vehicle?.registration_number??'Unavailable'}</dd></div>
        <div><dt>Checkpost</dt><dd>{detail.checkpost?.name??'Unavailable'}</dd></div>
        <div><dt>Status</dt><dd>{detail.status}</dd></div>
      </dl><button className="btn secondary" onClick={()=>setDetail(null)}>Close</button>
    </section></div>}
  </section>;
}

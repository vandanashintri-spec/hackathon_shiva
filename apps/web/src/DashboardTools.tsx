import { useMemo, useState } from 'react';
import type { APIInspection } from './data/apiClient';

type QuickPage='Vehicle Inspection'|'Evidence Capture'|'Cash & Goods Inspection';
export function DashboardQuickActions({onNavigate}:{onNavigate:(page:QuickPage)=>void}){
  return <section className="panel form-section">
    <h2>Quick actions</h2>
    <div className="form-actions">
      <button className="btn primary" onClick={()=>onNavigate('Vehicle Inspection')}>＋ Vehicle inspection</button>
      <button className="btn secondary" onClick={()=>onNavigate('Evidence Capture')}>Capture evidence</button>
      <button className="btn secondary" onClick={()=>onNavigate('Cash & Goods Inspection')}>Cash &amp; goods</button>
    </div>
  </section>;
}
export function RecentInspectionPanel({inspections,loading,error,onView}:{inspections:APIInspection[];loading:boolean;error:string|null;onView:(id:string)=>void}){
  const [search,setSearch]=useState('');
  const [status,setStatus]=useState('all');
  const filtered=useMemo(()=>{
    const term=search.trim().toLowerCase();
    return inspections.filter(i=>(status==='all'||i.status===status)&&
      [i.reference_number,i.vehicle?.registration_number,i.checkpost?.name,i.officer?.display_name].join(' ').toLowerCase().includes(term));
  },[inspections,search,status]);
  const exportCsv=()=>{
    const rows=[['Reference','Vehicle','Checkpost','Officer','Status','Started'],
      ...filtered.map(i=>[i.reference_number,i.vehicle?.registration_number??'',i.checkpost?.name??'',i.officer?.display_name??'',i.status,i.inspection_started_at??''])];
    const csv=rows.map(row=>row.map(value=>'"'+value.replace(/"/g,'""')+'"').join(',')).join('\r\n');
    const url=URL.createObjectURL(new Blob(['\uFEFF'+csv],{type:'text/csv;charset=utf-8'}));
    const link=document.createElement('a');link.href=url;link.download='inspection-records.csv';link.click();
    window.setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  return <article className="panel recent-panel">
    <div className="panel-head"><div><h2>Recent inspections</h2><span>Search and export loaded records</span></div>
      <button className="btn secondary" disabled={!filtered.length||!!error} onClick={exportCsv}>Export CSV</button></div>
    <div className="form-grid">
      <label>Search<input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Reference, vehicle, checkpost or officer"/></label>
      <label>Status<select value={status} onChange={e=>setStatus(e.target.value)}>
        <option value="all">All statuses</option>{['draft','submitted','under_review','completed','referred'].map(s=><option key={s} value={s}>{s.replace('_',' ')}</option>)}
      </select></label>
    </div>
    <small>{filtered.length} of {inspections.length} loaded inspections</small>
    {error?<p className="data-connection error" role="alert">{error}</p>:loading?<p>Loading inspections…</p>
      :filtered.length===0?<p>{inspections.length?'No inspections match your filters.':'No saved inspections are available.'}</p>
      :<div className="table-wrap"><table><thead><tr><th>Reference</th><th>Vehicle</th><th>Checkpost</th><th>Officer</th><th>Status</th><th>Action</th></tr></thead>
        <tbody>{filtered.map(i=><tr key={i.id}><td className="strong">{i.reference_number}</td>
          <td>{i.vehicle?.registration_number??'—'}</td><td>{i.checkpost?.name??'—'}</td><td>{i.officer?.display_name??'—'}</td>
          <td>{i.status.replace('_',' ')}</td><td><button className="btn ghost" onClick={()=>onView(i.id)}>View</button></td></tr>)}</tbody>
      </table></div>}
  </article>;
}

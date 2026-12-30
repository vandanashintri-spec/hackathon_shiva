import towns from './data/karnatakaTowns.json';
import { useEffect, useState, type FormEvent } from 'react';
import { getCheckposts, getPoliceStations, createCheckpost, removeCheckpost, type APICheckpost, type PoliceStationOption } from './data/apiClient';

const demoPosts:APICheckpost[]=['Sagar','Bhadravati','Thirthahalli','Shikaripura','Hosanagara'].map((name,index)=>({
  id:'demo-'+index,code:'CP-DEMO-00'+(index+1),name:name+' — Demo Check Post',
  station:'Demo station',district:'Shivamogga',status:'Active'
}));

export function CheckPostManagement({canManage}:{canManage:boolean}) {
  const [records,setRecords]=useState<APICheckpost[]>([]);
  const [showDemo,setShowDemo]=useState(false);
  const [demoRecords,setDemoRecords]=useState<APICheckpost[]>(demoPosts);
  const [search,setSearch]=useState('');
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [open,setOpen]=useState(false);
  const [demoForm,setDemoForm]=useState(false);
  const [town,setTown]=useState('');
  const [stations,setStations]=useState<PoliceStationOption[]>([]);
  const [stationError,setStationError]=useState('');
  const [busy,setBusy]=useState(false);
  const [removing,setRemoving]=useState<APICheckpost|null>(null);
  const [form,setForm]=useState({code:'',name:'',police_station_id:'',latitude:'',longitude:''});
  const [reload,setReload]=useState(0);
  useEffect(()=>{
    let active=true;setLoading(true);setError('');
    getCheckposts().then(data=>{if(active)setRecords(data);})
      .catch(e=>{if(active)setError(e instanceof Error?e.message:'Could not load check posts.');})
      .finally(()=>{if(active)setLoading(false);});
    return ()=>{active=false;};
  },[reload]);
  useEffect(()=>{
    if(!open||demoForm)return;
    let active=true;setStationError('');setStations([]);
    getPoliceStations().then(data=>{if(active)setStations(data);})
      .catch(e=>{if(active)setStationError(e instanceof Error?e.message:'Could not load police stations.');});
    return ()=>{active=false;};
  },[open,demoForm]);
  const query=search.trim().toLowerCase();
  const rows=(showDemo?demoRecords:records).filter(c=>c.status==='Active'&&
    [c.name,c.code,c.station,c.district,c.status].some(value=>(value??'').toLowerCase().includes(query)));
  const add=async(e:FormEvent)=>{
    e.preventDefault();setBusy(true);setNotice('');setError('');
    if(demoForm){
      const code=form.code.trim().toUpperCase();
      if(!code||!form.name.trim()||!form.police_station_id.trim()){
        setError('Enter a code, name and demo station.');setBusy(false);return;
      }
      if(demoRecords.some(row=>row.code.toUpperCase()===code)){
        setError('This demo reference code already exists.');setBusy(false);return;
      }
      setDemoRecords(rows=>[...rows,{id:'demo-'+crypto.randomUUID(),code,
        name:form.name.trim(),station:form.police_station_id.trim(),district:'Shivamogga',status:'Active'}]);
      setOpen(false);setTown('');setShowDemo(true);setSearch('');setNotice('Demo check post added.');
      setForm({code:'',name:'',police_station_id:'',latitude:'',longitude:''});setBusy(false);return;
    }

    try{
      await createCheckpost({...form,latitude:Number(form.latitude),longitude:Number(form.longitude)});
      setOpen(false);setTown('');setForm({code:'',name:'',police_station_id:'',latitude:'',longitude:''});
      setNotice('Check post added.');setReload(v=>v+1);
    }catch(e){setError(e instanceof Error?e.message:'Could not add check post.');}
    finally{setBusy(false);}
  };
  const remove=async()=>{
    if(!removing)return;
    setBusy(true);setError('');setNotice('');
    try{await removeCheckpost(removing.id);setRemoving(null);setNotice('Check post removed from active management.');setReload(v=>v+1);}
    catch(e){setError(e instanceof Error?e.message:'Could not remove check post.');}
    finally{setBusy(false);}
  };
  return <>
    <div className="page-header"><div><p>CheckPost Operations</p><h1>Check Post Management</h1>
      <span>Manage check posts and their locations</span></div></div>
    <section className="panel">
      <div className="toolbar">
        <label className="compact-search wide"><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search name, reference or station"/><b>⌕</b></label>
        {search&&<button className="btn ghost" onClick={()=>setSearch('')}>Clear search</button>}
        <span>{loading?'Loading…':rows.length+' records'}</span>
        <label><input type="checkbox" checked={showDemo} onChange={e=>{setShowDemo(e.target.checked);setSearch('');}}/> Show demo check posts</label>
        {showDemo&&<button className="btn secondary" onClick={()=>setDemoRecords(demoPosts)}>Restore demo examples</button>}
        <button className="btn primary" onClick={()=>{setError('');setDemoForm(showDemo||!canManage);setOpen(true);}}>
          ＋ Add new check post</button>
      </div>
      {showDemo&&<p>Demo examples only. Changes here last until you leave this screen.</p>}
      {notice&&<p role="status">{notice}</p>}
      {error&&<div className="data-connection error" role="alert">{error}
        {!open&&!removing&&<button className="btn ghost" onClick={()=>setReload(v=>v+1)}>Retry</button>}</div>}
      {!showDemo&&loading?<p>Loading check posts…</p>:rows.length===0?<p>No matching check posts.</p>:
        <div className="table-wrap"><table><thead><tr><th>Reference</th><th>Check post</th><th>Police station</th><th>District</th><th>Status</th>{(canManage||showDemo)&&<th>Action</th>}</tr></thead>
          <tbody>{rows.map(c=><tr key={c.id}><td>{c.code}</td><td>{c.name}</td><td>{c.station??'—'}</td><td>{c.district??'—'}</td><td>{c.status}</td>
            {showDemo&&<td><button className="btn secondary" onClick={()=>setDemoRecords(current=>current.filter(row=>row.id!==c.id))}>Remove demo</button></td>}
            {!showDemo&&canManage&&<td>{c.status==='Active'&&<button className="btn secondary" onClick={()=>{setError('');setRemoving(c);}}>Delete</button>}</td>}</tr>)}</tbody>
        </table></div>}
    </section>
    {open&&<div className="modal-backdrop"><form className="modal checkpost-form" onSubmit={e=>void add(e)}>
      <h2>Add new check post</h2>
      <label>Choose town
        <select value={town} onChange={e=>{
          const name=e.target.value;setTown(name);
          const match=towns.find(t=>String(t[0])===name);
          if(match)setForm(current=>({...current,name:name+' Check Post',latitude:String(match[1]),longitude:String(match[2])}));
        }}>
          <option value="">Select a town or enter details below</option>
          {towns.map(t=><option key={String(t[0])} value={String(t[0])}>{t[0]} · {t[3]}</option>)}
        </select>
      </label>
      <label>Reference code<input required maxLength={40} value={form.code} onChange={e=>setForm({...form,code:e.target.value})}/></label>
      <label>Check post name<input required maxLength={160} value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></label>
      {demoForm?<label>Demo police station<select required value={form.police_station_id}
        onChange={e=>setForm({...form,police_station_id:e.target.value})}>
        <option value="">Select demo station</option>
        {['Shivamogga','Sagara','Bhadravathi','Hosanagara','Soraba','Thirthahalli','Shikaripura'].map(name=><option key={name} value={name+' Demo Station'}>{name} Demo Station</option>)}
      </select></label>:
      <label>Police station<select required value={form.police_station_id} onChange={e=>setForm({...form,police_station_id:e.target.value})}>
        <option value="">Select station</option>{stations.map(s=><option key={s.id} value={s.id}>{s.name} · {s.district}</option>)}</select></label>}
      {demoForm&&<p>Demo only. This entry lasts until you leave this screen.</p>}
      <label>Latitude<input required type="number" step="any" min="-90" max="90" value={form.latitude} onChange={e=>setForm({...form,latitude:e.target.value})}/></label>
      <label>Longitude<input required type="number" step="any" min="-180" max="180" value={form.longitude} onChange={e=>setForm({...form,longitude:e.target.value})}/></label>
      {stationError&&<p role="alert">{stationError}</p>}{error&&<p role="alert">{error}</p>}
      <div className="form-actions"><button type="button" className="btn secondary" disabled={busy} onClick={()=>{setOpen(false);setError('');}}>Cancel</button>
        <button className="btn primary" disabled={busy||(!demoForm&&!stations.length)}>{busy?'Saving…':'Add check post'}</button></div>
    </form></div>}
    {removing&&<div className="modal-backdrop"><section className="modal small-modal">
      <h2>Delete {removing.name}?</h2><p>Remove it from active management. Existing inspection history will be preserved.</p>
      {error&&<p role="alert">{error}</p>}
      <div className="form-actions"><button className="btn secondary" disabled={busy} onClick={()=>{setRemoving(null);setError('');}}>Cancel</button>
        <button className="btn primary" disabled={busy} onClick={()=>void remove()}>{busy?'Removing…':'Confirm delete'}</button></div>
    </section></div>}
  </>;
}

import { useEffect, useState } from 'react';
import { MapContainer, TileLayer, CircleMarker, Popup } from 'react-leaflet';
import seed from './data/generatedDemo.json';

type DemoInspection=typeof seed.inspections[number];
const storage='checksetu-demo-preview-v1';
function load():DemoInspection[]{
  try{const value=localStorage.getItem(storage);return value?JSON.parse(value):seed.inspections;}
  catch{return seed.inspections;}
}
export function DemoSimulator({onClose}:{onClose:()=>void}){
  const [records,setRecords]=useState<DemoInspection[]>(load);
  const [running,setRunning]=useState(false);
  const [section,setSection]=useState('Dashboard');
  const [toast,setToast]=useState('');
  const [search,setSearch]=useState('');
  const [selected,setSelected]=useState<DemoInspection|null>(null);
  useEffect(()=>{
    if(!running)return;
    let timer:number;
    const tick=()=>{
      const cp=seed.checkpoints[Math.floor(Math.random()*5)];
      const template=seed.inspections[Math.floor(Math.random()*seed.inspections.length)];
      const flagged=Math.random()<1/6;
      const record={...template,id:'INS-LIVE-'+crypto.randomUUID(),checkpoint:cp.id,
        status:flagged?'flagged':'approved',cash:flagged?18000:Math.round(Math.random()*4000),
        lat:cp.lat+(Math.random()-.5)*.006,lng:cp.lng+(Math.random()-.5)*.006,time:new Date().toISOString()};
      setRecords(previous=>{const next=[record,...previous];localStorage.setItem(storage,JSON.stringify(next));return next;});
      setToast('New demo inspection at '+cp.name);
      timer=window.setTimeout(tick,8000+Math.random()*2000);
    };
    timer=window.setTimeout(tick,8000+Math.random()*2000);
    return ()=>window.clearTimeout(timer);
  },[running]);
  useEffect(()=>{if(!toast)return;const timer=window.setTimeout(()=>setToast(''),4000);return ()=>window.clearTimeout(timer);},[toast]);
  const reset=()=>{setRunning(false);localStorage.removeItem(storage);setRecords(seed.inspections);setSelected(null);setToast('Demo data reset.');};
  const tabs=['Dashboard','Check posts','Inspections','Incidents','Evidence','Notifications','Settings'];
  return <main className="content" style={{maxWidth:1200,margin:'auto'}}>
    <h1>CHECKSETU Demo Simulator</h1>
    <p>Isolated fictional preview. Changes stay in this browser.</p>
    <div className="form-actions"><button className="btn primary" onClick={()=>setRunning(v=>!v)}>{running?'Stop':'Simulate Traffic'}</button>
      <button className="btn secondary" onClick={reset}>Reset Demo Data</button>
      <button className="btn secondary" onClick={onClose}>Exit demo</button></div>
    {toast&&<p role="status" className="data-connection success">{toast}</p>}
    <nav className="tabs">{tabs.map(t=><button key={t} className={section===t?'active':''} onClick={()=>{setSection(t);setSelected(null);}}>{t}</button>)}</nav>
    {section==='Dashboard'&&<>
      <div className="metric-grid">{[['Inspections',records.length],['Check posts',7],['Incidents',seed.incidents.length],['Flagged',records.filter(r=>r.status==='flagged').length]].map(([label,n])=>
        <article className="panel" key={label}><h3>{label}</h3><strong>{n}</strong></article>)}</div>
      <MapContainer center={[13.95,75.5]} zoom={9} style={{height:360}}>
        <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="OpenStreetMap"/>
        {seed.checkpoints.map(cp=><CircleMarker key={cp.id} center={[cp.lat,cp.lng]} radius={9} pathOptions={{color:cp.status==='active'?'green':'orange'}}>
          <Popup>{cp.name} · {cp.status}</Popup></CircleMarker>)}
        {running&&records[0]?.id.startsWith('INS-LIVE-')&&<CircleMarker center={[records[0].lat,records[0].lng]} radius={15} pathOptions={{color:'red',fillOpacity:.5}}><Popup>Latest demo inspection</Popup></CircleMarker>}
      </MapContainer></>}
    {section==='Check posts'&&seed.checkpoints.map(cp=><p key={cp.id}>{cp.name} · {cp.status} · {cp.lat}, {cp.lng}</p>)}
    {section==='Inspections'&&<><input placeholder="Search vehicle or reference" value={search} onChange={e=>setSearch(e.target.value)}/>
      {records.filter(r=>(r.id+' '+r.registration).toLowerCase().includes(search.toLowerCase())).map(r=><p key={r.id}>
        <button className="btn ghost" onClick={()=>setSelected(r)}>{r.id} · {r.registration} · {r.status}</button></p>)}
      {selected&&<article className="panel"><h3>{selected.id}</h3><p>{selected.driver} · {selected.vehicle} · {selected.goods}</p>
        <p>INR {selected.cash} · {selected.time}</p><img src="/demo-evidence.svg" width="220" alt="Fictional evidence placeholder"/></article>}</>}
    {section==='Incidents'&&seed.incidents.map(i=><p key={i.id}>{i.id} · {i.type} · {i.severity}</p>)}
    {section==='Evidence'&&records.slice(0,2).map(r=><article key={r.id}><img src="/demo-evidence.svg" width="220" alt="Demo evidence"/><p>{r.id} · {r.time} · {r.lat}, {r.lng}</p></article>)}
    {section==='Notifications'&&seed.notifications.map(n=><p key={n.id}>{n.role} · {n.level} · {n.message}</p>)}
    {section==='Settings'&&<p>Demo reset restores the generated sample dataset.</p>}
  </main>;
}

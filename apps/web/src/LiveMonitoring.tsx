import { useEffect, useState } from 'react';
import { getCheckposts, listInspections } from './data/apiClient';
import { demoPosts } from './DemoMonitoring';

type Post={id:string;code:string;name:string;status:string;count:number};
export function LiveMonitoring(){
  const [demo,setDemo]=useState(true);
  const [live,setLive]=useState<Post[]>([]);
  const [paused,setPaused]=useState(false);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState('');
  const [filter,setFilter]=useState('All');
  const [refresh,setRefresh]=useState(0);
  const [updated,setUpdated]=useState('');
  useEffect(()=>{
    if(demo)return;
    let active=true;
    const load=async()=>{
      setLoading(true);setError('');
      const [posts,inspections]=await Promise.allSettled([getCheckposts(),listInspections()]);
      if(!active)return;
      if(posts.status==='fulfilled'){
        const counts=inspections.status==='fulfilled'?inspections.value:[];
        setLive(posts.value.map(p=>({...p,status:p.status==='Active'?'Active':'Offline',
          count:counts.filter(i=>i.checkpost_id===p.id).length})));
      }else setError(posts.reason instanceof Error?posts.reason.message:'Could not load checkposts.');
      if(inspections.status==='rejected')setError('Inspection counts could not be refreshed.');
      setUpdated(new Date().toLocaleTimeString());setLoading(false);
    };
    void load();
    const timer=paused?undefined:window.setInterval(()=>void load(),30000);
    return ()=>{active=false;if(timer)window.clearInterval(timer);};
  },[demo,paused,refresh]);
  const posts:Post[]=demo?demoPosts:live;
  const filtered=posts.filter(p=>filter==='All'||p.status===filter);
  return <>
    <div className="page-header"><div><p>CheckPost Operations</p><h1>Live Monitoring</h1>
      <span>{demo?'Demo dashboard · fictional sample data':'Saved checkpost status · refreshes every 30 seconds'}</span></div>
      <div className="form-actions">
        <button className="btn secondary" onClick={()=>{setDemo(d=>!d);setFilter('All');setError('');}}>{demo?'Show saved data':'Show demo data'}</button>
        {!demo&&<><button className="btn secondary" onClick={()=>setPaused(p=>!p)}>{paused?'Resume updates':'Pause updates'}</button>
          <button className="btn secondary" onClick={()=>setRefresh(n=>n+1)}>Refresh</button></>}
      </div></div>
    {!demo&&error&&<p className="data-connection error" role="alert">{error}</p>}
    <div className="review-grid">{(['All','Active','Monitoring','Offline'] as const).map(status=><article key={status}>
      <p>{status==='All'?'Total checkposts':status}</p><strong>{status==='All'?posts.length:posts.filter(p=>p.status===status).length}</strong>
    </article>)}</div>
    <section className="panel form-section"><h2>Check Post Activity</h2>
      <p>{demo?'Sample counts and statuses for demonstration only.':'Statuses reflect saved settings. Offline means inactive, without a device connection check.'}</p>
      <div className="tabs">{['All','Active','Monitoring','Offline'].map(t=><button key={t} className={filter===t?'active':''} onClick={()=>setFilter(t)}>{t}</button>)}</div>
      {!demo&&updated&&<small>Last refresh {updated}</small>}
      {!demo&&loading&&!posts.length?<p>Loading checkposts…</p>:filtered.length===0?<p>No checkposts in this view.</p>:filtered.map(p=>
        <div className="live-stat" key={p.id}>
          <i style={{background:p.status==='Active'?'#237a45':p.status==='Monitoring'?'#b7791f':'#777'}}/>
          <strong>{p.name} · {p.code}</strong>
          <span className="badge" style={{background:p.status==='Active'?'#e0f1e5':p.status==='Monitoring'?'#fef0cd':'#e5e7eb',
            color:p.status==='Active'?'#20633b':p.status==='Monitoring'?'#80540d':'#454b53'}}>{p.status}</span>
          <span>{p.count} {demo?'demo inspections':'loaded inspections'}</span>
        </div>)}
    </section>
  </>;
}

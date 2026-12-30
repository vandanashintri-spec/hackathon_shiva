import { useEffect, useRef, useState } from 'react';
import { listEmergencyAlerts, type APIEmergencyAlert } from './data/apiClient';

export function EmergencyNotice({onOpen}:{onOpen:()=>void}){
  const seen=useRef(new Set<string>());
  const initialized=useRef(false);
  const [notice,setNotice]=useState<APIEmergencyAlert|null>(null);
  useEffect(()=>{
    let active=true;let busy=false;let timer:number|undefined;
    const refresh=async()=>{
      if(busy)return;
      busy=true;
      try{
        const alerts=await listEmergencyAlerts();
        if(!active)return;
        const fresh=alerts.filter(a=>!seen.current.has(a.id)&&a.status==='alert_received'&&
          (initialized.current||Date.now()-new Date(a.created_at).getTime()<120000));
        alerts.forEach(a=>seen.current.add(a.id));initialized.current=true;
        if(fresh.length)setNotice(fresh[0]);
        if(active)timer=window.setTimeout(()=>void refresh(),10000);
      }catch{
        if(active)timer=window.setTimeout(()=>void refresh(),60000);
      }finally{busy=false;}
    };
    void refresh();
    return ()=>{active=false;if(timer)window.clearTimeout(timer);};
  },[]);
  if(!notice)return null;
  return <aside role="alert" style={{position:'fixed',right:20,bottom:20,zIndex:1000,maxWidth:380,
    padding:18,borderRadius:12,background:'#fff4f2',color:'#762018',border:'2px solid #b3261e',boxShadow:'0 6px 24px #0003'}}>
    <strong>Emergency assistance requested</strong>
    <p>{notice.checkpost?.name??'Checkpost'} · {notice.reference_number}</p>
    <p>{notice.alert_message}</p>
    <div className="form-actions"><button className="btn primary" onClick={()=>{setNotice(null);onOpen();}}>View alert</button>
      <button className="btn secondary" onClick={()=>setNotice(null)}>Dismiss</button></div>
  </aside>;
}

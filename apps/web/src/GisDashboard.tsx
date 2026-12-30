import { useEffect, useMemo, useRef, useState } from 'react';
import type { CircleMarker as LeafletCircleMarker } from 'leaflet';
import { MapContainer, TileLayer, CircleMarker, Popup, useMap } from 'react-leaflet';
import towns from './data/karnatakaTowns.json';
import { getCheckposts, listInspections, listEmergencyAlerts, type APIEmergencyAlert } from './data/apiClient';

type Status='Active'|'Monitoring'|'Offline';
type Post={id:string;name:string;code:string;station:string;taluk:string;status:Status;lat?:number;lng?:number};
type Place={name:string;district:string;state:string;lat:number;lng:number};
const names=['Shivamogga NH Junction','Shivamogga East Junction','Bhadravathi','Sagara','Soraba','Thirthahalli','Shikaripura','Hosanagara','Sirsi','Hubli','Davanagere','Chikkamagaluru'];
const examples:Post[]=names.map((name,i)=>{
  const town=towns.find(t=>String(t[0])===(i<2?'Shivamogga':name))!;
  return {id:'demo-'+i,name:name+' (demo)',code:'CP-SYN-'+(101+i),station:'Demo station',
    taluk:String(town[0]),status:i===10?'Offline':i%3===2?'Monitoring':'Active',
    lat:Number(town[1])+(i===1?.015:0),lng:Number(town[2])+(i===1?.025:0)};
});
const colors:Record<Status,string>={Active:'#23834c',Monitoring:'#c58816',Offline:'#777'};
const placeCache=new Map<string,Place[]>();
const localPlaces:Place[]=towns.map(t=>({name:String(t[0]),lat:Number(t[1]),lng:Number(t[2]),district:String(t[3]),state:'Karnataka'}));
function Focus({target}:{target:{lat:number;lng:number;zoom:number;serial:number}|null}){
  const map=useMap();
  useEffect(()=>{if(target)map.flyTo([target.lat,target.lng],target.zoom,{duration:1.5});},[map,target]);
  return null;
}
export function GisDashboard(){
  const [posts,setPosts]=useState<Post[]>([]);
  const [demo,setDemo]=useState(false);
  const [query,setQuery]=useState('');
  const [localQuery,setLocalQuery]=useState('');
  const [filter,setFilter]=useState('All');
  const [places,setPlaces]=useState<Place[]>([]);
  const [loading,setLoading]=useState(false);
  const [placeError,setPlaceError]=useState('');
  const [open,setOpen]=useState(false);
  const [index,setIndex]=useState(0);
  const [selected,setSelected]=useState('');
  const [target,setTarget]=useState<{lat:number;lng:number;zoom:number;serial:number}|null>(null);
  const [pin,setPin]=useState<Place|null>(null);
  const [alerts,setAlerts]=useState<APIEmergencyAlert[]>([]);
  const input=useRef<HTMLInputElement>(null);
  const markers=useRef(new Map<string,LeafletCircleMarker>());
  const [today,setToday]=useState<Record<string,number>>({});
  useEffect(()=>{
    let active=true;
    listInspections().then(rows=>{
      const counts:Record<string,number>={};
      rows.forEach(r=>{if(r.inspection_started_at&&new Date(r.inspection_started_at).toDateString()===new Date().toDateString())
        counts[r.checkpost_id]=(counts[r.checkpost_id]??0)+1;});
      if(active)setToday(counts);
    }).catch(()=>{});
    return ()=>{active=false;};
  },[]);
  useEffect(()=>{
    if(selected)markers.current.get(selected)?.openPopup();
  },[selected,target]);

  useEffect(()=>{
    let active=true;
    getCheckposts().then(rows=>{if(active){
      const live:Post[]=rows.map(r=>({...r,station:r.station??'—',taluk:r.district??'',
        status:r.status==='Active'?'Active':'Offline'}));
      const existing=new Set(live.map(p=>p.code));
      const samples=live.length<8?examples.filter(p=>!existing.has(p.code)).slice(0,8-live.length):[];
      setPosts([...live,...samples]);setDemo(samples.length>0);
    }})
      .catch(()=>{if(active){setPosts(examples);setDemo(true);}});
    const refresh=()=>void listEmergencyAlerts().then(a=>{if(active)setAlerts(a.filter(x=>x.status!=='resolved'));}).catch(()=>{});
    refresh();const timer=window.setInterval(refresh,10000);
    return ()=>{active=false;window.clearInterval(timer);};
  },[]);
  useEffect(()=>{const timer=window.setTimeout(()=>setLocalQuery(query.trim().toLowerCase()),250);return ()=>window.clearTimeout(timer);},[query]);
  useEffect(()=>{
    const q=query.trim().toLowerCase();
    setPlaces([]);setPlaceError('');setLoading(false);setIndex(0);
    if(q.length<3)return;
    const local=localPlaces.filter(p=>p.name.toLowerCase().includes(q)).slice(0,5);
    if(local.length){setPlaces(local);return;}
    const cached=placeCache.get(q);if(cached){setPlaces(cached);return;}
    const controller=new AbortController();
    const timer=window.setTimeout(async()=>{
      setLoading(true);
      try{
        const params=new URLSearchParams({q,limit:'5',lat:'13.93',lon:'75.57',bbox:'74.0,11.5,78.6,18.5'});
        const response=await fetch('https://photon.komoot.io/api/?'+params,{signal:controller.signal});
        if(!response.ok)throw new Error('Place search unavailable.');
        const data=await response.json() as {features:{geometry:{coordinates:number[]};properties:Record<string,string>}[]};
        const found=data.features.map(f=>({name:f.properties.name??q,district:f.properties.county??f.properties.city??'',
          state:f.properties.state??'Karnataka',lng:f.geometry.coordinates[0],lat:f.geometry.coordinates[1]}));
        if(!controller.signal.aborted){placeCache.set(q,found);setPlaces(found);}
      }catch{if(!controller.signal.aborted)setPlaceError('Place search unavailable. Try a nearby town.');}
      finally{if(!controller.signal.aborted)setLoading(false);}
    },500);
    return ()=>{window.clearTimeout(timer);controller.abort();};
  },[query]);
  const matches=useMemo(()=>posts.filter(p=>[p.name,p.code,p.station,p.taluk].join(' ').toLowerCase().includes(localQuery)),[posts,localQuery]);
  const rows=matches.filter(p=>filter==='All'||p.status===filter);
  const suggestions=[...matches.filter(()=>localQuery.length>=3),...places];
  const fly=(lat:number,lng:number,zoom:number)=>setTarget({lat,lng,zoom,serial:Date.now()});
  const selectPost=(p:Post)=>{setSelected(p.id);setPin(null);setOpen(false);if(p.lat!==undefined&&p.lng!==undefined)fly(p.lat,p.lng,15);};
  const choose=(i:number)=>{
    if(i<matches.length&&localQuery.length>=3){selectPost(matches[i]);return;}
    const p=places[i-(localQuery.length>=3?matches.length:0)];
    if(p){setPin(p);setSelected('');setOpen(false);setQuery(p.name);fly(p.lat,p.lng,13);}
  };
  const postSuggestions=localQuery.length>=3?matches:[];
  return <>
    <div className="page-header"><div><h1>GIS Map Dashboard</h1><span>{demo?'Database records + labeled town-level demo examples':'Database check posts'}</span></div></div>
    <section className="map-layout">
      <article className="panel map-list">
        <h2>Check Posts</h2><p>{rows.length} locations</p>
        <div style={{position:'relative'}}>
          <label className="compact-search"><input ref={input} role="combobox" aria-label="Search checkpoints or places"
            aria-expanded={open&&query.length>=3} aria-controls="map-suggestions" value={query} placeholder="Search check posts or places"
            onFocus={()=>setOpen(true)} onChange={e=>{setQuery(e.target.value);setOpen(true);}}
            onKeyDown={e=>{if(e.key==='Escape')setOpen(false);
              if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();setOpen(true);setIndex(i=>Math.max(0,Math.min(suggestions.length-1,i+(e.key==='ArrowDown'?1:-1))));}
              if(e.key==='Enter'&&open&&suggestions.length){e.preventDefault();choose(index);}}}/>
            {loading&&<span role="status">…</span>}</label>
          {open&&query.trim().length>=3&&<div id="map-suggestions" role="listbox" className="panel" style={{position:'absolute',zIndex:1000,width:'100%',maxHeight:260,overflow:'auto',padding:8}}>
            {!!postSuggestions.length&&<strong>Check posts</strong>}
            {postSuggestions.map((p,i)=><button role="option" aria-selected={index===i} className="btn ghost" key={p.id} onClick={()=>choose(i)}>{p.name} · {p.code}</button>)}
            {!!places.length&&<strong>Places</strong>}
            {places.map((p,i)=><button role="option" aria-selected={index===postSuggestions.length+i} className="btn ghost" key={p.name+i} onClick={()=>choose(postSuggestions.length+i)}>{p.name} · {p.district} · {p.state}</button>)}
            {!loading&&!suggestions.length&&<p>{placeError||'Place not found. Try a nearby town.'}</p>}
          </div>}
        </div>
        {pin&&<button className="btn secondary" onClick={()=>{setPin(null);setQuery('');setOpen(false);}}>Clear place</button>}
        <div className="segmented">{['All','Active','Monitoring','Offline'].map(f=><button key={f} className={filter===f?'active':''} onClick={()=>{setFilter(f);setOpen(false);}}>{f}</button>)}</div>
        <div style={{maxHeight:420,overflowY:'auto'}}>{!rows.length&&<p>No checkpoints found</p>}
          {rows.map(p=><button key={p.id} className="map-location" onClick={()=>selectPost(p)}
            style={{outline:selected===p.id?'2px solid #3979aa':undefined}}>
            <i style={{background:colors[p.status]}}/><div><strong>{p.name}</strong><small>{p.code} · {p.station}</small></div>
            <span style={{color:colors[p.status]}}>{p.status}</span></button>)}</div>
      </article>
      <article className="map-panel"><MapContainer center={[13.93,75.57]} zoom={9} className="leaflet-map">
        <Focus target={target}/><TileLayer attribution="&copy; OpenStreetMap contributors" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"/>
        {posts.filter(p=>p.lat!==undefined&&p.lng!==undefined).map(p=><CircleMarker key={p.id} center={[p.lat!,p.lng!]} radius={selected===p.id?12:8}
          ref={marker=>{if(marker)markers.current.set(p.id,marker);else markers.current.delete(p.id);}}
          pathOptions={{color:colors[p.status]}} eventHandlers={{click:()=>selectPost(p)}}><Popup>
            <strong>{p.name}</strong><br/>{p.code}<br/>{p.status}<br/>{p.station}<br/>Inspections today (latest 100): {p.id.startsWith('demo-')?'—':today[p.id]??0}
          </Popup></CircleMarker>)}
        {pin&&<CircleMarker center={[pin.lat,pin.lng]} radius={10} pathOptions={{color:'red'}}><Popup>{pin.name}</Popup></CircleMarker>}
        {alerts.map(a=><CircleMarker key={a.id} center={[a.latitude,a.longitude]} radius={10} pathOptions={{color:'red'}}><Popup>Emergency assistance · {a.reference_number}</Popup></CircleMarker>)}
      </MapContainer><div className="map-legend"><strong>Legend</strong>{(['Active','Monitoring','Offline'] as Status[]).map(s=><span key={s}><i style={{background:colors[s]}}/>{s}</span>)}</div></article>
    </section>
  </>;
}

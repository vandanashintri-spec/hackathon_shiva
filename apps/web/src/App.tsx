import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { MapContainer, TileLayer, Marker, Popup } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { demoInspections } from './data/inspectionDemoData';
import { clientEnv, isSupabaseConfigured } from './config/env';
import { firebaseApp } from './config/firebase';
import { supabase } from './data/supabaseClient';
import {
  loadProfileAndRoles,
  ProfileSetupError,
  type CreatedVehicleInspection,
} from './data/supabaseData';
import {
  createInspection,
  checkAPIHealth,
  getCheckposts,
  getInspection,
  listEmergencyAlerts,
  listIncidents,
  listInspections,
  reportIncident,
  reviewDocument,
  updateEmergencyAlertStatus,
  uploadEvidence,
  type APICheckpost,
  type APIEmergencyAlert,
  type APIIncident,
  type APIIncidentCreate,
  type APIInspection,
  type AIDocumentReview,
  type APIEvidence,
  type APIHealth,
} from './data/apiClient';
import {
  demoCheckposts as checkposts,
  demoOperationalData,
  type CheckpostRecord,
  type OperationalData,
} from './data/operationalData';

const screens = [
  'Login / Sign In','Dashboard','GIS Map Dashboard','Check Post Management','Vehicle Inspection',
  'Driver & Passenger Details','Document Verification','Cash & Goods Inspection','Evidence Capture',
  'Evidence Repository','Violation Management','Incident Management','Live Monitoring',
  'Alerts & Notifications','Reports & Analytics','Administration',
] as const;
type Screen = typeof screens[number];

const markerIcon=L.divIcon({className:'map-marker',html:'<span></span>',iconSize:[20,20],iconAnchor:[10,10]});
const emergencyMarkerIcon=L.divIcon({className:'emergency-map-marker',html:'<span></span>',iconSize:[24,24],iconAnchor:[12,12]});

const shortDate = (value:string) => value ? new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short'}).format(new Date(value)) : '-';
const errorMessage = (error:unknown, fallback:string) => error instanceof Error ? error.message : fallback;

const navIcons: Record<Screen,string> = {
  'Login / Sign In':'◉',
  Dashboard:'▦',
  'GIS Map Dashboard':'⌖',
  'Check Post Management':'⚑',
  'Vehicle Inspection':'▣',
  'Driver & Passenger Details':'♙',
  'Document Verification':'▤',
  'Cash & Goods Inspection':'₹',
  'Evidence Capture':'◉',
  'Evidence Repository':'▧',
  'Violation Management':'△',
  'Incident Management':'!',
  'Live Monitoring':'▶',
  'Alerts & Notifications':'♢',
  'Reports & Analytics':'▥',
  Administration:'⚙',
};

function Badge({ children, tone='blue' }: {children:ReactNode;tone?:string}) {
  return <span className={`badge ${tone}`}>{children}</span>;
}

function PageHeader({title,subtitle,action}:{title:string;subtitle:string;action?:ReactNode}) {
  return <div className="page-header"><div><p>CheckPost Operations</p><h1>{title}</h1><span>{subtitle}</span></div>{action}</div>;
}

function Metric({label,value,note,tone='navy'}:{label:string;value:string|number;note:string;tone?:string}) {
  return <article className={`metric ${tone}`}><span>{label}</span><strong>{value}</strong><small>{note}</small></article>;
}

function Login({onLogin,error,loading,configured,apiReachability,onRetryAPI}:{onLogin:(email:string,password:string)=>Promise<void>;error:string|null;loading:boolean;configured:boolean;apiReachability:APIReachability;onRetryAPI:()=>void}) {
  const [email,setEmail]=useState('');
  const [password,setPassword]=useState('');
  return <main className="login-page">
    <section className="login-welcome">
      <img className="login-brand-logo" src="/checksetu-logo.png" alt="CheckSetu logo"/>
      <p>Shivamogga Police</p>
      <h1>Election Inspection</h1>
      <span>Digital Election Check Post &amp;<br/>Vehicle Inspection System</span>
      <div className="welcome-status"><i/>Secure synthetic operations console</div>
    </section>
    <section className="login-form-wrap">
      <form className="login-card" onSubmit={e=>{e.preventDefault();void onLogin(email,password);}}>
        <p className="form-kicker">AUTHORIZED PERSONNEL</p>
        <h2>Sign in to your account</h2>
        <div className={`data-connection ${apiReachability.state==='unreachable'||apiReachability.state==='unconfigured'||(apiReachability.state==='reachable'&&!apiReachability.health.configuration.supabase)?'error':'info'}`} role="status" aria-live="polite">
          {fastAPIStatusMessage(apiReachability)}
          {apiReachability.state!=='checking'&&<button className="btn ghost" type="button" onClick={onRetryAPI}>Check FastAPI</button>}
        </div>
        {!configured&&<div className="data-connection error" role="alert">Local Supabase credentials are missing. Add the local URL and publishable key to apps/web/.env.development.local, then restart Vite.</div>}
        {error&&<div className="data-connection error" role="alert">{error}</div>}
        <label>Email address<input required type="email" autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)}/></label>
        <label>Password<input required type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)}/></label>
        <button className="btn primary full" type="submit" disabled={!configured||loading}>{loading?'Signing in…':'Sign in securely'}</button>
        <p className="demo-note">Local Supabase account required · no default credentials</p>
      </form>
    </section>
  </main>;
}

function Dashboard({checkposts}:{checkposts:CheckpostRecord[]}) {
  const [inspections,setInspections]=useState<APIInspection[]>([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState<string|null>(null);
  const [detail,setDetail]=useState<APIInspection|null>(null);
  const [detailLoading,setDetailLoading]=useState(false);
  const [detailError,setDetailError]=useState<string|null>(null);
  const incidents=demoInspections.reduce((n,i)=>n+i.incidents.length,0);
  useEffect(()=>{
    let cancelled=false;
    setLoading(true);
    setError(null);
    void listInspections()
      .then(records=>{if(!cancelled)setInspections(records);})
      .catch(reason=>{if(!cancelled)setError(errorMessage(reason,'Could not load inspections from FastAPI.'));})
      .finally(()=>{if(!cancelled)setLoading(false);});
    return ()=>{cancelled=true;};
  },[]);
  const openInspection=async(inspectionId:string)=>{
    setDetail(null);
    setDetailError(null);
    setDetailLoading(true);
    try{
      setDetail(await getInspection(inspectionId));
    }catch(reason){
      setDetailError(errorMessage(reason,'Could not load inspection details.'));
    }finally{
      setDetailLoading(false);
    }
  };
  return <>
    <PageHeader title="Main Dashboard" subtitle="Inspection records are loaded through the authenticated local API; other dashboard tiles remain demo data"/>
    <section className="metric-grid">
      <Metric label="Active Check Posts" value={checkposts.filter(c=>c.status==='Active').length} note="Synthetic demo count" tone="blue"/>
      <Metric label="Vehicle Inspections" value={loading?'…':error?'—':inspections.length} note="Authenticated API · RLS scoped" tone="navy"/>
      <Metric label="Under Review" value={loading?'…':error?'—':inspections.filter(i=>i.status==='under_review'||i.status==='referred').length} note="Authenticated API · RLS scoped" tone="gold"/>
      <Metric label="Alerts & Incidents" value={incidents+1} note="Synthetic demo count" tone="red"/>
    </section>
    <section className="dashboard-grid">
      <article className="panel trend-panel">
        <div className="panel-head"><div><h2>Inspection trend</h2><span>Last 7 days · synthetic</span></div><Badge tone="gold">Demo data</Badge></div>
        <div className="trend-chart">
          {[28,42,36,62,48,74,58].map((n,i)=><div key={i}><i style={{height:`${n}%`}}/><span>{['Mon','Tue','Wed','Thu','Fri','Sat','Sun'][i]}</span></div>)}
        </div>
      </article>
      <article className="panel activity-panel">
        <div className="panel-head"><div><h2>Recent activity</h2><span>Synthetic activity examples</span></div><Badge tone="gold">Demo data</Badge></div>
        {[
          ['under_review','Inspection submitted','INS-SYN-2026-001','12 min'],
          ['captured','Evidence metadata captured','EV-SYN-2026-101','34 min'],
          ['action_required','Incident follow-up opened','INC-SYN-2026-101','1 hr'],
        ].map(([tone,title,ref,time])=><div className="activity-row" key={ref}><span className={`activity-icon ${tone}`}/><div><strong>{title}</strong><small>{ref}</small></div><time>{time}</time></div>)}
      </article>
      <article className="panel recent-panel">
        <div className="panel-head"><div><h2>Recent inspections</h2><span>Local database via FastAPI · RLS scoped</span></div></div>
        {error?<div className="data-connection error" role="alert">{error}</div>
          :loading?<div className="empty-state">Loading authenticated inspection records…</div>
          :inspections.length===0?<div className="empty-state">No inspections are visible to this account.</div>
          :<div className="table-wrap"><table><thead><tr><th>Reference</th><th>Vehicle</th><th>Check Post</th><th>Officer</th><th>Status</th><th/></tr></thead>
            <tbody>{inspections.map(i=><tr key={i.id}><td className="strong">{i.reference_number}</td><td>{i.vehicle?.registration_number||'Restricted by RLS'}</td><td>{i.checkpost?.name||'Restricted by RLS'}</td><td>{i.officer?.display_name||'Restricted by RLS'}</td><td><Badge tone={i.status==='completed'?'green':i.status==='under_review'||i.status==='referred'?'gold':'blue'}>{i.status.replace('_',' ')}</Badge></td><td><button className="btn ghost" type="button" onClick={()=>void openInspection(i.id)}>View</button></td></tr>)}</tbody>
          </table></div>}
      </article>
      <article className="panel status-panel">
        <div className="panel-head"><div><h2>Check post status</h2><span>Current synthetic positions</span></div><Badge tone="gold">Demo data</Badge></div>
        {checkposts.map(c=><div className="check-status" key={c.id}><i className={c.status==='Active'?'active':'monitoring'}/><div><strong>{c.name}</strong><small>{c.officer}</small></div><Badge tone={c.status==='Active'?'green':'gold'}>{c.status}</Badge></div>)}
      </article>
    </section>
    {(detailLoading||detailError||detail)&&<div className="modal-backdrop" onMouseDown={()=>{if(!detailLoading)setDetail(null);}}><section className="modal small-modal" onMouseDown={event=>event.stopPropagation()}><div className="modal-head"><h2>Inspection detail</h2><button className="icon-button" disabled={detailLoading} onClick={()=>setDetail(null)}>×</button></div>{detailLoading?<div className="empty-state">Loading inspection details…</div>:detailError?<div className="data-connection error" role="alert">{detailError}</div>:detail&&<><strong>{detail.reference_number}</strong><dl className="detail-grid"><div><dt>Status</dt><dd>{detail.status}</dd></div><div><dt>Vehicle</dt><dd>{detail.vehicle?.registration_number||'Restricted by RLS'}</dd></div><div><dt>Checkpost</dt><dd>{detail.checkpost?.name||'Restricted by RLS'}</dd></div><div><dt>Started</dt><dd>{detail.inspection_started_at?shortDate(detail.inspection_started_at):'Not recorded'}</dd></div></dl></>}</section></div>}
  </>;
}

function GisMap({checkposts}:{checkposts:CheckpostRecord[]}) {
  const [filter,setFilter]=useState('All');
  const [emergencyAlerts,setEmergencyAlerts]=useState<APIEmergencyAlert[]>([]);
  const filtered=checkposts.filter(c=>filter==='All'||c.status===filter);
  useEffect(()=>{
    let active=true;
    const refresh=async()=>{try{const alerts=await listEmergencyAlerts();if(active)setEmergencyAlerts(alerts.filter(alert=>alert.status!=='resolved'));}catch{if(active)setEmergencyAlerts([]);}};
    void refresh();const timer=window.setInterval(()=>void refresh(),10000);
    return ()=>{active=false;window.clearInterval(timer);};
  },[]);
  return <>
    <PageHeader title="GIS Map Dashboard" subtitle="Synthetic checkpost positions · authenticated, RLS-scoped SOS markers refresh every 10 seconds"/>
    <section className="map-layout">
      <article className="panel map-list">
        <div className="panel-head"><div><h2>Check Posts</h2><span>{filtered.length} locations</span></div></div>
        <label className="compact-search"><input placeholder="Search check post"/><b>⌕</b></label>
        <div className="segmented"><button className={filter==='All'?'active':''} onClick={()=>setFilter('All')}>All</button><button className={filter==='Active'?'active':''} onClick={()=>setFilter('Active')}>Active</button><button className={filter==='Monitoring'?'active':''} onClick={()=>setFilter('Monitoring')}>Monitoring</button></div>
        {filtered.map(c=><button className="map-location" key={c.id}><i className={c.status==='Active'?'active':'monitoring'}/><div><strong>{c.name}</strong><small>{c.code} · {c.station}</small></div><Badge tone={c.status==='Active'?'green':'gold'}>{c.status}</Badge></button>)}
      </article>
      <article className="map-panel">
        <MapContainer center={[13.936,75.586]} zoom={11} className="leaflet-map" scrollWheelZoom>
          <TileLayer attribution="&copy; OpenStreetMap contributors" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"/>
          {filtered.map(c=>c.lat===undefined||c.lng===undefined?null:<Marker key={c.id} position={[c.lat,c.lng]} icon={markerIcon}><Popup><strong>{c.name}</strong><br/>{c.code}<br/>Officer: {c.officer}<br/>Status: {c.status}</Popup></Marker>)}
          {emergencyAlerts.map(alert=><Marker key={`sos-${alert.id}`} position={[alert.latitude,alert.longitude]} icon={emergencyMarkerIcon} zIndexOffset={1000}><Popup><strong>EMERGENCY – OFFICER ASSISTANCE REQUIRED</strong><br/>{alert.reference_number}<br/>Officer: {alert.officer?.display_name||'Authorized officer'}<br/>Checkpost: {alert.checkpost?.name||'Assigned checkpost'}<br/>Station: {alert.station?.name||'Assigned station'}<br/>Status: {alert.status.replace(/_/g,' ')}<br/>{shortDate(alert.created_at)}</Popup></Marker>)}
        </MapContainer>
        <div className="map-legend"><strong>Legend</strong><span><i className="active"/>Active</span><span><i className="monitoring"/>Monitoring</span></div>
      </article>
    </section>
  </>;
}

function CheckPostManagement() {
  const [search,setSearch]=useState('');
  const [records,setRecords]=useState<CheckpostRecord[]>([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState<string|null>(null);
  const [reload,setReload]=useState(0);
  useEffect(()=>{
    let cancelled=false;
    setLoading(true);
    setError(null);
    void getCheckposts()
      .then(data=>{if(!cancelled)setRecords(data.map(checkpost=>({...checkpost,station:checkpost.station??'Unavailable',district:checkpost.district??'Unavailable',officer:'Not loaded'})));})
      .catch(reason=>{if(!cancelled)setError(errorMessage(reason,'Unexpected error loading checkposts.'));})
      .finally(()=>{if(!cancelled)setLoading(false);});
    return ()=>{cancelled=true;};
  },[reload]);
  const rows=records.filter(c=>`${c.name} ${c.code} ${c.station} ${c.district}`.toLowerCase().includes(search.toLowerCase()));
  return <>
    <PageHeader title="Check Post Management" subtitle="Authenticated FastAPI read · Supabase RLS scoped · read-only"/>
    <article className="panel">
      <div className="toolbar"><label className="compact-search wide"><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search name, reference or station"/><b>⌕</b></label><span>{loading?'Loading…':`${rows.length} records`}</span><button className="btn secondary" type="button" disabled={loading} onClick={()=>setReload(value=>value+1)}>Refresh</button></div>
      {error?<div className="data-connection error" role="alert"><strong>Could not load checkposts.</strong> {error} <button className="btn ghost" type="button" onClick={()=>setReload(value=>value+1)}>Retry</button></div>
        :loading?<div className="empty-state">Loading local checkpost records…</div>
        :rows.length===0?<div className="empty-state">{records.length===0?'No checkposts are visible to this account.':'No checkposts match this search.'}</div>
        :<div className="table-wrap"><table><thead><tr><th>Reference</th><th>Check Post</th><th>Police Station</th><th>District</th><th>Status</th></tr></thead>
        <tbody>{rows.map(c=><tr key={c.id}><td className="strong">{c.code}</td><td><strong>{c.name}</strong></td><td>{c.station}</td><td>{c.district}</td><td><Badge tone={c.status==='Active'?'green':'gold'}>{c.status}</Badge></td></tr>)}</tbody></table></div>}
    </article>
  </>;
}

type VehicleDraft = {
  registrationNumber: string;
  vehicleCategory: string;
  make: string;
  model: string;
  modelYear: string;
  color: string;
  checkpostId: string;
};

const emptyVehicleDraft: VehicleDraft = {
  registrationNumber: '',
  vehicleCategory: '',
  make: '',
  model: '',
  modelYear: '',
  color: '',
  checkpostId: '',
};

type InspectionPersonDraft = {
  person_type: 'driver' | 'passenger';
  display_name: string;
  phone_number: string;
  identity_document_type: string;
  identity_document_reference: string;
  seat_or_position: string;
  remarks: string;
};
type InspectionDocumentStatus = 'present' | 'missing' | 'invalid' | 'expired' | 'unable_to_verify' | 'not_applicable';
type InspectionDocumentDraft = {
  subject_type: 'vehicle' | 'driver' | 'passenger';
  person_index: number | null;
  document_type: string;
  document_reference: string;
  issuing_authority: string;
  issue_date: string;
  expiry_date: string;
  check_status: InspectionDocumentStatus;
  remarks: string;
};
type InspectionCashDraft = {currency_code:string;estimated_amount:string;cash_source_description:string;quantity_reference:string;notes:string};
type InspectionGoodsDraft = {category:string;description:string;quantity:string;unit:string;estimated_value:string;currency_code:string;origin_reference:string;destination_reference:string;custody_reference:string;seal_reference:string};
const newInspectionPerson=(person_type:'driver'|'passenger'):InspectionPersonDraft=>({person_type,display_name:'',phone_number:'',identity_document_type:person_type==='driver'?'Driving licence':'',identity_document_reference:'',seat_or_position:person_type==='driver'?'Driver':'',remarks:''});
const newInspectionDocument=():InspectionDocumentDraft=>({subject_type:'vehicle',person_index:null,document_type:'',document_reference:'',issuing_authority:'',issue_date:'',expiry_date:'',check_status:'present',remarks:''});
const newCashFinding=():InspectionCashDraft=>({currency_code:'INR',estimated_amount:'',cash_source_description:'',quantity_reference:'',notes:''});
const newGoodsFinding=():InspectionGoodsDraft=>({category:'',description:'',quantity:'',unit:'',estimated_value:'',currency_code:'INR',origin_reference:'',destination_reference:'',custody_reference:'',seal_reference:''});

function VehicleInspection({roleCodes}:{roleCodes:string[]}) {
  const canCreate=roleCodes.includes('field_officer');
  const [step,setStep]=useState(1);
  const [form,setForm]=useState<VehicleDraft>(emptyVehicleDraft);
  const [persons,setPersons]=useState<InspectionPersonDraft[]>([newInspectionPerson('driver')]);
  const [documents,setDocuments]=useState<InspectionDocumentDraft[]>([newInspectionDocument()]);
  const [cashFindings,setCashFindings]=useState<InspectionCashDraft[]>([]);
  const [goodsFindings,setGoodsFindings]=useState<InspectionGoodsDraft[]>([]);
  const [checkposts,setCheckposts]=useState<CheckpostRecord[]>([]);
  const [checkpostsLoading,setCheckpostsLoading]=useState(false);
  const [checkpostsError,setCheckpostsError]=useState<string|null>(null);
  const [checkpostRefresh,setCheckpostRefresh]=useState(0);
  const [saving,setSaving]=useState(false);
  const [saveError,setSaveError]=useState<string|null>(null);
  const [created,setCreated]=useState<CreatedVehicleInspection|null>(null);
  const steps=['Vehicle','Driver / Passenger','Documents','Findings','Review'];
  const selectedCheckpost=checkposts.find(checkpost=>checkpost.id===form.checkpostId);

  useEffect(()=>{
    let cancelled=false;
    setCheckpostsError(null);
    if(!canCreate){setCheckposts([]);setCheckpostsLoading(false);return ()=>{cancelled=true;};}
    setCheckpostsLoading(true);
    void getCheckposts()
      .then(records=>{if(!cancelled)setCheckposts(records.filter(record=>record.status==='Active').map(record=>({...record,station:record.station??'Unavailable',district:record.district??'Unavailable',officer:'Not loaded'})));})
      .catch(reason=>{if(!cancelled)setCheckpostsError(errorMessage(reason,'Unexpected error loading assigned checkposts.'));})
      .finally(()=>{if(!cancelled)setCheckpostsLoading(false);});
    return ()=>{cancelled=true;};
  },[canCreate,checkpostRefresh]);

  const saveInspection=async()=>{
    setSaveError(null);
    if(!canCreate){setSaveError('An active Field Officer role is required to create an inspection.');return;}
    if(checkpostsLoading){setSaveError('Wait for your assigned active checkposts to finish loading.');return;}
    if(checkpostsError){setSaveError('Resolve the checkpost loading error before submitting.');return;}
    if(!selectedCheckpost||selectedCheckpost.status!=='Active'){setSaveError('Select an active checkpost assigned to your profile.');return;}
    if(!form.registrationNumber.trim()){setSaveError('Enter the vehicle registration number.');setStep(1);return;}
    if(!form.vehicleCategory){setSaveError('Select a vehicle category.');setStep(1);return;}
    const modelYear=form.modelYear.trim()?Number(form.modelYear):null;
    if(modelYear!==null&&(!Number.isInteger(modelYear)||modelYear<1900||modelYear>2100)){setSaveError('Enter a model year between 1900 and 2100.');setStep(1);return;}

    const personRows: {sourceIndex:number;person:InspectionPersonDraft}[]=[];
    for(const [sourceIndex,person] of persons.entries()){
      const hasDetails=Boolean(person.display_name.trim()||person.phone_number.trim()||person.identity_document_reference.trim()||person.remarks.trim());
      if(hasDetails&&!person.display_name.trim()){setSaveError(`Enter a name for the ${person.person_type} or clear the other fields.`);setStep(2);return;}
      if(person.display_name.trim())personRows.push({sourceIndex,person});
    }
    const savedIndex=new Map(personRows.map((row,index)=>[row.sourceIndex,index]));
    const documentRows=[];
    for(const document of documents){
      const touched=Boolean(document.document_type.trim()||document.document_reference.trim()||document.issuing_authority.trim()||document.issue_date||document.expiry_date||document.remarks.trim()||document.check_status!=='present');
      if(!touched)continue;
      if(!document.document_type.trim()){setSaveError('Enter a document type for each document check.');setStep(3);return;}
      let personIndex:number|null=null;
      if(document.subject_type!=='vehicle'){
        if(document.person_index===null||!savedIndex.has(document.person_index)){setSaveError('Select a named driver or passenger for each person document.');setStep(3);return;}
        const selectedPerson=persons[document.person_index];
        if(selectedPerson.person_type!==document.subject_type){setSaveError('The document subject must match the selected driver or passenger.');setStep(3);return;}
        personIndex=savedIndex.get(document.person_index)!;
      }
      if(document.issue_date&&document.expiry_date&&document.issue_date>document.expiry_date){setSaveError('Document issue date must be before its expiry date.');setStep(3);return;}
      documentRows.push({...document,person_index:personIndex,document_type:document.document_type.trim(),document_reference:document.document_reference.trim()||null,issuing_authority:document.issuing_authority.trim()||null,issue_date:document.issue_date||null,expiry_date:document.expiry_date||null,remarks:document.remarks.trim()||null});
    }
    const cashRows=[];
    for(const cash of cashFindings){
      const touched=Boolean(cash.estimated_amount||cash.cash_source_description.trim()||cash.quantity_reference.trim()||cash.notes.trim());
      if(!touched)continue;
      const amount=cash.estimated_amount?Number(cash.estimated_amount):null;
      if(amount!==null&&(!Number.isFinite(amount)||amount<0)){setSaveError('Enter a valid non-negative cash amount.');setStep(4);return;}
      cashRows.push({currency_code:cash.currency_code,estimated_amount:amount,cash_source_description:cash.cash_source_description.trim()||null,quantity_reference:cash.quantity_reference.trim()||null,notes:cash.notes.trim()||null});
    }
    const goodsRows=[];
    for(const goods of goodsFindings){
      const touched=Boolean(goods.description.trim()||goods.category.trim()||goods.quantity||goods.estimated_value||goods.origin_reference.trim()||goods.destination_reference.trim()||goods.custody_reference.trim()||goods.seal_reference.trim());
      if(!touched)continue;
      if(!goods.description.trim()){setSaveError('Add a description for each goods finding.');setStep(4);return;}
      const quantity=goods.quantity?Number(goods.quantity):null;
      const estimatedValue=goods.estimated_value?Number(goods.estimated_value):null;
      if((quantity!==null&&(!Number.isFinite(quantity)||quantity<0))||(estimatedValue!==null&&(!Number.isFinite(estimatedValue)||estimatedValue<0))){setSaveError('Goods quantity and estimated value must be valid non-negative numbers.');setStep(4);return;}
      goodsRows.push({category:goods.category.trim()||null,description:goods.description.trim(),quantity,unit:goods.unit.trim()||null,estimated_value:estimatedValue,currency_code:goods.currency_code||null,origin_reference:goods.origin_reference.trim()||null,destination_reference:goods.destination_reference.trim()||null,custody_reference:goods.custody_reference.trim()||null,seal_reference:goods.seal_reference.trim()||null});
    }

    setSaving(true);
    try{
      const result=await createInspection({
        checkpost_id:selectedCheckpost.id,
        registration_number:form.registrationNumber.trim().toUpperCase(),
        vehicle_category:form.vehicleCategory,
        make:form.make.trim()||null,
        model:form.model.trim()||null,
        model_year:modelYear,
        color:form.color.trim()||null,
        persons:personRows.map(({person})=>({...person,display_name:person.display_name.trim(),phone_number:person.phone_number.trim()||null,identity_document_type:person.identity_document_type.trim()||null,identity_document_reference:person.identity_document_reference.trim()||null,seat_or_position:person.seat_or_position.trim()||null,remarks:person.remarks.trim()||null})),
        documents:documentRows,
        cash_findings:cashRows,
        goods_findings:goodsRows,
      });
      setCreated(result);
      setStep(5);
    }catch(reason){setSaveError(errorMessage(reason,'Unexpected error saving the full inspection draft.'));}
    finally{setSaving(false);}
  };

  const createAnother=()=>{
    setForm(emptyVehicleDraft);setPersons([newInspectionPerson('driver')]);setDocuments([newInspectionDocument()]);setCashFindings([]);setGoodsFindings([]);setCreated(null);setSaveError(null);setStep(1);
  };
  const updatePerson=(index:number,patch:Partial<InspectionPersonDraft>)=>setPersons(current=>current.map((person,i)=>i===index?{...person,...patch}:person));

  return <>
    <PageHeader title="Vehicle Inspection" subtitle="Authenticated FastAPI save · Supabase transaction · RLS enforced" action={created?<button type="button" className="btn primary" onClick={createAnother}>＋ New inspection</button>:undefined}/>
    {!canCreate&&<div className="data-connection error" role="alert">This account cannot create inspections. Sign in with an active Field Officer profile assigned to an active checkpost. Existing RLS rules enforce this restriction.</div>}
    {checkpostsError&&<div className="data-connection error" role="alert">Could not load active assigned checkposts: {checkpostsError} <button className="btn ghost" type="button" onClick={()=>setCheckpostRefresh(value=>value+1)}>Retry</button></div>}
    {canCreate&&!checkpostsLoading&&!checkpostsError&&checkposts.length===0&&<div className="data-connection info" role="status">No active assigned checkposts are visible to this Field Officer. Ask a local administrator to review the checkpost assignment.</div>}
    {created&&<div className="data-connection success" role="status">Inspection {created.reference_number} and all entered person, document, cash, and goods details were saved together as a {created.status} draft. Add photos or files from Evidence Capture.</div>}
    {saveError&&<div className="data-connection error" role="alert">{saveError}</div>}
    <article className="panel inspection-workbench">
      <div className="stepper">{steps.map((name,i)=><button type="button" key={name} className={step===i+1?'active':step>i+1?'done':''} onClick={()=>setStep(i+1)}><span>{step>i+1?'✓':i+1}</span><b>{name}</b></button>)}</div>
      {step===1&&<div className="form-section vehicle-step"><div className="vehicle-preview"><div className="vehicle-silhouette"><span className="vehicle-body"/><span className="vehicle-window"/><span className="vehicle-light left"/><span className="vehicle-light right"/><span className="wheel left"/><span className="wheel right"/></div><Badge tone="blue">New inspection</Badge></div><div className="vehicle-form"><div className="form-section-head"><h2>Vehicle details</h2><span>Required fields are marked *</span></div><div className="form-grid">
        <label>Vehicle number *<input required value={form.registrationNumber} onChange={e=>setForm(current=>({...current,registrationNumber:e.target.value.toUpperCase()}))}/></label>
        <label>Vehicle category *<select required value={form.vehicleCategory} onChange={e=>setForm(current=>({...current,vehicleCategory:e.target.value}))}><option value="">Select category</option><option>Light goods vehicle</option><option>Passenger bus</option><option>Car</option><option>Two-wheeler</option></select></label>
        <label>Make<input value={form.make} onChange={e=>setForm(current=>({...current,make:e.target.value}))}/></label><label>Model<input value={form.model} onChange={e=>setForm(current=>({...current,model:e.target.value}))}/></label>
        <label>Model year<input type="number" min="1900" max="2100" value={form.modelYear} onChange={e=>setForm(current=>({...current,modelYear:e.target.value}))}/></label><label>Color<input value={form.color} onChange={e=>setForm(current=>({...current,color:e.target.value}))}/></label>
        <label>Assigned active checkpost *<select required value={form.checkpostId} disabled={!canCreate||checkpostsLoading||!!checkpostsError} onChange={e=>setForm(current=>({...current,checkpostId:e.target.value}))}><option value="">{checkpostsLoading?'Loading checkposts…':'Select an active assigned checkpost'}</option>{checkposts.map(checkpost=><option key={checkpost.id} value={checkpost.id}>{checkpost.code} · {checkpost.name}</option>)}</select></label>
        <label>Inspection reference<input readOnly value={created?.reference_number??'Generated when saved'}/></label>
      </div></div></div>}
      {step===2&&<div className="form-section"><div className="form-section-head"><h2>Driver and passenger details</h2><button type="button" className="btn secondary" onClick={()=>setPersons(current=>[...current,newInspectionPerson('passenger')])}>＋ Add passenger</button></div>
        {persons.map((person,index)=><section className="panel person-entry" key={index}><div className="form-section-head"><h3>{person.person_type==='driver'?'Driver':'Passenger'} {person.person_type==='passenger'?index:''}</h3>{person.person_type==='passenger'&&<button type="button" className="btn ghost" onClick={()=>{setPersons(current=>current.filter((_,i)=>i!==index));setDocuments(current=>current.map(document=>document.person_index===index?{...document,person_index:null}:document));}}>Remove</button>}</div><div className="form-grid">
          <label>Person type<select value={person.person_type} onChange={event=>updatePerson(index,{person_type:event.target.value as 'driver'|'passenger'})}><option value="driver">Driver</option><option value="passenger">Passenger</option></select></label>
          <label>Full name<input value={person.display_name} onChange={event=>updatePerson(index,{display_name:event.target.value})} maxLength={120}/></label>
          <label>Phone<input value={person.phone_number} onChange={event=>updatePerson(index,{phone_number:event.target.value})} maxLength={40}/></label>
          <label>Identity document type<input value={person.identity_document_type} onChange={event=>updatePerson(index,{identity_document_type:event.target.value})} maxLength={80}/></label>
          <label>Identity document number<input value={person.identity_document_reference} onChange={event=>updatePerson(index,{identity_document_reference:event.target.value})} maxLength={120}/></label>
          <label>Seat / position<input value={person.seat_or_position} onChange={event=>updatePerson(index,{seat_or_position:event.target.value})} maxLength={80}/></label>
          <label className="span-two">Remarks<textarea value={person.remarks} onChange={event=>updatePerson(index,{remarks:event.target.value})} maxLength={2000}/></label>
        </div></section>)}<small>Only named people are saved. Leave the driver blank if no driver details were collected.</small>
      </div>}
      {step===3&&<div className="form-section"><div className="form-section-head"><h2>Document checks</h2><button type="button" className="btn secondary" onClick={()=>setDocuments(current=>[...current,newInspectionDocument()])}>＋ Add document check</button></div>
        {documents.map((document,index)=><section className="panel document-entry" key={index}><div className="form-section-head"><h3>Document {index+1}</h3><button type="button" className="btn ghost" onClick={()=>setDocuments(current=>current.filter((_,i)=>i!==index))}>Remove</button></div><div className="form-grid">
          <label>Document subject<select value={document.subject_type} onChange={event=>{const subject_type=event.target.value as InspectionDocumentDraft['subject_type'];const person_index=subject_type==='vehicle'?null:persons.findIndex(person=>person.person_type===subject_type);setDocuments(current=>current.map((row,i)=>i===index?{...row,subject_type,person_index:person_index<0?null:person_index}:row));}}><option value="vehicle">Vehicle</option><option value="driver">Driver</option><option value="passenger">Passenger</option></select></label>
          {document.subject_type!=='vehicle'&&<label>Person<select value={document.person_index??''} onChange={event=>setDocuments(current=>current.map((row,i)=>i===index?{...row,person_index:event.target.value===''?null:Number(event.target.value)}:row))}><option value="">Select named person</option>{persons.map((person,personIndex)=>person.person_type===document.subject_type&&person.display_name.trim()?<option key={personIndex} value={personIndex}>{person.display_name}</option>:null)}</select></label>}
          <label>Document type<input value={document.document_type} onChange={event=>setDocuments(current=>current.map((row,i)=>i===index?{...row,document_type:event.target.value}:row))} placeholder="Registration certificate / licence" maxLength={120}/></label>
          <label>Document number<input value={document.document_reference} onChange={event=>setDocuments(current=>current.map((row,i)=>i===index?{...row,document_reference:event.target.value}:row))} maxLength={160}/></label>
          <label>Issuing authority<input value={document.issuing_authority} onChange={event=>setDocuments(current=>current.map((row,i)=>i===index?{...row,issuing_authority:event.target.value}:row))} maxLength={160}/></label>
          <label>Verification status<select value={document.check_status} onChange={event=>setDocuments(current=>current.map((row,i)=>i===index?{...row,check_status:event.target.value as InspectionDocumentStatus}:row))}><option value="present">Present</option><option value="missing">Missing</option><option value="invalid">Invalid</option><option value="expired">Expired</option><option value="unable_to_verify">Unable to verify</option><option value="not_applicable">Not applicable</option></select></label>
          <label>Issue date<input type="date" value={document.issue_date} onChange={event=>setDocuments(current=>current.map((row,i)=>i===index?{...row,issue_date:event.target.value}:row))}/></label><label>Expiry date<input type="date" value={document.expiry_date} onChange={event=>setDocuments(current=>current.map((row,i)=>i===index?{...row,expiry_date:event.target.value}:row))}/></label>
          <label className="span-two">Remarks<textarea value={document.remarks} onChange={event=>setDocuments(current=>current.map((row,i)=>i===index?{...row,remarks:event.target.value}:row))} maxLength={2000}/></label>
        </div></section>)}<small>Document metadata is saved here. Upload document images or scans separately through Evidence Capture.</small>
      </div>}
      {step===4&&<div className="form-section"><div className="form-section-head"><h2>Cash and goods findings</h2></div>
        <section className="panel finding-entry"><div className="form-section-head"><h3>Cash findings</h3><button type="button" className="btn secondary" onClick={()=>setCashFindings(current=>[...current,newCashFinding()])}>＋ Add cash item</button></div>{cashFindings.length===0&&<small>No cash items added.</small>}{cashFindings.map((cash,index)=><div className="form-grid" key={index}><label>Amount<input type="number" min="0" step="0.01" value={cash.estimated_amount} onChange={event=>setCashFindings(current=>current.map((row,i)=>i===index?{...row,estimated_amount:event.target.value}:row))}/></label><label>Currency<select value={cash.currency_code} onChange={event=>setCashFindings(current=>current.map((row,i)=>i===index?{...row,currency_code:event.target.value}:row))}><option>INR</option><option>USD</option><option>EUR</option></select></label><label>Source / declaration<input value={cash.cash_source_description} onChange={event=>setCashFindings(current=>current.map((row,i)=>i===index?{...row,cash_source_description:event.target.value}:row))}/></label><label>Quantity / reference<input value={cash.quantity_reference} onChange={event=>setCashFindings(current=>current.map((row,i)=>i===index?{...row,quantity_reference:event.target.value}:row))}/></label><label className="span-two">Notes<textarea value={cash.notes} onChange={event=>setCashFindings(current=>current.map((row,i)=>i===index?{...row,notes:event.target.value}:row))}/></label><div className="form-actions right span-two"><button type="button" className="btn ghost" onClick={()=>setCashFindings(current=>current.filter((_,i)=>i!==index))}>Remove cash item</button></div></div>)}</section>
        <section className="panel finding-entry"><div className="form-section-head"><h3>Goods findings</h3><button type="button" className="btn secondary" onClick={()=>setGoodsFindings(current=>[...current,newGoodsFinding()])}>＋ Add goods item</button></div>{goodsFindings.length===0&&<small>No goods items added.</small>}{goodsFindings.map((goods,index)=><div className="form-grid" key={index}><label>Goods description *<input value={goods.description} onChange={event=>setGoodsFindings(current=>current.map((row,i)=>i===index?{...row,description:event.target.value}:row))} maxLength={4000}/></label><label>Category<input value={goods.category} onChange={event=>setGoodsFindings(current=>current.map((row,i)=>i===index?{...row,category:event.target.value}:row))}/></label><label>Quantity<input type="number" min="0" step="0.001" value={goods.quantity} onChange={event=>setGoodsFindings(current=>current.map((row,i)=>i===index?{...row,quantity:event.target.value}:row))}/></label><label>Unit<input value={goods.unit} onChange={event=>setGoodsFindings(current=>current.map((row,i)=>i===index?{...row,unit:event.target.value}:row))}/></label><label>Estimated value<input type="number" min="0" step="0.01" value={goods.estimated_value} onChange={event=>setGoodsFindings(current=>current.map((row,i)=>i===index?{...row,estimated_value:event.target.value}:row))}/></label><label>Currency<select value={goods.currency_code} onChange={event=>setGoodsFindings(current=>current.map((row,i)=>i===index?{...row,currency_code:event.target.value}:row))}><option>INR</option><option>USD</option><option>EUR</option></select></label><label>Origin reference<input value={goods.origin_reference} onChange={event=>setGoodsFindings(current=>current.map((row,i)=>i===index?{...row,origin_reference:event.target.value}:row))}/></label><label>Destination reference<input value={goods.destination_reference} onChange={event=>setGoodsFindings(current=>current.map((row,i)=>i===index?{...row,destination_reference:event.target.value}:row))}/></label><label>Custody reference<input value={goods.custody_reference} onChange={event=>setGoodsFindings(current=>current.map((row,i)=>i===index?{...row,custody_reference:event.target.value}:row))}/></label><label>Seal reference<input value={goods.seal_reference} onChange={event=>setGoodsFindings(current=>current.map((row,i)=>i===index?{...row,seal_reference:event.target.value}:row))}/></label><div className="form-actions right span-two"><button type="button" className="btn ghost" onClick={()=>setGoodsFindings(current=>current.filter((_,i)=>i!==index))}>Remove goods item</button></div></div>)}</section>
        <div className="data-connection info">After saving this draft, add photographs and file evidence through the Evidence Capture screen and link it to the new inspection.</div>
      </div>}
      {step===5&&<div className="form-section"><div className="form-section-head"><h2>{created?'Inspection draft saved':'Review & save complete draft'}</h2><span>{created?'Persisted in Supabase':'One authenticated database transaction'}</span></div><div className="review-grid"><article><p>Vehicle</p><strong>{form.registrationNumber.trim()||'Not entered'}</strong><span>{form.vehicleCategory||'Category not selected'}</span></article><article><p>Checkpost</p><strong>{selectedCheckpost?.name||'Not selected'}</strong><span>{selectedCheckpost?.code||'Choose an assigned active checkpost'}</span></article><article><p>Driver / passengers</p><strong>{persons.filter(person=>person.display_name.trim()).length}</strong><span>Named people and details</span></article><article><p>Document checks</p><strong>{documents.filter(document=>document.document_type.trim()).length}</strong><span>Verification status and references</span></article><article><p>Cash / goods findings</p><strong>{cashFindings.filter(row=>Boolean(row.estimated_amount||row.cash_source_description.trim()||row.quantity_reference.trim()||row.notes.trim())).length} / {goodsFindings.filter(row=>Boolean(row.description.trim())).length}</strong><span>Cash items / goods items</span></article><article><p>Evidence files</p><strong>Separate step</strong><span>Attach after save in Evidence Capture</span></article></div></div>}
      <div className="form-actions"><button type="button" className="btn secondary" disabled={step===1||saving||!!created} onClick={()=>setStep(value=>Math.max(1,value-1))}>← Back</button>{step<5?<button type="button" className="btn primary" disabled={saving||!!created} onClick={()=>setStep(value=>Math.min(5,value+1))}>Next →</button>:created?<button type="button" className="btn secondary" onClick={createAnother}>Create another inspection</button>:<button type="button" className="btn primary" disabled={!canCreate||checkpostsLoading||!!checkpostsError||checkposts.length===0||saving} onClick={()=>void saveInspection()}>{saving?'Saving complete draft…':'Save complete inspection draft'}</button>}</div>
    </article>
  </>;
}

function DriverPassengerDetails() {
  const [tab,setTab]=useState('all');
  const [modal,setModal]=useState(false);
  const people=demoInspections.flatMap(i=>i.persons.map(p=>({...p,inspection:i.referenceNumber})));
  const filtered=people.filter(p=>tab==='all'||p.personType===tab);
  return <>
    <PageHeader title="Driver & Passenger Details" subtitle="Synthetic demo records only · changes are not persisted" action={<button className="btn primary" onClick={()=>setModal(true)}>＋ Add person</button>}/>
    <article className="panel">
      <div className="tabs"><button className={tab==='all'?'active':''} onClick={()=>setTab('all')}>All <span>{people.length}</span></button><button className={tab==='driver'?'active':''} onClick={()=>setTab('driver')}>Drivers <span>{people.filter(p=>p.personType==='driver').length}</span></button><button className={tab==='passenger'?'active':''} onClick={()=>setTab('passenger')}>Passengers <span>{people.filter(p=>p.personType==='passenger').length}</span></button></div>
      <div className="person-cards">{filtered.map(p=><article key={p.id}><div className="person-avatar">{p.personType==='driver'?'DR':'PA'}</div><div className="person-info"><div className="record-head"><strong>{p.displayName}</strong><Badge>{p.personType}</Badge></div><small>Document</small><b>{p.identityDocumentType}</b><small>Masked reference</small><b>{p.identityDocumentReference}</b><small>Inspection</small><b>{p.inspection}</b><button className="btn ghost">View details</button></div></article>)}</div>
    </article>
    {modal&&<div className="modal-backdrop" onMouseDown={()=>setModal(false)}><section className="modal small-modal" onMouseDown={e=>e.stopPropagation()}><div className="modal-head"><h2>Add synthetic person</h2><button className="icon-button" onClick={()=>setModal(false)}>×</button></div><div className="form-grid"><label>Role<select><option>Driver</option><option>Passenger</option></select></label><label>Display name *<input required defaultValue="Synthetic Person"/></label><label>Document type<select><option>Synthetic test ID</option></select></label><label>Masked reference<input defaultValue="***-0000"/></label></div><div className="modal-actions"><button className="btn secondary" onClick={()=>setModal(false)}>Cancel</button><button className="btn primary" onClick={()=>setModal(false)}>Add person</button></div></section></div>}
  </>;
}

function DocumentVerification() {
  const [filter,setFilter]=useState('all');
  const [file,setFile]=useState<File|null>(null);
  const [consent,setConsent]=useState(false);
  const [review,setReview]=useState<AIDocumentReview|null>(null);
  const [reviewLoading,setReviewLoading]=useState(false);
  const [reviewError,setReviewError]=useState<string|null>(null);
  const records=demoInspections.flatMap(i=>i.documentChecks.map(d=>({...d,inspection:i.referenceNumber,vehicle:i.vehicleRegistration})));
  const filtered=records.filter(r=>filter==='all'||r.checkStatus===filter);
  const runReview=async()=>{
    setReviewError(null);
    setReview(null);
    if(!file){
      setReviewError('Choose a PDF, JPEG, or PNG document first.');
      return;
    }
    if(!consent){
      setReviewError('Confirm that you are authorized to send this document to the configured AI provider.');
      return;
    }
    setReviewLoading(true);
    try{
      setReview(await reviewDocument(file));
    }catch(reason){
      setReviewError(errorMessage(reason,'AI document review could not be completed.'));
    }finally{
      setReviewLoading(false);
    }
  };
  return <>
    <PageHeader title="Document Verification" subtitle="Optional AI suggestions are not saved as verification decisions"/>
    <article className="panel form-panel">
      <div className="panel-head"><div><h2>AI-assisted document review</h2><span>Supervisor/Admin only · file is sent to Gemini only after confirmation</span></div><Badge tone="gold">Human review required</Badge></div>
      <label>Inspection document<input type="file" accept="application/pdf,image/jpeg,image/png" onChange={event=>{setFile(event.target.files?.[0]??null);setReview(null);setReviewError(null);}}/><small>PDF, JPEG or PNG · maximum 10 MiB. The review is not stored in the database.</small></label>
      <label className="checkbox-line"><input type="checkbox" checked={consent} onChange={event=>setConsent(event.target.checked)}/> I am authorized to send this document to the configured AI provider for suggestions.</label>
      {reviewError&&<div className="data-connection error" role="alert">{reviewError}</div>}
      <div className="form-actions right"><button className="btn primary" type="button" disabled={reviewLoading||!file||!consent} onClick={()=>void runReview()}>{reviewLoading?'Requesting suggestions…':'Request AI suggestions'}</button></div>
      {review&&<section className="review-banner"><span>AI</span><div><strong>{review.label}</strong><p>{review.result.summary}</p>{review.result.document_type&&<p>Suggested document type: {review.result.document_type}</p>}{review.result.suggestions.map((suggestion,index)=><p key={`${suggestion.field}-${index}`}><strong>{suggestion.field}</strong> — {suggestion.observation} ({Math.round(suggestion.confidence*100)}% model confidence)</p>)}{review.result.questions_for_reviewer.map((question,index)=><p key={`${question}-${index}`}>Reviewer question: {question}</p>)}<p>{review.disclaimer}</p></div></section>}
    </article>
    <div className="data-connection info" role="status">The records below are synthetic demo examples; their status controls do not persist database changes.</div>
    <div className="segmented wide-segment"><button className={filter==='all'?'active':''} onClick={()=>setFilter('all')}>All ({records.length})</button><button className={filter==='present'?'active':''} onClick={()=>setFilter('present')}>Present</button><button className={filter==='missing'?'active':''} onClick={()=>setFilter('missing')}>Missing</button><button className={filter==='unable_to_verify'?'active':''} onClick={()=>setFilter('unable_to_verify')}>Unable to verify</button></div>
    <div className="document-grid">{filtered.map(d=><article className="document-card" key={d.id}><div className="document-card-head"><div className="document-icon">DOC</div><Badge tone={d.checkStatus==='present'?'green':d.checkStatus==='unable_to_verify'||d.checkStatus==='missing'?'gold':'blue'}>{d.checkStatus.replace('_',' ')}</Badge></div><h3>{d.documentType}</h3><dl><div><dt>Vehicle</dt><dd>{d.vehicle}</dd></div><div><dt>Reference</dt><dd>{d.documentReference}</dd></div><div><dt>Subject</dt><dd>{d.subjectType}</dd></div></dl><label>Status<select defaultValue={d.checkStatus} disabled><option value="present">Present</option><option value="missing">Missing</option><option value="invalid">Invalid</option><option value="expired">Expired</option><option value="unable_to_verify">Unable to verify</option></select></label><label>Remarks<textarea defaultValue={d.remarks} readOnly/></label></article>)}</div>
  </>;
}

function CashGoods() {
  const [type,setType]=useState<'Cash'|'Goods'>('Cash');
  const [saved,setSaved]=useState(false);
  const [errors,setErrors]=useState<Record<string,string>>({});
  const findings=demoInspections.flatMap(i=>i.findings.map(f=>({...f,inspection:i.referenceNumber,vehicle:i.vehicleRegistration})));
  const save=(e:FormEvent<HTMLFormElement>)=>{
    e.preventDefault();
    const form=new FormData(e.currentTarget as HTMLFormElement);
    const nextErrors:Record<string,string>={};
    if(!String(form.get('description')||'').trim()) nextErrors.description='Description is required.';
    if(!String(form.get('quantity')||'').trim()) nextErrors.quantity= type==='Cash'?'Amount is required.':'Quantity is required.';
    setErrors(nextErrors);
    if(!Object.keys(nextErrors).length) setSaved(true);
  };
  return <>
    <PageHeader title="Cash & Goods Inspection" subtitle="Demo-only form · findings are not saved to Supabase"/>
    {saved&&<div className="inline-confirm"><span>✓</span><div><strong>Demo finding staged in this page</strong><small>No database record was created or submitted for enforcement.</small></div><button className="icon-button" onClick={()=>setSaved(false)}>×</button></div>}
    <section className="cash-layout"><article className="panel cash-panel"><div className="cash-head"><span className="finding-symbol">₹</span><div><h2>Cash Details</h2><small>Cash count and observation</small></div></div><form onSubmit={save}>
      <div className="form-grid"><label>Cash Amount *<input name="quantity" type="number" min="0" placeholder="2500" aria-invalid={!!errors.quantity}/>{errors.quantity&&<small className="field-error">{errors.quantity}</small>}</label><label>Currency<select><option>INR</option><option>USD</option></select></label><label>Source / declaration<input placeholder="Synthetic source"/></label><label>Inspection<select>{demoInspections.map(i=><option key={i.id}>{i.referenceNumber}</option>)}</select></label><label className="span-two">Remarks<textarea name="description" placeholder="Enter synthetic cash remarks" aria-invalid={!!errors.description}/>{errors.description&&<small className="field-error">{errors.description}</small>}</label></div><div className="form-actions right"><button type="button" className="btn secondary">Clear</button><button className="btn primary" type="submit">Save cash finding</button></div>
    </form></article>
    <article className="panel goods-panel"><div className="cash-head"><span className="finding-symbol goods">G</span><div><h2>Goods Details</h2><small>Goods quantity and description</small></div></div><form onSubmit={save}>
      <div className="form-grid"><label>Goods Type<select><option>Electronics</option><option>Textiles</option><option>Food</option><option>Other</option></select></label><label>Quantity<input type="number" min="0" placeholder="5"/></label><label>Unit<select><option>Units</option><option>Kg</option><option>Litres</option></select></label><label>Estimated Value<input type="number" min="0" placeholder="25000"/></label><label className="span-two">Remarks<textarea name="description" placeholder="Enter synthetic goods remarks"/>{errors.description&&<small className="field-error">{errors.description}</small>}</label></div><div className="form-actions right"><button type="button" className="btn secondary">Clear</button><button className="btn primary" type="submit">Save goods finding</button></div>
    </form></article></section>
  </>;
}

function EvidenceCapture() {
  const [file,setFile]=useState<File|null>(null);
  const [preview,setPreview]=useState('');
  const [location,setLocation]=useState('Location not requested');
  const [coords,setCoords]=useState<{latitude:number;longitude:number}|null>(null);
  const mobileCameraInputRef=useRef<HTMLInputElement|null>(null);
  const [inspections,setInspections]=useState<APIInspection[]>([]);
  const [selectedInspection,setSelectedInspection]=useState('');
  const [loadingInspections,setLoadingInspections]=useState(true);
  const [inspectionError,setInspectionError]=useState<string|null>(null);
  const [uploading,setUploading]=useState(false);
  const [uploadError,setUploadError]=useState<string|null>(null);
  const [savedEvidence,setSavedEvidence]=useState<APIEvidence|null>(null);
  const [reload,setReload]=useState(0);
  const [cameraOpen,setCameraOpen]=useState(false);
  const [cameraStream,setCameraStream]=useState<MediaStream|null>(null);
  const videoRef=useRef<HTMLVideoElement|null>(null);
  useEffect(()=>{
    let cancelled=false;
    setLoadingInspections(true);
    setInspectionError(null);
    void listInspections()
      .then(records=>{if(!cancelled)setInspections(records);})
      .catch(reason=>{if(!cancelled)setInspectionError(errorMessage(reason,'Could not load inspections.'));})
      .finally(()=>{if(!cancelled)setLoadingInspections(false);});
    return ()=>{cancelled=true;};
  },[reload]);
  useEffect(()=>{if(cameraOpen&&cameraStream&&videoRef.current)videoRef.current.srcObject=cameraStream;},[cameraOpen,cameraStream]);
  useEffect(()=>()=>{cameraStream?.getTracks().forEach(track=>track.stop());},[cameraStream]);
  useEffect(()=>()=>{if(preview)URL.revokeObjectURL(preview);},[preview]);
  const requestLocation=()=>{
    if(!navigator.geolocation){setLocation('Browser geolocation unavailable');return;}
    setLocation('Waiting for browser permission...');
    navigator.geolocation.getCurrentPosition(p=>{setCoords({latitude:p.coords.latitude,longitude:p.coords.longitude});setLocation(`Received from browser device · ±${Math.round(p.coords.accuracy)} m`);},e=>{setCoords(null);setLocation(`Unavailable: ${e.message}`);},{enableHighAccuracy:true,timeout:10000});
  };
  const selectFile=(selected?:File)=>{
    setFile(selected??null);
    setSavedEvidence(null);
    setUploadError(null);
    setCoords(null);
    setLocation('Location not requested');
    setPreview(selected&&selected.type.startsWith('image/')?URL.createObjectURL(selected):'');
  };
  const startCamera=async()=>{
    setUploadError(null);
    if(!navigator.mediaDevices?.getUserMedia){setUploadError('This browser cannot open the camera. Choose a photo file instead.');return;}
    try{const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});setCameraStream(stream);setCameraOpen(true);}
    catch(reason){setUploadError(reason instanceof Error?`Camera unavailable: ${reason.message}`:'Camera permission was denied or no camera is available.');}
  };
  const closeCamera=()=>{cameraStream?.getTracks().forEach(track=>track.stop());setCameraStream(null);setCameraOpen(false);};
  const capturePhoto=()=>{
    const video=videoRef.current;
    if(!video||video.videoWidth===0||video.videoHeight===0){setUploadError('Camera preview is not ready yet.');return;}
    const canvas=document.createElement('canvas');canvas.width=video.videoWidth;canvas.height=video.videoHeight;
    const context=canvas.getContext('2d');if(!context){setUploadError('Could not capture a camera frame.');return;}
    context.drawImage(video,0,0,canvas.width,canvas.height);
    canvas.toBlob(blob=>{if(!blob){setUploadError('Could not create the captured photo.');return;}selectFile(new File([blob],`checksetu-evidence-${Date.now()}.jpg`,{type:'image/jpeg'}));closeCamera();requestLocation();},'image/jpeg',0.9);
  };
  const saveEvidence=async()=>{
    setUploadError(null);
    setSavedEvidence(null);
    if(!file){setUploadError('Choose a PDF, JPEG, or PNG file.');return;}
    if(!selectedInspection){setUploadError('Select an inspection to link this evidence to.');return;}
    setUploading(true);
    try{
      setSavedEvidence(await uploadEvidence(file,selectedInspection,coords??undefined));
    }catch(reason){
      setUploadError(errorMessage(reason,'Evidence upload could not be completed.'));
    }finally{
      setUploading(false);
    }
  };
  return <>
    <PageHeader title="Evidence Capture" subtitle="Upload inspection evidence to the private Supabase bucket through authenticated FastAPI"/>
    {inspectionError&&<div className="data-connection error" role="alert">{inspectionError} <button className="btn ghost" type="button" onClick={()=>setReload(value=>value+1)}>Retry</button></div>}
    {uploadError&&<div className="data-connection error" role="alert">{uploadError}</div>}
    {savedEvidence&&<div className="data-connection success" role="status">Evidence {savedEvidence.evidence_reference} and its metadata were saved. The object remains private in {savedEvidence.storage_bucket}; no public URL was created.</div>}
    <section className="evidence-layout"><article className="panel form-panel"><div className="panel-head"><div><h2>Capture details</h2><span>Supabase private storage · metadata linked to an inspection</span></div></div>
      <label>Inspection *<select value={selectedInspection} disabled={loadingInspections||!!inspectionError} onChange={event=>setSelectedInspection(event.target.value)}><option value="">{loadingInspections?'Loading visible inspections…':'Select an inspection'}</option>{inspections.map(inspection=><option key={inspection.id} value={inspection.id}>{inspection.reference_number} · {inspection.status}</option>)}</select></label>
      {inspections.length===0&&!loadingInspections&&!inspectionError&&<div className="empty-state">No inspections are visible to this account. Evidence cannot be uploaded without an authorized inspection.</div>}
      <div className="evidence-camera-actions"><button type="button" className="btn primary" onClick={()=>{setUploadError(null);if(window.matchMedia('(pointer: coarse)').matches)mobileCameraInputRef.current?.click();else void startCamera();}}>📷 Take photo</button><span>Use the rear camera on mobile, or the camera preview on desktop.</span></div>
      <input ref={mobileCameraInputRef} type="file" accept="image/*" capture="environment" hidden onChange={event=>{const photo=event.target.files?.[0];if(photo){selectFile(photo);requestLocation();}event.target.value='';}}/>
      <label className="upload-zone"><input type="file" accept="application/pdf,image/jpeg,image/png" onChange={e=>selectFile(e.target.files?.[0])}/>{preview?<img src={preview} alt="Selected evidence preview"/>:<><span>＋</span><strong>Select a PDF, JPEG, or PNG</strong><small>Private upload · maximum 50 MiB</small></>}</label>
      {file&&<p className="file-name">Selected: {file.name} · {(file.size/1024/1024).toFixed(2)} MiB</p>}
      <div className="location-panel"><div><small>Location status</small><strong>{location}</strong></div><button className="btn secondary" onClick={requestLocation}>⌖ Request location</button></div>
      {coords&&<div className="data-connection info" role="status">Device GPS: {coords.latitude.toFixed(6)}, {coords.longitude.toFixed(6)}. Coordinates will be saved with the evidence metadata.</div>}<div className="form-actions right"><button type="button" className="btn secondary" disabled={uploading} onClick={()=>selectFile(undefined)}>Clear file</button><button type="button" className="btn primary" disabled={!file||!selectedInspection||loadingInspections||!!inspectionError||uploading} onClick={()=>void saveEvidence()}>{uploading?'Uploading privately…':'Upload evidence'}</button></div>
    </article><aside className="panel capture-guidance"><h2>Capture guidance</h2><div><span>1</span><p><strong>Choose an authorized inspection</strong><small>The API applies the caller’s Supabase RLS permissions.</small></p></div><div><span>2</span><p><strong>Take a photo or choose a file</strong><small>JPEG/PNG images and PDF files upload to private storage.</small></p></div><div><span>3</span><p><strong>Upload and verify metadata</strong><small>Hash and capture time are stored with evidence metadata.</small></p></div></aside></section>
    {cameraOpen&&<div className="readiness-camera-backdrop" role="dialog" aria-modal="true" aria-label="Take evidence photo"><section className="readiness-camera-card"><div className="panel-head"><div><h2>Take evidence photo</h2><span>Keep the evidence in frame, then capture.</span></div><button type="button" className="btn secondary" onClick={closeCamera}>Close</button></div><video ref={videoRef} autoPlay playsInline muted/><div className="readiness-camera-actions"><button type="button" className="btn secondary" onClick={closeCamera}>Cancel</button><button type="button" className="btn primary" onClick={capturePhoto}>Capture photo</button></div></section></div>}
  </>;
}

function EvidenceRepository() {
  const [search,setSearch]=useState('');
  const [chain,setChain]=useState('All');
  const evidence=demoInspections.flatMap(i=>i.evidence.map(e=>({...e,inspection:i.referenceNumber,vehicle:i.vehicleRegistration})));
  const filtered=evidence.filter(e=>(chain==='All'||e.chainStatus===chain)&&`${e.evidenceReference} ${e.inspection} ${e.vehicle}`.toLowerCase().includes(search.toLowerCase()));
  return <>
    <PageHeader title="Evidence Repository" subtitle="Synthetic examples only · uploaded evidence metadata is not listed here yet"/>
    <article className="panel"><div className="repository-toolbar"><label className="compact-search wide"><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search reference, vehicle or inspection"/><b>⌕</b></label><select value={chain} onChange={e=>setChain(e.target.value)}><option>All</option><option>captured</option><option>verified</option><option>transferred</option></select><span>{filtered.length} items</span></div>
      {filtered.length?<div className="evidence-grid">{filtered.map(e=><article className="evidence-card" key={e.id}><div className="evidence-thumb">Evidence<br/><b>{(e.mimeType.split('/')[1]||'FILE').toUpperCase()}</b></div><div className="evidence-meta"><div className="record-head"><strong>{e.evidenceReference}</strong><Badge tone={e.chainStatus==='verified'?'green':'gold'}>{e.chainStatus}</Badge></div><dl><div><dt>Inspection</dt><dd>{e.inspection}</dd></div><div><dt>Captured</dt><dd>{shortDate(e.captureTime)}</dd></div><div><dt>Coordinates</dt><dd>{e.coordinates}</dd></div></dl><p className="hash">{e.storageObjectPath}</p><button className="btn ghost">View metadata</button></div></article>)}</div>:<div className="empty-state"><span>⌕</span><h3>No evidence matches</h3><p>Change the reference or chain-status filter.</p></div>}
    </article>
  </>;
}

function ViolationManagement() {
  const [filter,setFilter]=useState('all');
  const records=demoInspections.flatMap(i=>i.findings.map(f=>({...f,inspection:i.referenceNumber,vehicle:i.vehicleRegistration})));
  const filtered=records.filter(r=>filter==='all'||r.status===filter);
  return <>
    <PageHeader title="Violation Management" subtitle="Synthetic demo findings only · enforcement actions are not connected"/>
    <div className="review-banner"><span>!</span><div><strong>Human review required</strong><p>This demo does not determine guilt, legal thresholds or enforcement actions.</p></div></div>
    <article className="panel"><div className="repository-toolbar"><div className="segmented"><button className={filter==='all'?'active':''} onClick={()=>setFilter('all')}>All</button><button className={filter==='reported'?'active':''} onClick={()=>setFilter('reported')}>Reported</button><button className={filter==='under_review'?'active':''} onClick={()=>setFilter('under_review')}>Under review</button><button className={filter==='referred'?'active':''} onClick={()=>setFilter('referred')}>Referred</button></div><span>{filtered.length} findings</span></div>
      <div className="table-wrap"><table><thead><tr><th>Finding</th><th>Category</th><th>Linked inspection</th><th>Vehicle</th><th>Status</th><th>Action</th></tr></thead><tbody>{filtered.map(r=><tr key={r.id}><td><strong>{r.description}</strong><small className="cell-sub">{r.amountOrQuantity}</small></td><td>{r.type==='cash'?'Cash':'Goods'}</td><td className="strong">{r.inspection}</td><td>{r.vehicle}</td><td><Badge tone={r.status==='cleared'?'green':r.status==='under_review'||r.status==='referred'?'gold':'blue'}>{r.status}</Badge></td><td><select className="compact-select" defaultValue={r.status}><option value="reported">Reported</option><option value="under_review">Under review</option><option value="cleared">Cleared</option><option value="referred">Referred</option></select></td></tr>)}</tbody></table></div>
    </article>
  </>;
}

function IncidentManagement() {
  const [status,setStatus]=useState('all');
  const [records,setRecords]=useState<APIIncident[]>([]);
  const [checkposts,setCheckposts]=useState<APICheckpost[]>([]);
  const [inspections,setInspections]=useState<APIInspection[]>([]);
  const [selectedId,setSelectedId]=useState('');
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState<string|null>(null);
  const [reload,setReload]=useState(0);
  const [reportOpen,setReportOpen]=useState(false);
  const [saving,setSaving]=useState(false);
  const [saveError,setSaveError]=useState<string|null>(null);
  const [savedReference,setSavedReference]=useState<string|null>(null);
  const [form,setForm]=useState<APIIncidentCreate>({
    checkpost_id:'',
    inspection_id:null,
    incident_type:'',
    severity:null,
    summary:'',
    occurred_at:'',
  });

  useEffect(()=>{
    let cancelled=false;
    setLoading(true);
    setError(null);
    void Promise.all([listIncidents(),getCheckposts(),listInspections()])
      .then(([incidentRows,checkpostRows,inspectionRows])=>{
        if(cancelled)return;
        setRecords(incidentRows);
        setCheckposts(checkpostRows.filter(checkpost=>checkpost.status==='Active'));
        setInspections(inspectionRows);
        setSelectedId(current=>incidentRows.some(row=>row.id===current)?current:incidentRows[0]?.id??'');
      })
      .catch(reason=>{if(!cancelled)setError(errorMessage(reason,'Could not load incident data from FastAPI.'));})
      .finally(()=>{if(!cancelled)setLoading(false);});
    return ()=>{cancelled=true;};
  },[reload]);

  const filtered=records.filter(record=>status==='all'||record.status===status);
  const selected=filtered.find(record=>record.id===selectedId)||filtered[0];
  const startReport=()=>{
    const now=new Date();
    now.setMinutes(now.getMinutes()-now.getTimezoneOffset());
    setForm({
      checkpost_id:'',
      inspection_id:null,
      incident_type:'',
      severity:null,
      summary:'',
      occurred_at:now.toISOString().slice(0,16),
    });
    setSavedReference(null);
    setSaveError(null);
    setReportOpen(true);
  };
  const submitReport=async(event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault();
    setSaving(true);
    setSaveError(null);
    try{
      const created=await reportIncident({...form,occurred_at:new Date(form.occurred_at).toISOString()});
      setSavedReference(created.reference_number);
      setReportOpen(false);
      setReload(value=>value+1);
    }catch(reason){
      setSaveError(errorMessage(reason,'Incident report could not be saved.'));
    }finally{
      setSaving(false);
    }
  };
  return <>
    <PageHeader title="Incident Management" subtitle="Authenticated incident reports and records from local Supabase" action={<button className="btn primary" type="button" onClick={startReport}>＋ Report incident</button>}/>
    {savedReference&&<div className="data-connection success" role="status">Incident {savedReference} was saved with status reported. No enforcement decision was made.</div>}
    {error&&<div className="data-connection error" role="alert">{error} <button className="btn ghost" type="button" onClick={()=>setReload(value=>value+1)}>Retry</button></div>}
    {saveError&&<div className="data-connection error" role="alert">{saveError}</div>}
    <section className="incident-layout"><article className="panel incident-list"><div className="panel-head"><div><h2>Incidents</h2><span>{loading?'Loading…':`${filtered.length} RLS-visible records`}</span></div><button className="btn secondary" type="button" disabled={loading} onClick={()=>setReload(value=>value+1)}>Refresh</button></div><select className="full-select" value={status} onChange={e=>setStatus(e.target.value)}><option value="all">All statuses</option><option value="reported">Reported</option><option value="under_review">Under review</option><option value="action_required">Action required</option><option value="closed">Closed</option></select>
      {error?<div className="empty-state">Incident data is hidden because the live request failed.</div>:loading?<div className="empty-state">Loading incidents…</div>:filtered.length===0?<div className="empty-state">No incidents are visible for this account.</div>:filtered.map(record=><button className={`incident-item ${selected?.id===record.id?'selected':''}`} key={record.id} onClick={()=>setSelectedId(record.id)}><div className="record-head"><strong>{record.reference_number}</strong><Badge tone={record.status==='closed'?'green':'gold'}>{record.status.replace('_',' ')}</Badge></div><small>{record.incident_type}</small><span>{shortDate(record.occurred_at)}</span></button>)}
    </article>
    {selected&&!error&&<article className="panel incident-detail"><div className="detail-head"><div><p className="form-kicker">INCIDENT DETAIL</p><h2>{selected.reference_number}</h2></div><Badge tone={selected.status==='closed'?'green':'gold'}>{selected.status.replace('_',' ')}</Badge></div><dl className="detail-grid"><div><dt>Type</dt><dd>{selected.incident_type}</dd></div><div><dt>Severity</dt><dd>{selected.severity||'Not specified'}</dd></div><div><dt>Checkpost</dt><dd>{selected.checkpost?.name||'Restricted by RLS'}</dd></div><div><dt>Inspection</dt><dd>{selected.inspection?.reference_number||'Not linked'}</dd></div><div><dt>Occurred</dt><dd>{shortDate(selected.occurred_at)}</dd></div></dl><p className="incident-summary">{selected.summary}</p><div className="data-connection info">Incident reports are stored in Supabase. Follow-up actions are not connected in this workflow.</div></article>}
    </section>
    {reportOpen&&<div className="modal-backdrop" onMouseDown={()=>{if(!saving)setReportOpen(false);}}><form className="modal small-modal" onSubmit={event=>void submitReport(event)} onMouseDown={event=>event.stopPropagation()}><div className="modal-head"><h2>Report incident</h2><button className="icon-button" type="button" disabled={saving} onClick={()=>setReportOpen(false)}>×</button></div>
      <label>Active checkpost *<select required value={form.checkpost_id} onChange={event=>setForm(current=>({...current,checkpost_id:event.target.value}))}><option value="">Select an RLS-visible active checkpost</option>{checkposts.map(checkpost=><option key={checkpost.id} value={checkpost.id}>{checkpost.code} · {checkpost.name}</option>)}</select></label>
      <label>Linked inspection (optional)<select value={form.inspection_id??''} onChange={event=>setForm(current=>({...current,inspection_id:event.target.value||null}))}><option value="">No linked inspection</option>{inspections.map(inspection=><option key={inspection.id} value={inspection.id}>{inspection.reference_number}</option>)}</select></label>
      <label>Incident type *<input required maxLength={120} value={form.incident_type} onChange={event=>setForm(current=>({...current,incident_type:event.target.value}))}/></label>
      <label>Severity<select value={form.severity??''} onChange={event=>setForm(current=>({...current,severity:event.target.value||null}))}><option value="">Not specified</option><option>Low</option><option>Medium</option><option>High</option></select></label>
      <label>Occurred at *<input required type="datetime-local" value={form.occurred_at} onChange={event=>setForm(current=>({...current,occurred_at:event.target.value}))}/></label>
      <label>Summary *<textarea required maxLength={4000} value={form.summary} onChange={event=>setForm(current=>({...current,summary:event.target.value}))}/></label>
      <div className="data-connection info">The server derives the reporting user from the verified Supabase token and always creates a reported record. Roles are not accepted from the browser.</div>
      <div className="modal-actions"><button className="btn secondary" type="button" disabled={saving} onClick={()=>setReportOpen(false)}>Cancel</button><button className="btn primary" type="submit" disabled={saving||checkposts.length===0}>{saving?'Saving report…':'Submit report'}</button></div>
    </form></div>}
  </>;
}

function LiveMonitoring() {
  const [paused,setPaused]=useState(false);
  const events=[['08:48','Inspection submitted','INS-SYN-2026-001','under_review'],['08:36','Evidence metadata captured','EV-SYN-2026-101','captured'],['08:26','Document check opened for review','INS-SYN-2026-001','action_required'],['07:58','Officer at check post','CP-SYN-101','active']] as const;
  return <>
    <PageHeader title="Live Monitoring" subtitle="Synthetic current activity and check post status" action={<button className="btn secondary" onClick={()=>setPaused(p=>!p)}>{paused?'▶ Resume demo':'Ⅱ Pause demo'}</button>}/>
    <div className={`live-banner ${paused?'paused':''}`}><i/><div><strong>{paused?'Synthetic stream paused':'Synthetic demo stream active'}</strong><span>{paused?'Activity is shown as a static snapshot':'No real-time backend is connected'}</span></div></div>
    <section className="live-layout"><article className="panel live-checkpost"><div className="live-photo"><Badge tone="red">● LIVE</Badge><div className="road-cones"><i/><i/><i/></div><div className="live-vehicle"><span/><i/><i/></div></div><div className="live-caption"><strong>Sagara Check Post</strong><Badge tone="green">Camera online</Badge></div></article><article className="panel live-stats"><div className="panel-head"><div><h2>Check Post Activity</h2><span>Current synthetic counts</span></div></div><div className="live-stat"><i/><strong>Sagara</strong><span>24 vehicles</span></div><div className="live-stat"><i/><strong>Narsipura</strong><span>18 vehicles</span></div><div className="live-stat"><i/><strong>Shivamogga</strong><span>23 vehicles</span></div><div className="live-stat"><i/><strong>Nidaghatta</strong><span>15 vehicles</span></div></article></section>
  </>;
}

function AlertsNotifications({roleCodes}:{roleCodes:string[]}) {
  const [priority,setPriority]=useState('All');
  const [read,setRead]=useState<string[]>([]);
  const [sosAlerts,setSosAlerts]=useState<APIEmergencyAlert[]>([]);
  const [sosError,setSosError]=useState<string|null>(null);
  const [sosLoading,setSosLoading]=useState(true);
  const [responding,setResponding]=useState<string|null>(null);
  const canRespond=roleCodes.includes('supervisor')||roleCodes.includes('admin');
  const refreshSos=async()=>{
    try{setSosAlerts(await listEmergencyAlerts());setSosError(null);}
    catch(reason){setSosError(errorMessage(reason,'Could not load authenticated emergency alerts.'));}
    finally{setSosLoading(false);}
  };
  useEffect(()=>{
    void refreshSos();
    const timer=window.setInterval(()=>void refreshSos(),10000);
    return ()=>window.clearInterval(timer);
  },[]);
  const nextStatus=(status:APIEmergencyAlert['status']):APIEmergencyAlert['status']|null=>
    status==='alert_received'?'acknowledged':status==='acknowledged'?'assistance_dispatched':status==='assistance_dispatched'?'resolved':null;
  const statusAction=(status:APIEmergencyAlert['status'])=>
    status==='alert_received'?'Acknowledge alert':status==='acknowledged'?'Mark assistance dispatched':status==='assistance_dispatched'?'Resolve alert':null;
  const updateSos=async(alert:APIEmergencyAlert)=>{
    const status=nextStatus(alert.status);if(!status)return;
    setResponding(alert.id);setSosError(null);
    try{await updateEmergencyAlertStatus(alert.id,status);await refreshSos();}
    catch(reason){setSosError(errorMessage(reason,'Could not update the emergency response status.'));}
    finally{setResponding(null);}
  };
  const alerts=[
    {id:'a1',priority:'High',title:'Document verification needs review',detail:'Inspection INS-SYN-2026-001 · Synthetic document was unable to verify',time:'12 minutes ago'},
    {id:'a2',priority:'Medium',title:'Evidence chain status updated',detail:'EV-SYN-2026-101 moved to verified status',time:'34 minutes ago'},
    {id:'a3',priority:'Medium',title:'Incident follow-up assigned',detail:'INC-SYN-2026-101 requires a supervisor action',time:'1 hour ago'},
    {id:'a4',priority:'Low',title:'Check post status changed',detail:'Synthetic East Junction remains active',time:'3 hours ago'},
  ];
  const filtered=alerts.filter(a=>priority==='All'||a.priority===priority);
  return <>
    <PageHeader title="Alerts & Notifications" subtitle="Authenticated notifications with RLS-scoped emergency alerts" action={<button className="btn secondary" onClick={()=>setRead(alerts.map(a=>a.id))}>Mark all read</button>}/>
    <section className="panel emergency-alert-center">
      <div className="panel-head"><div><h2><span aria-hidden="true">●</span> Emergency assistance</h2><span>Demo dashboard polling · refreshes every 10 seconds · no external police dispatch</span></div><button className="btn secondary" type="button" onClick={()=>void refreshSos()}>Refresh</button></div>
      {sosError&&<div className="data-connection error" role="alert">{sosError}</div>}
      {sosLoading?<div className="empty-state">Loading authorized emergency alerts…</div>:sosAlerts.length===0?<div className="empty-state">No emergency alerts are visible to this account.</div>:<div className="emergency-alert-list">{sosAlerts.map(alert=>{
        const action=statusAction(alert.status);
        return <article className={`emergency-alert-card ${alert.status}`} key={alert.id}>
          <div className="emergency-alert-heading"><div><strong>EMERGENCY – OFFICER ASSISTANCE REQUIRED</strong><small>{alert.reference_number} · {shortDate(alert.created_at)}</small></div><Badge tone={alert.status==='resolved'?'green':'red'}>{alert.status.replace(/_/g,' ')}</Badge></div>
          <p>{alert.alert_message}</p>
          <dl className="emergency-alert-details">
            <div><dt>Officer</dt><dd>{alert.officer?.display_name||'Authorized officer'}{alert.officer?.badge_reference?` · ${alert.officer.badge_reference}`:''}</dd></div>
            <div><dt>Assigned checkpost</dt><dd>{alert.checkpost?.name||alert.checkpost_id}</dd></div>
            <div><dt>Receiving station</dt><dd>{alert.station?.name||'Assigned station'}</dd></div>
            <div><dt>Location</dt><dd>{alert.latitude.toFixed(5)}, {alert.longitude.toFixed(5)} · {alert.location_source==='device_gps'?'device GPS':'assigned checkpost fallback'} · see GIS Map Dashboard</dd></div>
            {alert.inspection_id&&<div><dt>Inspection</dt><dd>{alert.inspection_id}</dd></div>}
          </dl>
          {canRespond&&action&&<div className="emergency-response-actions"><button className="btn primary" type="button" disabled={responding===alert.id} onClick={()=>void updateSos(alert)}>{responding===alert.id?'Updating…':action}</button></div>}
          {alert.responded_by&&<small className="emergency-response-audit">Response update recorded for authorized account {alert.responded_by.slice(0,8)}.</small>}
        </article>;
      })}</div>}
    </section>
    <section className="alerts-layout"><article className="panel notification-feed"><div className="panel-head"><div><h2>Notification feed</h2><span>{filtered.length} notifications</span></div></div><div className="segmented">{['All','High','Medium','Low'].map(p=><button key={p} className={priority===p?'active':''} onClick={()=>setPriority(p)}>{p}</button>)}</div>
      {filtered.map(a=><button className={`notification-row ${read.includes(a.id)?'read':''}`} key={a.id} onClick={()=>setRead(v=>v.includes(a.id)?v:[...v,a.id])}><span className={`priority-icon ${a.priority.toLowerCase()} `}>{a.priority==='High'?'!':'i'}</span><div><strong>{a.title}</strong><p>{a.detail}</p><small>{a.time}</small></div><Badge tone={a.priority==='High'?'red':a.priority==='Medium'?'gold':'blue'}>{a.priority}</Badge></button>)}
    </article><aside className="panel notification-summary"><h2>Summary</h2><div><span>Unread</span><strong>{alerts.filter(a=>!read.includes(a.id)).length}</strong></div><div><span>High priority</span><strong>{alerts.filter(a=>a.priority==='High').length}</strong></div><div><span>Demo alerts</span><strong>{alerts.length}</strong></div></aside></section>
  </>;
}

function ReportsAnalytics() {
  const [range,setRange]=useState('Last 7 days');
  const statusCounts=demoInspections.reduce<Record<string,number>>((n,i)=>{n[i.status]=(n[i.status]||0)+1;return n;},{});
  const max=Math.max(...Object.values(statusCounts),1);
  return <>
    <PageHeader title="Reports & Analytics" subtitle="Metrics and breakdowns from the synthetic demo dataset" action={<button className="btn secondary" onClick={()=>window.print()}>Export / print</button>}/>
    <div className="report-tabs"><button className="active">Overview</button><button>Check Posts</button><button>Vehicles</button><button>Violations</button></div>
    <section className="report-toolbar"><div><label>Date range<select value={range} onChange={e=>setRange(e.target.value)}><option>Today</option><option>Last 7 days</option><option>Last 30 days</option></select></label><label>Check post<select><option>All check posts</option>{checkposts.map(c=><option key={c.id}>{c.name}</option>)}</select></label></div><span>{range} · Synthetic data</span></section>
    <section className="metric-grid report-metrics"><Metric label="Total inspections" value={demoInspections.length} note="Selected demo period" tone="navy"/><Metric label="Completed" value={demoInspections.filter(i=>i.status==='completed').length} note="Closed records" tone="green"/><Metric label="Awaiting review" value={demoInspections.filter(i=>i.status==='under_review'||i.status==='referred').length} note="Human review queue" tone="gold"/><Metric label="Evidence items" value={demoInspections.reduce((n,i)=>n+i.evidence.length,0)} note="Metadata records" tone="blue"/></section>
    <section className="dashboard-grid"><article className="panel"><div className="panel-head"><div><h2>Inspection status</h2><span>Distribution across demo records</span></div></div><div className="status-chart">{Object.entries(statusCounts).map(([s,n])=><div key={s}><span>{s.replace('_',' ')}</span><i><b style={{width:`${n/max*100}%`}}/></i><strong>{n}</strong></div>)}</div></article>
    <article className="panel"><div className="panel-head"><div><h2>Compliance Overview</h2><span>Human-review rate</span></div></div><div className="compliance-layout"><div className="compliance-ring"><strong>82%</strong><span>Compliance</span></div><div className="compliance-list"><span><i className="green"/>Compliant <b>82%</b></span><span><i className="gold"/>Review <b>12%</b></span><span><i className="red"/>Action <b>6%</b></span></div></div></article></section>
  </>;
}

function Administration() {
  const [tab,setTab]=useState<'Users'|'Check Posts'|'System Logs'>('Users');
  const users=[{name:'Synthetic Supervisor 01',ref:'SUP-SYN-001',role:'Supervisor',district:'Synthetic District',status:'Active'},{name:'Synthetic Field Officer 01',ref:'OFF-SYN-001',role:'Field Officer',district:'Synthetic District',status:'Active'},{name:'Synthetic Field Officer 02',ref:'OFF-SYN-002',role:'Field Officer',district:'Synthetic District',status:'Active'}];
  const logs=[['14:52','System','Configuration view accessed','Synthetic Admin'],['14:34','Role','No role changes in demo mode','Synthetic Supervisor'],['13:58','Storage','Private evidence policy review','Synthetic Admin']];
  return <>
    <PageHeader title="Administration" subtitle="Synthetic users, check posts and system activity"/>
    <section className="metric-grid report-metrics"><Metric label="Users" value={users.length} note="Synthetic accounts" tone="navy"/><Metric label="Roles" value={3} note="Field Officer, Supervisor, Admin" tone="blue"/><Metric label="Check posts" value={checkposts.length} note="Synthetic locations" tone="green"/><Metric label="Audit entries" value={logs.length} note="Local demo log" tone="gold"/></section>
    <article className="panel"><div className="tabs admin-tabs">{(['Users','Check Posts','System Logs'] as const).map(t=><button key={t} className={tab===t?'active':''} onClick={()=>setTab(t)}>{t}</button>)}</div>
      {tab==='Users'&&<div className="table-wrap"><table><thead><tr><th>User</th><th>Reference</th><th>Role</th><th>District</th><th>Status</th><th>Action</th></tr></thead><tbody>{users.map(u=><tr key={u.ref}><td><strong>{u.name}</strong></td><td>{u.ref}</td><td><Badge>{u.role}</Badge></td><td>{u.district}</td><td><Badge tone="green">{u.status}</Badge></td><td><button className="btn ghost">Manage</button></td></tr>)}</tbody></table></div>}
      {tab==='Check Posts'&&<div className="table-wrap"><table><thead><tr><th>Reference</th><th>Name</th><th>Station</th><th>Status</th><th>Action</th></tr></thead><tbody>{checkposts.map(c=><tr key={c.id}><td>{c.code}</td><td><strong>{c.name}</strong></td><td>{c.station}</td><td><Badge tone={c.status==='Active'?'green':'gold'}>{c.status}</Badge></td><td><button className="btn ghost">Configure</button></td></tr>)}</tbody></table></div>}
      {tab==='System Logs'&&<div className="table-wrap"><table><thead><tr><th>Time</th><th>Category</th><th>Event</th><th>Actor</th></tr></thead><tbody>{logs.map(l=><tr key={l[0]+l[2]}><td>{l[0]}</td><td><Badge>{l[1]}</Badge></td><td>{l[2]}</td><td>{l[3]}</td></tr>)}</tbody></table></div>}
    </article>
  </>;
}

type APIReachability =
  | { state:'unconfigured' }
  | { state:'checking' }
  | { state:'unreachable'; error?:string }
  | { state:'reachable'; health:APIHealth };

function fastAPIStatusMessage(reachability:APIReachability) {
  if(reachability.state==='unconfigured')return 'FastAPI URL is not configured. Set VITE_AI_SERVICE_URL in the web local environment and restart Vite.';
  if(reachability.state==='checking')return 'FastAPI URL configured; checking /health from this browser…';
  if(reachability.state==='unreachable')return reachability.error??'FastAPI URL configured, but the service is not reachable.';
  if(!reachability.health.configuration.supabase)return 'FastAPI URL configured and reachable, but backend Supabase settings are missing; authenticated data routes will fail closed until configured.';
  return 'FastAPI URL configured and reachable. Authenticated data requests remain subject to Supabase role checks and RLS.';
}

function DataConnectionNotice({error,reachability,onRetry}:{error:string|null;reachability:APIReachability;onRetry:()=>void}) {
  const firebaseStatus=firebaseApp?'Firebase configured · app only; no Firebase services started.':'Firebase not configured.';
  const apiStatus=fastAPIStatusMessage(reachability);
  const failed=Boolean(error)||reachability.state==='unreachable'||reachability.state==='unconfigured'
    ||(reachability.state==='reachable'&&!reachability.health.configuration.supabase);
  return <div className={`data-connection ${failed?'error':'success'}`} role={failed?'alert':'status'}>
    {error&&<span>{error} </span>}{apiStatus} {firebaseStatus}
    {reachability.state!=='checking'&&<button className="btn ghost" type="button" onClick={onRetry}>Check FastAPI</button>}
  </div>;
}

interface SignedInIdentity {
  email:string;
  displayName:string;
  role:string;
  roleCodes:string[];
}

function App() {
  const [identity,setIdentity]=useState<SignedInIdentity|null>(null);
  const [loginError,setLoginError]=useState<string|null>(null);
  const [loginLoading,setLoginLoading]=useState(false);
  const [connectionError,setConnectionError]=useState<string|null>(null);
  const [apiReachability,setAPIReachability]=useState<APIReachability>(
    clientEnv.aiServiceUrl?{state:'checking'}:{state:'unconfigured'},
  );
  const [healthCheckGeneration,setHealthCheckGeneration]=useState(0);
  const [signingOut,setSigningOut]=useState(false);
  const [active,setActive]=useState<Screen>('Dashboard');
  const [menuOpen,setMenuOpen]=useState(false);
  const [profileOpen,setProfileOpen]=useState(false);
  const [notificationsOpen,setNotificationsOpen]=useState(false);
  const [operationalData]=useState<OperationalData>(()=>demoOperationalData());

  useEffect(()=>{
    let cancelled=false;
    let timer:number|undefined;
    const check=async()=>{
      if(!clientEnv.aiServiceUrl){
        setAPIReachability({state:'unconfigured'});
        return;
      }
      setAPIReachability({state:'checking'});
      try{
        const health=await checkAPIHealth();
        if(!cancelled)setAPIReachability({state:'reachable',health});
      }catch(reason){
        if(!cancelled)setAPIReachability({state:'unreachable',error:errorMessage(reason,'FastAPI health check failed.')});
      }finally{
        if(!cancelled)timer=window.setTimeout(()=>void check(),15000);
      }
    };
    void check();
    return ()=>{cancelled=true;if(timer!==undefined)window.clearTimeout(timer);};
  },[healthCheckGeneration]);

  const handleLogin=async(email:string,password:string)=>{
    if(!supabase){
      setLoginError('Local Supabase credentials are missing. Configure the local URL and publishable key, then restart Vite.');
      return;
    }
    setLoginLoading(true);
    setLoginError(null);
    try{
      const {data,error}=await supabase.auth.signInWithPassword({email:email.trim(),password});
      if(error){
        const invalidCredentials=error.code==='invalid_credentials'||error.message.toLowerCase().includes('invalid login credentials');
        setLoginError(invalidCredentials?'Email or password is incorrect.':`Local Supabase sign-in failed: ${error.message}`);
        return;
      }
      if(!data.user){
        setLoginError('Supabase sign-in completed without returning an authenticated user.');
        return;
      }
      try{
        const account=await loadProfileAndRoles(data.user.id);
        setIdentity({
          email:data.user.email??email.trim(),
          displayName:account.profile.displayName,
          role:account.roles.map(role=>role.name).join(' · '),
          roleCodes:account.roles.map(role=>role.code),
        });
        setConnectionError(null);
      }catch(reason){
        const message=reason instanceof ProfileSetupError
          ?reason.message
          :`Could not load the signed-in profile and role from the local database: ${errorMessage(reason,'Unexpected database error.')}`;
        try{
          const {error:signOutError}=await supabase.auth.signOut();
          setLoginError(signOutError?`${message} The unusable session could not be cleared: ${signOutError.message}`:message);
        }catch(signOutReason){
          setLoginError(`${message} The unusable session could not be cleared: ${errorMessage(signOutReason,'Unexpected sign-out error.')}`);
        }
      }
    }catch(reason){
      setLoginError(`Local Supabase sign-in failed: ${errorMessage(reason,'Unexpected authentication error.')}`);
    }finally{
      setLoginLoading(false);
    }
  };

  const handleSignOut=async()=>{
    if(!supabase){
      setIdentity(null);
      return;
    }
    setSigningOut(true);
    setConnectionError(null);
    try{
      const {error}=await supabase.auth.signOut();
      if(error){
        setConnectionError(`Could not sign out from local Supabase: ${error.message}`);
        return;
      }
      setIdentity(null);
      setActive('Dashboard');
      setProfileOpen(false);
      setNotificationsOpen(false);
    }catch(reason){
      setConnectionError(`Could not sign out from local Supabase: ${errorMessage(reason,'Unexpected sign-out error.')}`);
    }finally{
      setSigningOut(false);
    }
  };

  if(!identity)return <Login onLogin={handleLogin} error={loginError} loading={loginLoading} configured={isSupabaseConfigured} apiReachability={apiReachability} onRetryAPI={()=>setHealthCheckGeneration(value=>value+1)}/>;
  const render=()=>{
    switch(active){
      case 'Dashboard':return <Dashboard checkposts={operationalData.checkposts}/>;
      case 'GIS Map Dashboard':return <GisMap checkposts={operationalData.checkposts}/>;
      case 'Check Post Management':return <CheckPostManagement/>;
      case 'Vehicle Inspection':return <VehicleInspection roleCodes={identity.roleCodes}/>;
      case 'Driver & Passenger Details':return <DriverPassengerDetails/>;
      case 'Document Verification':return <DocumentVerification/>;
      case 'Cash & Goods Inspection':return <CashGoods/>;
      case 'Evidence Capture':return <EvidenceCapture/>;
      case 'Evidence Repository':return <EvidenceRepository/>;
      case 'Violation Management':return <ViolationManagement/>;
      case 'Incident Management':return <IncidentManagement/>;
      case 'Live Monitoring':return <LiveMonitoring/>;
      case 'Alerts & Notifications':return <AlertsNotifications roleCodes={identity.roleCodes}/>;
      case 'Reports & Analytics':return <ReportsAnalytics/>;
      case 'Administration':return <Administration/>;
      default:return <Dashboard checkposts={operationalData.checkposts}/>;
    }
  };
  return <div className="app-frame">
    <header className="reference-banner">
      <div className="reference-banner-main">
        <img className="reference-shield reference-logo" src="/checksetu-logo.png" alt="CheckSetu logo"/>
        <div className="reference-brand">
          <strong>Shivamogga District Police</strong>
          <span>Digital Election Check Post &amp; Vehicle Inspection Management System</span>
        </div>
      </div>
      <div className="reference-tagline">Safe Elections... Secure District...</div>
    </header>
    <div className="app-shell">
      <aside className={`sidebar ${menuOpen?'open':''}`}>
        <nav>{screens.slice(1).map((name)=><button key={name} className={active===name?'active':''} onClick={()=>{setActive(name);setMenuOpen(false)}}><span>{navIcons[name]}</span><b>{name}</b></button>)}</nav>
        <button className="sidebar-signout" disabled={signingOut} onClick={()=>void handleSignOut()}>↪ Sign out</button>
      </aside>
      {menuOpen&&<button className="mobile-backdrop" aria-label="Close menu" onClick={()=>setMenuOpen(false)}/>}
      <div className="app-workspace">
        <header className="top-header">
          <button className="menu-button" onClick={()=>setMenuOpen(true)}>☰</button>
          <div className="header-title"><strong>{active}</strong><span>Shivamogga Police · {identity.role} Console</span></div>
          <div className="header-tools">
            <button className="header-icon" onClick={()=>{setNotificationsOpen(v=>!v);setProfileOpen(false)}} aria-label="Notifications">♢<i/></button>
            <button className="profile-button" onClick={()=>{setProfileOpen(v=>!v);setNotificationsOpen(false)}}><span>{identity.displayName.split(/\s+/).filter(Boolean).slice(0,2).map(part=>part[0]).join('').toUpperCase()||'U'}</span><b>⌄</b></button>
            {notificationsOpen&&<div className="header-popover notification-popover"><strong>Notifications</strong><button onClick={()=>setActive('Alerts & Notifications')}>Document review · 12 min ago</button><button onClick={()=>setActive('Alerts & Notifications')}>Evidence verified · 34 min ago</button></div>}
            {profileOpen&&<div className="header-popover profile-popover"><strong>{identity.displayName}</strong><small>{identity.email}</small><button onClick={()=>setActive('Administration')}>Administration</button><button disabled={signingOut} onClick={()=>void handleSignOut()}>Sign out</button></div>}
          </div>
        </header>
        <main className="content"><DataConnectionNotice error={connectionError} reachability={apiReachability} onRetry={()=>setHealthCheckGeneration(value=>value+1)}/>{render()}</main>
      </div>
    </div>
  </div>;
}

export default App;



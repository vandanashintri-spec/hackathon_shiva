import { DuplicateInspectionAlert } from './DuplicateInspectionAlert';
import { DashboardQuickActions, RecentInspectionPanel } from './DashboardTools';
import { EmergencyNotice } from './EmergencyNotice';
import { DemoMonitoringSummary } from './DemoMonitoring';
import { LiveMonitoring } from './LiveMonitoring';
import { CashGoodsModule } from './CashGoodsModule';
import { PeopleDirectory } from './PeopleDirectory';
import { PlateScanner } from './PlateScanner';
import { GisDashboard } from './GisDashboard';
import { DemoSimulator } from './DemoSimulator';
import { CheckPostManagement } from './CheckPostManagement';
import { DashboardReports } from './DashboardReports';
import { PhotoReviewScreen } from './PhotoReviewScreen';

import { InspectionVoiceAssistant, type VoiceValues } from './InspectionVoiceAssistant';
import { InspectionReportPanel } from './InspectionReportPanel';
import { EvidenceLocationMap, type EvidenceCoordinates } from './EvidenceLocationMap';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { MapContainer, TileLayer, Marker, Popup } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { demoInspections } from './data/inspectionDemoData';
import { isSupabaseConfigured } from './config/env';
import { supabase } from './data/supabaseClient';
import {
  loadProfileAndRoles,
  ProfileSetupError,
  type CreatedVehicleInspection,
} from './data/supabaseData';
import {
  createInspection,
  savePhotoReview,
  getCheckposts,
  getInspection,
  listEmergencyAlerts,
  listIncidents,
  listInspections,
  getInspectionSummary,
  type InspectionSummary,
  reportIncident,
  updateEmergencyAlertStatus,
  uploadEvidence,
  type APICheckpost,
  type APIEmergencyAlert,
  type APIIncident,
  type APIIncidentCreate,
  type APIInspection,
  type APIEvidence,
} from './data/apiClient';
import {
  demoCheckposts as checkposts,
  demoOperationalData,
  type CheckpostRecord,
  type OperationalData,
} from './data/operationalData';

const screens = [
  'Login / Sign In','Dashboard','GIS Map Dashboard','Check Post Management','Vehicle Inspection',
  'Driver & Passenger Details','Cash & Goods Inspection','Evidence Capture','Photo Review',
  'Violation Management','Incident Management','Live Monitoring',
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
  'Cash & Goods Inspection':'₹',
  'Evidence Capture':'◉',
  'Photo Review':'▣',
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

function Login({onLogin,error,loading,configured,onDemo}:{onLogin:(email:string,password:string)=>Promise<void>;error:string|null;loading:boolean;configured:boolean;onDemo:()=>void}) {
  const [email,setEmail]=useState('');
  const [password,setPassword]=useState('');
  return <main className="login-page">
    <section className="login-welcome">
      <img className="login-brand-logo" src="/checksetu-logo.png" alt="Karnataka Police emblem"/>
      <p>Shivamogga Police</p>
      <h1>Election Inspection</h1>
      <span>Digital Election Check Post &amp;<br/>Vehicle Inspection System</span>
      <div className="welcome-status"><i/>Secure synthetic operations console</div>
    </section>
    <section className="login-form-wrap">
      <form className="login-card" onSubmit={e=>{e.preventDefault();void onLogin(email,password);}}>
        <p className="form-kicker">AUTHORIZED PERSONNEL</p>
        <h2>Sign in to your account</h2>
        {!configured&&<div className="data-connection error" role="alert">Local Supabase credentials are missing. Add the local URL and publishable key to apps/web/.env.development.local, then restart Vite.</div>}
        {error&&<div className="data-connection error" role="alert">{error}</div>}
        <label>Email address<input required type="email" autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)}/></label>
        <label>Password<input required type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)}/></label>
        <button className="btn primary full" type="submit" disabled={!configured||loading}>{loading?'Signing in…':'Sign in securely'}</button>
        <button type="button" className="btn secondary full" onClick={onDemo}>Open demo preview</button>
        <p className="demo-note">Demo preview uses fictional data.</p>
      </form>
    </section>
  </main>;
}

function Dashboard({checkposts,onMonitoring,onNavigate}:{checkposts:CheckpostRecord[];onMonitoring:()=>void;onNavigate:(page:'Vehicle Inspection'|'Evidence Capture'|'Cash & Goods Inspection')=>void}) {
  const [inspections,setInspections]=useState<APIInspection[]>([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState<string|null>(null);
  const [summary,setSummary]=useState<InspectionSummary|null>(null);
  const [summaryError,setSummaryError]=useState('');
  const [detail,setDetail]=useState<APIInspection|null>(null);
  const [detailLoading,setDetailLoading]=useState(false);
  const [detailError,setDetailError]=useState<string|null>(null);
  const incidents=demoInspections.reduce((n,i)=>n+i.incidents.length,0);
  useEffect(()=>{
    let cancelled=false;
    let running=false;
    const refresh=async()=>{
      if(running)return;
      running=true;
      const [records,totals]=await Promise.allSettled([listInspections(),getInspectionSummary()]);
      if(!cancelled){
        if(records.status==='fulfilled'){setInspections(records.value);setError(null);}
        else setError(errorMessage(records.reason,'Could not load inspections from FastAPI.'));
        if(totals.status==='fulfilled'){setSummary(totals.value);setSummaryError('');}
        else {setSummary(null);setSummaryError(errorMessage(totals.reason,'Could not load inspection totals.'));}
        setLoading(false);
      }
      running=false;
    };
    void refresh();
    const timer=window.setInterval(()=>void refresh(),15000);
    const onFocus=()=>void refresh();
    window.addEventListener('focus',onFocus);
    window.addEventListener('checksetu-inspection-saved',onFocus);
    return ()=>{cancelled=true;window.clearInterval(timer);window.removeEventListener('focus',onFocus);
      window.removeEventListener('checksetu-inspection-saved',onFocus);};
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
    <DashboardQuickActions onNavigate={onNavigate}/><DashboardReports/><DemoMonitoringSummary onOpen={onMonitoring}/>
    {summaryError&&<p role="alert">{summaryError}</p>}
    <section className="metric-grid">
      <Metric label="Active Check Posts" value={checkposts.filter(c=>c.status==='Active').length} note="Synthetic demo count" tone="blue"/>
      <Metric label="Vehicle Inspections" value={loading?'…':summary?summary.total:'—'} note="Saved inspections · refreshes every 15 seconds" tone="navy"/>
      <Metric label="Under Review" value={loading?'…':summary?summary.under_review+summary.referred:'—'} note="Authenticated API · RLS scoped" tone="gold"/>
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
      <RecentInspectionPanel inspections={inspections} loading={loading} error={error} onView={id=>void openInspection(id)}/>
      <article className="panel status-panel">
        <div className="panel-head"><div><h2>Check post status</h2><span>Current synthetic positions</span></div><Badge tone="gold">Demo data</Badge></div>
        {checkposts.map(c=><div className="check-status" key={c.id}><i className={c.status==='Active'?'active':'monitoring'}/><div><strong>{c.name}</strong><small>{c.officer}</small></div><Badge tone={c.status==='Active'?'green':'gold'}>{c.status}</Badge></div>)}
      </article>
    </section>
    {(detailLoading||detailError||detail)&&<div className="modal-backdrop" onMouseDown={()=>{if(!detailLoading)setDetail(null);}}><section className="modal small-modal" onMouseDown={event=>event.stopPropagation()}><div className="modal-head"><h2>Inspection detail</h2><button className="icon-button" disabled={detailLoading} onClick={()=>setDetail(null)}>×</button></div>{detailLoading?<div className="empty-state">Loading inspection details…</div>:detailError?<div className="data-connection error" role="alert">{detailError}</div>:detail&&<><strong>{detail.reference_number}</strong><dl className="detail-grid"><div><dt>Status</dt><dd>{detail.status}</dd></div><div><dt>Vehicle</dt><dd>{detail.vehicle?.registration_number||'Restricted by RLS'}</dd></div><div><dt>Checkpost</dt><dd>{detail.checkpost?.name||'Restricted by RLS'}</dd></div><div><dt>Started</dt><dd>{detail.inspection_started_at?shortDate(detail.inspection_started_at):'Not recorded'}</dd></div></dl></>}</section></div>}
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

function VehicleInspection({roleCodes,peopleMode=false,onContinue}:{roleCodes:string[];peopleMode?:boolean;onContinue?:()=>void}) {
  const canCreate=roleCodes.includes('field_officer');
  const [step,setStep]=useState(peopleMode?2:1);
  useEffect(()=>{if(peopleMode)setStep(2);},[peopleMode]);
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
  const [savePopup,setSavePopup]=useState<{title:string;message:string}|null>(null);
  useEffect(()=>{
    if(!savePopup)return;
    const close=(event:KeyboardEvent)=>{if(event.key==='Escape')setSavePopup(null);};
    window.addEventListener('keydown',close);
    return ()=>window.removeEventListener('keydown',close);
  },[savePopup]);

  useEffect(()=>{
    if(saveError)setSavePopup({title:'Inspection not saved',message:saveError});
  },[saveError]);

  const steps=['Vehicle','Driver / Passenger','Documents','Findings','Review'];
  const selectedCheckpost=checkposts.find(checkpost=>checkpost.id===form.checkpostId);
  const voicePrevious=useRef<VoiceValues>({});
  const applyVoice=(values:VoiceValues)=>{
    if(created||saving)return;
    const previous={...voicePrevious.current};
    const fields = {
      registration:'registrationNumber', category:'vehicleCategory', make:'make',
      model:'model', year:'modelYear', color:'color',
    } as const;
    setForm(current=>{
      const next={...current};
      for(const [voiceKey,field] of Object.entries(fields) as [keyof typeof fields,typeof fields[keyof typeof fields]][]){
        const value=values[voiceKey];
        if(value&&(!current[field]||current[field]===previous[voiceKey])){
          next[field]=field==='registrationNumber'?value.toUpperCase():value;
        }
      }
      if(values.checkpost){
        const matches=checkposts.filter(p=>p.name.toLowerCase()===values.checkpost!.toLowerCase()||p.code.toLowerCase()===values.checkpost!.toLowerCase());
        if(matches.length===1&&(!current.checkpostId||current.checkpostId===previous.checkpost)){
          next.checkpostId=matches[0].id;
        }
      }
      return next;
    });
    if(values.driver||values.passenger){
      setPersons(current=>{
        const next=current.map(p=>({...p}));
        for(const kind of ['driver','passenger'] as const){
          const value=values[kind];
          if(!value)continue;
          let index=next.findIndex(p=>p.person_type===kind&&(!p.display_name||p.display_name===previous[kind]));
          if(index<0&&kind==='passenger'&&!previous[kind]){next.push(newInspectionPerson(kind));index=next.length-1;}
          if(index>=0)next[index].display_name=value;
        }
        return next;
      });
    }
    if(values.documentType||values.documentNumber||values.documentStatus){
      setDocuments(current=>{
        if(current.length!==1)return current;
        const doc={...current[0]};
        if(values.documentType&&(!doc.document_type||doc.document_type===previous.documentType))doc.document_type=values.documentType;
        if(values.documentNumber&&(!doc.document_reference||doc.document_reference===previous.documentNumber))doc.document_reference=values.documentNumber;
        if(values.documentStatus&&(!previous.documentStatus||doc.check_status===previous.documentStatus))doc.check_status=values.documentStatus as InspectionDocumentStatus;
        return [doc];
      });
    }
    voicePrevious.current={...previous,...values};
    if(values.checkpost){
      const match=checkposts.find(p=>p.name.toLowerCase()===values.checkpost!.toLowerCase()||p.code.toLowerCase()===values.checkpost!.toLowerCase());
      if(match)voicePrevious.current.checkpost=match.id;
    }
  };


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
      window.dispatchEvent(new Event('checksetu-inspection-saved'));
      setCreated(result);
      setSavePopup({title:'Inspection saved',message:'The complete inspection draft was saved. Reference: '+result.reference_number});
      setStep(5);
    }catch(reason){setSaveError(errorMessage(reason,'Unexpected error saving the full inspection draft.'));}
    finally{setSaving(false);}
  };

  const createAnother=()=>{
    voicePrevious.current={};setForm(emptyVehicleDraft);setPersons([newInspectionPerson('driver')]);setDocuments([newInspectionDocument()]);setCashFindings([]);setGoodsFindings([]);setCreated(null);setSaveError(null);setStep(1);
  };
  const loadDemoInspection=(registration:string)=>{
    const samples:Record<string,{driver:string;passenger:string;goods:string;amount:string}>={
      KA14AB1234:{driver:'Arun Demo',passenger:'Meera Demo',goods:'Travel bags',amount:'2500'},
      KA15CD5678:{driver:'Kiran Demo',passenger:'Nisha Demo',goods:'Personal parcels',amount:'1200'},
      KA17EF9012:{driver:'Ravi Demo',passenger:'Anita Demo',goods:'Cartons of stationery',amount:'4800'},
      KA20GH3456:{driver:'Prakash Demo',passenger:'Divya Demo',goods:'Travel luggage',amount:'3500'},
    };
    const sample=samples[registration];
    if(!sample)return;
    setPersons([
      {...newInspectionPerson('driver'),display_name:sample.driver,phone_number:'0000000000',identity_document_reference:'DEMO-DL-'+registration,remarks:'Fictional demo record'},
      {...newInspectionPerson('passenger'),display_name:sample.passenger,phone_number:'0000000000',identity_document_type:'Demo ID',identity_document_reference:'DEMO-ID-'+registration,seat_or_position:'Passenger',remarks:'Fictional demo record'},
    ]);
    setDocuments([
      {...newInspectionDocument(),document_type:'Registration certificate',document_reference:'DEMO-RC-'+registration,issuing_authority:'Demo RTO',issue_date:'2022-01-01',expiry_date:'2037-01-01',remarks:'Sample only'},
      {...newInspectionDocument(),subject_type:'driver',person_index:0,document_type:'Driving licence',document_reference:'DEMO-DL-'+registration,issuing_authority:'Demo RTO',issue_date:'2022-01-01',expiry_date:'2032-01-01',remarks:'Sample only'},
      {...newInspectionDocument(),subject_type:'passenger',person_index:1,document_type:'Demo ID',document_reference:'DEMO-ID-'+registration,issuing_authority:'Demo authority',remarks:'Sample only'},
    ]);
    setCashFindings([{...newCashFinding(),estimated_amount:sample.amount,cash_source_description:'Declared travel expenses (demo)',notes:'Fictional sample; verify actual findings.'}]);
    setGoodsFindings([{...newGoodsFinding(),category:'Personal goods',description:sample.goods,quantity:'2',unit:'items',estimated_value:'800',origin_reference:'Demo origin',destination_reference:'Demo destination',custody_reference:'',seal_reference:''}]);
  };
  const continuePeople=()=>{
    if(!persons.some(p=>p.person_type==='driver'&&p.display_name.trim())||persons.some(p=>!p.display_name.trim())){
      setSavePopup({title:'Name required',message:'Enter a name for the driver and each added passenger, or remove empty passenger entries.'});
      return;
    }
    setStep(3);
    onContinue?.();
    setSavePopup({title:'Person details updated',message:'Your changes are in the current inspection. Save the complete inspection on the Review step to store them.'});
  };
  const updatePerson=(index:number,patch:Partial<InspectionPersonDraft>)=>setPersons(current=>current.map((person,i)=>i===index?{...person,...patch}:person));

  return <>
    <PageHeader title={peopleMode?"Driver & Passenger Details":"Vehicle Inspection"} subtitle={peopleMode?"Add or edit people for the current inspection":"Authenticated FastAPI save · Supabase transaction · RLS enforced"} action={created?<button type="button" className="btn primary" onClick={createAnother}>＋ New inspection</button>:undefined}/>
    {!peopleMode&&!canCreate&&<div className="data-connection error" role="alert">This account cannot create inspections. Sign in with an active Field Officer profile assigned to an active checkpost. Existing RLS rules enforce this restriction.</div>}
    {!peopleMode&&checkpostsError&&<div className="data-connection error" role="alert">Could not load active assigned checkposts: {checkpostsError} <button className="btn ghost" type="button" onClick={()=>setCheckpostRefresh(value=>value+1)}>Retry</button></div>}
    {!peopleMode&&canCreate&&!checkpostsLoading&&!checkpostsError&&checkposts.length===0&&<div className="data-connection info" role="status">No active assigned checkposts are visible to this Field Officer. Ask a local administrator to review the checkpost assignment.</div>}
    {created&&<div className="data-connection success" role="status">Inspection {created.reference_number} and all entered person, document, cash, and goods details were saved together as a {created.status} draft. Add photos or files from Evidence Capture.</div>}
    {saveError&&<div className="data-connection error" role="alert">{saveError}</div>}
    <article className="panel inspection-workbench">
      {!peopleMode&&!created&&<InspectionVoiceAssistant onValues={applyVoice} onNext={()=>setStep(value=>Math.min(5,value+1))}/>}
      {!peopleMode&&<div className="stepper">{steps.map((name,i)=><button type="button" key={name} className={step===i+1?'active':step>i+1?'done':''} onClick={()=>setStep(i+1)}><span>{step>i+1?'✓':i+1}</span><b>{name}</b></button>)}</div>}
      {step===1&&<div className="form-section vehicle-step"><div className="vehicle-preview"><div className="vehicle-silhouette"><span className="vehicle-body"/><span className="vehicle-window"/><span className="vehicle-light left"/><span className="vehicle-light right"/><span className="wheel left"/><span className="wheel right"/></div><Badge tone="blue">New inspection</Badge></div><div className="vehicle-form"><div className="form-section-head"><h2>Vehicle details</h2><span>Required fields are marked *</span></div><small>Choosing a demo plate also fills fictional driver, passenger, documents and findings. Review and edit before saving.</small>{!created&&<PlateScanner onFound={(number,history,demo)=>{if(demo)loadDemoInspection(number);setForm(current=>({
        ...current,registrationNumber:number,
        make:demo?.vehicle_make??history?.vehicle_make??'',
        model:demo?.vehicle_model??history?.vehicle_model??'',
        modelYear:demo?.model_year??'',
        color:demo?.color??'',
        vehicleCategory:demo?.vehicle_category??(['Car','Light goods vehicle','Passenger bus','Two-wheeler'].find(
          category=>category.toLowerCase()===history?.vehicle_category?.toLowerCase())??'')
      }));}}/>}
      <DuplicateInspectionAlert registration={form.registrationNumber}/>
      <div className="form-grid">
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
          <label>Document subject<select value={document.subject_type} onChange={event=>{const subject_type=event.target.value as InspectionDocumentDraft['subject_type'];const person_index=subject_type==='vehicle'?null:persons.findIndex(person=>person.person_type===subject_type);setDocuments(current=>current.map((row,i)=>i===index?{...row,subject_type,person_index:person_index===null||person_index<0?null:person_index}:row));}}><option value="vehicle">Vehicle</option><option value="driver">Driver</option><option value="passenger">Passenger</option></select></label>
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
      {step===2&&!created&&<div className="form-actions"><button type="button" className="btn primary" onClick={continuePeople}>{peopleMode?"Apply person details":"Save person details & continue"}</button></div>}
      {!peopleMode&&<div className="form-actions"><button type="button" className="btn secondary" disabled={step===1||saving||!!created} onClick={()=>setStep(value=>Math.max(1,value-1))}>← Back</button>{step<5?<button type="button" className="btn primary" disabled={saving||!!created} onClick={()=>setStep(value=>Math.min(5,value+1))}>Next →</button>:created?<button type="button" className="btn secondary" onClick={createAnother}>Create another inspection</button>:<button type="button" className="btn primary" disabled={!canCreate||checkpostsLoading||!!checkpostsError||checkposts.length===0||saving} onClick={()=>void saveInspection()}>{saving?'Saving complete draft…':'Save complete inspection draft'}</button>}</div>}
      {step===5&&<InspectionReportPanel
        key={JSON.stringify([form,persons,documents,cashFindings,goodsFindings])}
        inspectionId={created?.inspection_id}
        registration={form.registrationNumber}
        checkpost={selectedCheckpost?.name??''}
        details={{
          make:form.make, model:form.model, year:form.modelYear, color:form.color,
          documents:documents.filter(d=>d.document_type.trim()).map(d=>d.document_type+': '+d.check_status),
        }}
        facts={{
          vehicle_category: ({'Car':'car','Light goods vehicle':'light goods vehicle','Passenger bus':'passenger bus','Two-wheeler':'two-wheeler'} as Record<string,string>)[form.vehicleCategory]??'other',
          driver_count: persons.filter(p=>p.person_type==='driver'&&p.display_name.trim()).length,
          passenger_count: persons.filter(p=>p.person_type==='passenger'&&p.display_name.trim()).length,
          document_statuses: documents.filter(d=>d.document_type.trim()).map(d=>d.check_status),
          cash_items: cashFindings.length,
          goods_items: goodsFindings.filter(g=>g.description.trim()).length,
        }}
      />}
    </article>
    {savePopup&&<div className="modal-backdrop">
      <section className="modal small-modal" role="dialog" aria-modal="true" aria-labelledby="save-popup-title">
        <h2 id="save-popup-title">{savePopup.title}</h2>
        <p>{savePopup.message}</p>
        <div className="form-actions"><button type="button" autoFocus className="btn primary" onClick={()=>setSavePopup(null)}>OK</button></div>
      </section>
    </div>}
  </>;
}

function EvidenceCapture() {
  const [file,setFile]=useState<File|null>(null);
  const [preview,setPreview]=useState('');
  const [location,setLocation]=useState('Location not requested');
  const [coords,setCoords]=useState<EvidenceCoordinates|null>(null);
  const mobileCameraInputRef=useRef<HTMLInputElement|null>(null);
  const [inspections,setInspections]=useState<APIInspection[]>([]);
  const [selectedInspection,setSelectedInspection]=useState('');
  const [loadingInspections,setLoadingInspections]=useState(true);
  const [inspectionError,setInspectionError]=useState<string|null>(null);
  const [uploading,setUploading]=useState(false);
  const [uploadError,setUploadError]=useState<string|null>(null);
  const [savedEvidence,setSavedEvidence]=useState<APIEvidence|null>(null);
  const [reportNotice,setReportNotice]=useState('');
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
    navigator.geolocation.getCurrentPosition(p=>{setCoords({latitude:p.coords.latitude,longitude:p.coords.longitude,accuracy:p.coords.accuracy});setLocation(`Received from browser device · ±${Math.round(p.coords.accuracy)} m`);},e=>{setCoords(null);setLocation(`Unavailable: ${e.message}`);},{enableHighAccuracy:true,timeout:20000,maximumAge:0});
  };
  const selectFile=(selected?:File)=>{
    setReportNotice('');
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
  const addPhotoToReport=async(outcome:'suspicious'|'not_detected')=>{
    if(!file||!file.type.startsWith('image/')||!selectedInspection||uploading)return;
    setUploading(true);setUploadError(null);
    try{
      const evidence=savedEvidence??await uploadEvidence(file,selectedInspection,coords??undefined);
      setSavedEvidence(evidence);
      await savePhotoReview({inspection_id:selectedInspection,evidence_id:evidence.id,outcome,remarks:''});
      setFile(null);setPreview('');setSavedEvidence(null);
      setUploadError(null);
      setReportNotice('Photo added to the inspection report as '+(outcome==='suspicious'?'Suspicious':'Not detected')+'.');
    }catch(reason){setUploadError(errorMessage(reason,'Could not add the photo to the report.'));}
    finally{setUploading(false);}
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
      <label>Inspection *<select value={selectedInspection} disabled={loadingInspections||!!inspectionError} onChange={event=>{setSelectedInspection(event.target.value);setSavedEvidence(null);setReportNotice('');}}><option value="">{loadingInspections?'Loading visible inspections…':'Select an inspection'}</option>{inspections.map(inspection=><option key={inspection.id} value={inspection.id}>{inspection.reference_number} · {inspection.status}</option>)}</select></label>
      {inspections.length===0&&!loadingInspections&&!inspectionError&&<div className="empty-state">No inspections are visible to this account. Evidence cannot be uploaded without an authorized inspection.</div>}
      <div className="evidence-camera-actions"><button type="button" className="btn primary" onClick={()=>{setUploadError(null);if(window.matchMedia('(pointer: coarse)').matches)mobileCameraInputRef.current?.click();else void startCamera();}}>📷 Take photo</button><span>Use the rear camera on mobile, or the camera preview on desktop.</span></div>
      <input ref={mobileCameraInputRef} type="file" accept="image/*" capture="environment" hidden onChange={event=>{const photo=event.target.files?.[0];if(photo){selectFile(photo);requestLocation();}event.target.value='';}}/>
      <label className="upload-zone"><input type="file" accept="application/pdf,image/jpeg,image/png" onChange={e=>selectFile(e.target.files?.[0])}/>{preview?<img src={preview} alt="Selected evidence preview"/>:<><span>＋</span><strong>Select a PDF, JPEG, or PNG</strong><small>Private upload · maximum 50 MiB</small></>}</label>
      <section className="form-section">
        <h2>Photo result</h2>
        <p>Select an inspection and take or choose a photo. Choose a result to add the photo to the report.</p>
        <div className="form-actions">
          <button type="button" className="btn" style={{background:'#b3261e',color:'white'}}
            disabled={!selectedInspection||!file?.type.startsWith('image/')||uploading} onClick={()=>void addPhotoToReport('suspicious')}>Suspicious</button>
          <button type="button" className="btn" style={{background:'#237a45',color:'white'}}
            disabled={!selectedInspection||!file?.type.startsWith('image/')||uploading} onClick={()=>void addPhotoToReport('not_detected')}>Not suspicious / Not detected</button>
        </div>
      </section>
      {reportNotice&&<p role="status">{reportNotice}</p>}
      {file&&<p className="file-name">Selected: {file.name} · {(file.size/1024/1024).toFixed(2)} MiB</p>}
      <div className="location-panel"><div><small>Location status</small><strong>{location}</strong></div><button className="btn secondary" onClick={requestLocation}>⌖ Request location</button></div>
      {coords&&<EvidenceLocationMap coords={coords}/>}<div className="form-actions right"><button type="button" className="btn secondary" disabled={uploading} onClick={()=>selectFile(undefined)}>Clear file</button><button type="button" className="btn primary" disabled={!file||!selectedInspection||loadingInspections||!!inspectionError||uploading} onClick={()=>void saveEvidence()}>{uploading?'Uploading privately…':'Upload evidence'}</button></div>
    </article><aside className="panel capture-guidance"><h2>Capture guidance</h2><div><span>1</span><p><strong>Choose an authorized inspection</strong><small>The API applies the caller’s Supabase RLS permissions.</small></p></div><div><span>2</span><p><strong>Take a photo or choose a file</strong><small>JPEG/PNG images and PDF files upload to private storage.</small></p></div><div><span>3</span><p><strong>Upload and verify metadata</strong><small>Hash and capture time are stored with evidence metadata.</small></p></div></aside></section>
    {cameraOpen&&<div className="readiness-camera-backdrop" role="dialog" aria-modal="true" aria-label="Take evidence photo"><section className="readiness-camera-card"><div className="panel-head"><div><h2>Take evidence photo</h2><span>Keep the evidence in frame, then capture.</span></div><button type="button" className="btn secondary" onClick={closeCamera}>Close</button></div><video ref={videoRef} autoPlay playsInline muted/><div className="readiness-camera-actions"><button type="button" className="btn secondary" onClick={closeCamera}>Cancel</button><button type="button" className="btn primary" onClick={capturePhoto}>Capture photo</button></div></section></div>}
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

interface SignedInIdentity {
  email:string;
  displayName:string;
  role:string;
  roleCodes:string[];
}

function App() {
  const [demoOpen,setDemoOpen]=useState(false);
  const [identity,setIdentity]=useState<SignedInIdentity|null>(null);
  const [loginError,setLoginError]=useState<string|null>(null);
  const [loginLoading,setLoginLoading]=useState(false);
  const [connectionError,setConnectionError]=useState<string|null>(null);
  const [signingOut,setSigningOut]=useState(false);
  const [active,setActive]=useState<Screen>('Dashboard');
  const contentRef=useRef<HTMLElement>(null);
  const pageIndex=screens.indexOf(active);
  const goToPage=(index:number)=>{
    const page=screens[index];
    if(!page||page==='Login / Sign In')return;
    setActive(page);setMenuOpen(false);setProfileOpen(false);setNotificationsOpen(false);
    contentRef.current?.scrollIntoView({block:'start',behavior:'smooth'});
  };
  const [menuOpen,setMenuOpen]=useState(false);
  const [profileOpen,setProfileOpen]=useState(false);
  const [notificationsOpen,setNotificationsOpen]=useState(false);
  const [operationalData]=useState<OperationalData>(()=>demoOperationalData());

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

  if(demoOpen)return <DemoSimulator onClose={()=>setDemoOpen(false)}/>;
  if(!identity)return <Login onDemo={()=>setDemoOpen(true)} onLogin={handleLogin} error={loginError} loading={loginLoading} configured={isSupabaseConfigured}/>;
  const render=()=>{
    switch(active){
      case 'Dashboard':return <Dashboard checkposts={operationalData.checkposts} onMonitoring={()=>setActive('Live Monitoring')} onNavigate={setActive}/>;
      case 'GIS Map Dashboard':return <GisDashboard/>;
      case 'Check Post Management':return <CheckPostManagement canManage={identity.roleCodes.includes('admin')}/>;
      case 'Vehicle Inspection':return <VehicleInspection roleCodes={identity.roleCodes}/>;
      case 'Driver & Passenger Details':return <PeopleDirectory/>;
      case 'Cash & Goods Inspection':return <CashGoodsModule onNewInspection={()=>setActive('Vehicle Inspection')}/>;
      case 'Evidence Capture':return <EvidenceCapture/>;
      case 'Photo Review':return <PhotoReviewScreen onNewInspection={()=>setActive('Vehicle Inspection')}/>;
      case 'Violation Management':return <ViolationManagement/>;
      case 'Incident Management':return <IncidentManagement/>;
      case 'Live Monitoring':return <LiveMonitoring/>;
      case 'Alerts & Notifications':return <AlertsNotifications roleCodes={identity.roleCodes}/>;
      case 'Reports & Analytics':return <ReportsAnalytics/>;
      case 'Administration':return <Administration/>;
      default:return <Dashboard checkposts={operationalData.checkposts} onMonitoring={()=>setActive('Live Monitoring')} onNavigate={setActive}/>;
    }
  };
  return <div className="app-frame"><EmergencyNotice onOpen={()=>setActive('Alerts & Notifications')}/>
    <header className="reference-banner">
      <div className="reference-banner-main">
        <img className="reference-shield reference-logo" src="/checksetu-logo.png" alt="Karnataka Police emblem"/>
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
        <main className="content" ref={contentRef}>
          {connectionError&&<div className="data-connection error" role="alert">{connectionError}</div>}
          {render()}
          <nav aria-label="Page navigation" className="panel form-actions" style={{marginTop:24,justifyContent:'space-between',padding:16}}>
            <button type="button" className="btn secondary" disabled={pageIndex<=1} onClick={()=>goToPage(pageIndex-1)}>
              ← Back{pageIndex>1?' · '+screens[pageIndex-1]:''}
            </button>
            <button type="button" className="btn primary" disabled={pageIndex>=screens.length-1} onClick={()=>goToPage(pageIndex+1)}>
              Continue{pageIndex<screens.length-1?' · '+screens[pageIndex+1]:''} →
            </button>
          </nav>
        </main>
      </div>
    </div>
  </div>;
}

export default App;



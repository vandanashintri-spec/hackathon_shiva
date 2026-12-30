import { useEffect, useState, type FormEvent } from 'react';
import { listInspections, uploadEvidence, reviewDocument, saveGeneratedReport, type APIInspection } from './data/apiClient';
import { requestAPI } from './data/apiClient';

type Category='Cash'|'Gold and valuables'|'Gifts and packages'|'Liquor'|'Electronic goods'|'Other goods';
const categories:Category[]=['Cash','Gold and valuables','Gifts and packages','Liquor','Electronic goods','Other goods'];
type Context={id:string;reference_number:string;checkpost_id:string;vehicle:{registration_number:string}|null;checkpost:{code:string;name:string}|null;officer:{display_name:string}|null;persons:{person_type:string;display_name:string}[]};
type Finding={id:string;kind:string;category?:string;description?:string;cash_source_description?:string;notes?:string;estimated_amount?:number;quantity?:number;unit?:string;currency_code?:string;finding_status:string;recorded_at:string;inspection_id:string;inspection?:Context|null};
const statusLabel:Record<string,string>={reported:'Submitted',under_review:'Pending Verification',cleared:'Verified',referred:'Forwarded for Further Action'};
const label=(s:string)=>statusLabel[s]??s;
const errorText=(e:unknown)=>e instanceof Error?e.message:'Request failed.';
function EvidencePreview({file,onRemove}:{file:File;onRemove:()=>void}){
  const [url,setUrl]=useState('');
  useEffect(()=>{const objectUrl=URL.createObjectURL(file);setUrl(objectUrl);return ()=>URL.revokeObjectURL(objectUrl);},[file]);
  return <div className="form-actions">{file.type.startsWith('image/')&&url&&<img src={url} alt="Evidence preview" style={{width:120,height:85,objectFit:'contain'}}/>}
    <span>{file.name}</span><button type="button" className="btn ghost" onClick={onRemove}>Remove</button></div>;
}
export function CashGoodsModule({onNewInspection}:{onNewInspection:()=>void}){
  const [records,setRecords]=useState<Finding[]>([]);
  const [inspections,setInspections]=useState<APIInspection[]>([]);
  const [context,setContext]=useState<Context|null>(null);
  const [inspectionId,setInspectionId]=useState('');
  const [category,setCategory]=useState<Category>('Cash');
  const [amount,setAmount]=useState('');
  const [quantity,setQuantity]=useState('');
  const [unit,setUnit]=useState('');
  const [description,setDescription]=useState('');
  const [observations,setObservations]=useState('');
  const [files,setFiles]=useState<File[]>([]);
  const [gps,setGps]=useState<{latitude:number;longitude:number}|undefined>();
  const [loading,setLoading]=useState(true);
  const [inspectionLoading,setInspectionLoading]=useState(true);
  const [inspectionError,setInspectionError]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [reload,setReload]=useState(0);
  const [filter,setFilter]=useState({date:'',post:'',vehicle:'',category:'',status:'',inspection:''});
  const [report,setReport]=useState('');
  const [reportOpen,setReportOpen]=useState(false);
  const [reportInspection,setReportInspection]=useState('');
  const [reportRegistration,setReportRegistration]=useState('');
  const [reportId,setReportId]=useState<string|undefined>();
  const [suggestions,setSuggestions]=useState<string[]>([]);
  const [aiConsent,setAiConsent]=useState(false);
  const [reportConsent,setReportConsent]=useState(false);
  const [pending,setPending]=useState<{inspection:string;files:File[]}|null>(null);
  useEffect(()=>{
    let active=true;setLoading(true);setError('');
    setInspectionLoading(true);setInspectionError('');
    void listInspections().then(ins=>{if(active)setInspections(ins);})
      .catch(e=>{if(active)setInspectionError(errorText(e));})
      .finally(()=>{if(active)setInspectionLoading(false);});
    void requestAPI<Finding[]>('/cash-goods').then(rows=>{if(active)setRecords(rows);})
      .catch(e=>{if(active)setError('Cash and goods records: '+errorText(e));})
      .finally(()=>{if(active)setLoading(false);});
    return ()=>{active=false;};
  },[reload]);
  useEffect(()=>{
    let active=true;setContext(null);
    if(inspectionId)void requestAPI<Context>('/cash-goods/inspection/'+inspectionId)
      .then(c=>{if(active)setContext(c);}).catch(e=>{if(active)setError(errorText(e));});
    return ()=>{active=false;};
  },[inspectionId]);
  const filtered=records.filter(r=>{
    const c=r.inspection;
    return (!filter.date||r.recorded_at.slice(0,10)===filter.date)
      &&(!filter.post||c?.checkpost_id===filter.post)
      &&(!filter.vehicle||(c?.vehicle?.registration_number??'').toLowerCase().includes(filter.vehicle.toLowerCase()))
      &&(!filter.inspection||(c?.reference_number??'').toLowerCase().includes(filter.inspection.toLowerCase())||r.inspection_id===filter.inspection)
      &&(!filter.category||(r.category??r.kind)===filter.category)
      &&(!filter.status||r.finding_status===filter.status);
  });
  const makeReport=(c:Context|null,cat:string,desc:string,obs:string,measure:string,refs:string[]=[])=>
    ['PRELIMINARY CASH & GOODS REPORT','Inspection: '+(c?.reference_number??'Not selected'),
      'Vehicle: '+(c?.vehicle?.registration_number??'Unknown'),
      'Checkpost: '+(c?.checkpost?.name??'Unknown'),
      'Driver: '+(c?.persons?.filter(p=>p.person_type==='driver').map(p=>p.display_name).join(', ')||'Not recorded'),
      'Inspection officer: '+(c?.officer?.display_name??'Unknown'),
      'Prepared: '+new Date().toLocaleString(), 'Category: '+cat,'Amount / quantity: '+(measure||'Not recorded'),
      'Description: '+desc,'Officer observations: '+(obs||'Not recorded'),
      'Evidence references: '+(refs.join(', ')||'Not yet attached'),
      'Preliminary record. Officer must verify all observations before forwarding.'].join('\n');
  const upload=async(id:string,items:File[])=>{
    const failed:File[]=[];const refs:string[]=[];
    for(const f of items){try{const result=await uploadEvidence(f,id,gps);refs.push(result.evidence_reference);}catch{failed.push(f);}}
    setPending(failed.length?{inspection:id,files:failed}:null);
    return refs;
  };
  const submit=async(e:FormEvent)=>{
    e.preventDefault();setError('');setNotice('');
    if(!inspectionId||!context){setError('Select a loaded inspection.');return;}
    if(!description.trim()){setError('Enter a description.');return;}
    if(category==='Cash' ? !amount||Number(amount)<0 : !quantity||Number(quantity)<0||!unit.trim()){
      setError('Enter a valid amount or goods quantity and unit.');return;
    }
    setBusy(true);
    try{
      await requestAPI('/cash-goods',{method:'POST',body:JSON.stringify({inspection_id:inspectionId,category,
        amount:category==='Cash'?amount:null,quantity:category==='Cash'?null:quantity,unit:category==='Cash'?null:unit,
        description,observations,currency:'INR'})});
      const refs=await upload(inspectionId,files);
      setReport(makeReport(context,category,description,observations,category==='Cash'?'INR '+amount:quantity+' '+unit,refs));
      setReportInspection(inspectionId);setReportRegistration(context.vehicle?.registration_number??'');setReportId(undefined);setReportOpen(true);
      setNotice('Finding saved. '+(files.length>refs.length?'Some evidence uploads failed; retry below.':'Review the preliminary report.'));
      setAmount('');setQuantity('');setUnit('');setDescription('');setObservations('');setFiles([]);setSuggestions([]);setGps(undefined);
      setReload(n=>n+1);
    }catch(err){setError(errorText(err));}finally{setBusy(false);}
  };
  const requestGps=()=>{
    if(!navigator.geolocation){setError('Location is unavailable on this device.');return;}
    navigator.geolocation.getCurrentPosition(p=>{setGps({latitude:p.coords.latitude,longitude:p.coords.longitude});setNotice('GPS captured.');},
      ()=>setError('Location permission was denied or unavailable.'),{enableHighAccuracy:true,timeout:15000});
  };
  const readDocument=async(file:File)=>{
    setBusy(true);setError('');
    try{const result=await reviewDocument(file);setSuggestions([result.result.summary,...result.result.suggestions.map(s=>s.field+': '+s.observation),...result.result.questions_for_reviewer]);}
    catch(e){setError(errorText(e));}finally{setBusy(false);}
  };
  const posts=[...new Map(records.flatMap(r=>r.inspection?.checkpost?[[r.inspection.checkpost_id,r.inspection.checkpost] as const]:[])).entries()];
  const setF=(key:keyof typeof filter,value:string)=>setFilter(f=>({...f,[key]:value}));
  return <main className="cash-goods-module">
    <div className="page-header"><div><p>CheckPost Operations</p><h1>Cash &amp; Goods Management</h1><span>Inspection-linked records and preliminary reports</span></div>
      <button className="btn secondary" onClick={()=>setReload(n=>n+1)}>Refresh</button></div>
    {error&&<p className="data-connection error" role="alert">{error}</p>}
    {notice&&<p className="data-connection success" role="status">{notice}</p>}
    <div className="review-grid">
      <article><p>Cash recorded (INR)</p><strong>{filtered.filter(r=>r.kind==='Cash'&&r.currency_code==='INR').reduce((a,r)=>a+Number(r.estimated_amount??0),0).toLocaleString('en-IN')}</strong></article>
      <article><p>Goods entries</p><strong>{filtered.filter(r=>r.kind==='Goods').length}</strong></article>
      <article><p>Pending verification</p><strong>{filtered.filter(r=>r.finding_status==='reported'||r.finding_status==='under_review').length}</strong></article>
      <article><p>Verified / forwarded</p><strong>{filtered.filter(r=>r.finding_status==='cleared').length} / {filtered.filter(r=>r.finding_status==='referred').length}</strong></article>
    </div>
    <section className="panel form-section"><h2>Register cash or goods</h2>
      <form onSubmit={submit}><div className="form-grid">
        <label>Inspection *<select required value={inspectionId} onChange={e=>setInspectionId(e.target.value)}><option value="">{inspections.length?"Select inspection":"No inspections available"}</option>
          {inspections.map((i:APIInspection)=><option key={i.id} value={i.id}>{i.reference_number} · {i.vehicle?.registration_number??''}</option>)}</select></label>
        <label>Category<select value={category} onChange={e=>setCategory(e.target.value as Category)}>{categories.map(c=><option key={c}>{c}</option>)}</select></label>
        {category==='Cash'?<label>Amount (INR) *<input type="number" min="0" step="0.01" required value={amount} onChange={e=>setAmount(e.target.value)}/></label>:<>
          <label>Quantity *<input type="number" min="0" step="0.001" required value={quantity} onChange={e=>setQuantity(e.target.value)}/></label>
          <label>Unit *<input required value={unit} onChange={e=>setUnit(e.target.value)} placeholder="Items, kg, litres"/></label></>}
        <label className="span-two">Description *<textarea required maxLength={3000} value={description} onChange={e=>setDescription(e.target.value)}/></label>
        <label className="span-two">Officer observations<textarea maxLength={900} value={observations} onChange={e=>setObservations(e.target.value)}/></label>
        <label>Evidence photos / documents<input type="file" multiple accept="image/*,application/pdf" onChange={e=>setFiles(Array.from(e.target.files??[]))}/></label>
        <label>Capture photo<input type="file" accept="image/*" capture="environment" onChange={e=>{const f=e.target.files?.[0];if(f)setFiles(old=>[...old,f]);e.target.value='';}}/></label>
      </div>
      {inspectionLoading&&<p role="status">Loading saved inspections…</p>}
      {inspectionError&&<p role="alert">Could not load inspections. {inspectionError} <button type="button" className="btn secondary" onClick={()=>setReload(n=>n+1)}>Retry</button></p>}
      {!inspectionLoading&&!inspectionError&&inspections.length===0&&<div className="data-connection info" role="status">
        No saved vehicle inspections are available to select. Save a vehicle inspection first, then return here.
        <button type="button" className="btn primary" onClick={onNewInspection}>Create vehicle inspection</button>
      </div>}
      {context&&<p>Vehicle {context.vehicle?.registration_number} · Checkpost {context.checkpost?.name} · Driver {context.persons?.filter(p=>p.person_type==='driver').map(p=>p.display_name).join(', ')||'Not recorded'} · Officer {context.officer?.display_name}</p>}
      <div className="form-actions"><button type="button" className="btn secondary" onClick={requestGps}>Request GPS</button>{gps&&<small>{gps.latitude}, {gps.longitude}</small>}</div>
      {files.map((f,i)=><EvidencePreview key={i} file={f} onRemove={()=>setFiles(old=>old.filter((_,j)=>i!==j))}/>)}
      <label><input type="checkbox" checked={aiConsent} onChange={e=>setAiConsent(e.target.checked)}/> Allow sending a selected document to the configured AI provider for review</label>
      <label>Review a document with AI<input type="file" accept="image/*,application/pdf" disabled={busy||!aiConsent} onChange={e=>{const f=e.target.files?.[0];if(f)void readDocument(f);e.target.value='';}}/></label>
      {suggestions.length>0&&<div><strong>AI suggestions · verify before entering</strong>{suggestions.map((s,i)=><p key={i}>{s}</p>)}</div>}
      <p>Review before submitting {(!gps||files.length===0||!observations.trim())?'· Check GPS, evidence and officer observations if applicable.':''}</p>
      <div className="form-actions"><button type="submit" className="btn primary" disabled={busy||!!pending}>{busy?'Saving…':'Submit finding'}</button></div>
      </form>
      {pending&&<button className="btn secondary" disabled={busy} onClick={()=>{setBusy(true);void upload(pending.inspection,pending.files).then(()=>setNotice('Evidence retry completed.')).finally(()=>setBusy(false));}}>Retry failed evidence</button>}
    </section>
    <section className="panel form-section"><h2>Records</h2><div className="form-grid">
      <label>Date<input type="date" value={filter.date} onChange={e=>setF('date',e.target.value)}/></label>
      <label>Checkpost<select value={filter.post} onChange={e=>setF('post',e.target.value)}><option value="">All</option>{posts.map(([id,p])=><option key={id} value={id}>{p.name}</option>)}</select></label>
      <label>Vehicle number<input value={filter.vehicle} onChange={e=>setF('vehicle',e.target.value)}/></label>
      <label>Inspection reference or ID<input value={filter.inspection} onChange={e=>setF('inspection',e.target.value)}/></label>
      <label>Category<select value={filter.category} onChange={e=>setF('category',e.target.value)}><option value="">All</option>{categories.map(c=><option key={c}>{c}</option>)}</select></label>
      <label>Status<select value={filter.status} onChange={e=>setF('status',e.target.value)}><option value="">All</option>{Object.keys(statusLabel).map(s=><option key={s} value={s}>{label(s)}</option>)}</select></label>
    </div>
    {loading?<p>Loading records…</p>:filtered.length===0?<p>No matching records.</p>:filtered.map(r=><article className="panel person-entry" key={r.kind+r.id}>
      <strong>{r.category??r.kind} · {r.inspection?.vehicle?.registration_number??'Vehicle unavailable'}</strong>
      <p>{r.inspection?.reference_number} · {r.inspection?.checkpost?.name} · {label(r.finding_status)} · {new Date(r.recorded_at).toLocaleString()}</p>
      <p>{r.description??r.cash_source_description} {r.estimated_amount!=null?r.currency_code+' '+r.estimated_amount:r.quantity!=null?r.quantity+' '+(r.unit??''):''}</p>
      <button className="btn secondary" onClick={()=>{setReport(makeReport(r.inspection??null,r.category??r.kind,r.description??r.cash_source_description??'',r.notes??'',r.estimated_amount!=null?(r.currency_code??'INR')+' '+r.estimated_amount:(r.quantity??'')+' '+(r.unit??'')));setReportInspection(r.inspection_id);setReportRegistration(r.inspection?.vehicle?.registration_number??'');setReportId(undefined);setReportOpen(true);}}>Preview report</button>
    </article>)}</section>
    {report&&!reportOpen&&<button className="btn secondary" onClick={()=>setReportOpen(true)}>Review latest preliminary report</button>}
    {reportOpen&&<div className="modal-backdrop"><section className="modal cash-report-print"><h2>Preliminary report</h2>
      <textarea rows={18} value={report} onChange={e=>setReport(e.target.value)}/>
      <pre className="cash-print-text">{report}</pre>
      <style>{`
        .cash-print-text { display:none; }
        @media print {
          body * { visibility:hidden !important; }
          .cash-report-print, .cash-report-print * { visibility:visible !important; }
          .cash-report-print { position:absolute !important; inset:0 !important; width:100% !important; max-width:none !important; background:white !important; color:black !important; }
          .cash-report-print textarea, .cash-report-print .form-actions { display:none !important; }
          .cash-report-print .cash-print-text { display:block !important; white-space:pre-wrap; }
        }
      `}</style>
      <div className="form-actions"><button className="btn secondary" onClick={()=>setReportOpen(false)}>Close</button>
        <button className="btn secondary" disabled={busy||!reportConsent||!report.trim()} onClick={()=>{
          setBusy(true);setError('');
          void requestAPI<{text:string}>('/cash-goods/report-draft',{method:'POST',body:JSON.stringify({text:report})})
            .then(result=>setReport(current=>current+'\n\nAI summary for review\n'+result.text))
            .catch(e=>setError(errorText(e))).finally(()=>setBusy(false));
        }}>Add AI summary</button>
        <button className="btn secondary" disabled={!report.trim()} onClick={()=>void saveGeneratedReport({report_id:reportId,inspection_id:reportInspection,registration:reportRegistration,text:report,source:'Cash and goods preliminary report'}).then(result=>{setReportId(result.id);setNotice('Report saved to the report list.');}).catch(e=>setError(errorText(e)))}>Save report</button>
        <button className="btn primary" onClick={()=>window.print()}>Print / Save PDF</button></div>
      <label><input type="checkbox" checked={reportConsent} onChange={e=>setReportConsent(e.target.checked)}/> Allow sending this report text to the configured AI provider</label>
      {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
    </section></div>}
  </main>;
}

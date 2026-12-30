import { useInspectionPhotos, ReportPhotoGallery } from './InspectionPhotoGallery';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { generateInspectionReport, saveGeneratedReport, type InspectionReportFacts } from './data/apiClient';

export function InspectionReportPanel({ registration, checkpost, facts, details, inspectionId }: {
  registration: string; checkpost: string; facts: InspectionReportFacts; inspectionId?:string;
  details: { make: string; model: string; year: string; color: string; documents: string[] };
}) {
  const {photos,error:photoError}=useInspectionPhotos(inspectionId);
  const [open,setOpen]=useState(false);
  const [consent,setConsent]=useState(false);
  const [loading,setLoading]=useState(false);
  const [report,setReport]=useState('');
  const [source,setSource]=useState('Local report draft');
  const [error,setError]=useState('');
  const reportId=useRef<string|undefined>(undefined);
  const [saveNotice,setSaveNotice]=useState('');
  const persist=async(text:string,reportSource:string)=>{
    if(!text.trim())return;
    if(!inspectionId){setSaveNotice('Save the inspection first to add this report to the Dashboard.');return;}
    try{
      const result=await saveGeneratedReport({report_id:reportId.current,inspection_id:inspectionId,
        registration,text,source:reportSource});
      reportId.current=result.id;setSaveNotice('Saved to Dashboard.');
    }catch(reason){setSaveNotice('Dashboard save failed: '+(reason instanceof Error?reason.message:'Please retry.'));}
  };
  useEffect(()=>{
    if(inspectionId&&report)void persist(report,source);
  // Link an already generated report when the inspection is saved.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[inspectionId]);

  const header=()=>[
    'VEHICLE INSPECTION REPORT — DRAFT',
    `Generated: ${new Date().toLocaleString()}`,
    `Registration: ${registration||'Not entered'}`,
    `Checkpost: ${checkpost||'Not selected'}`,
    '',
  ].join('\n');
  const local=()=>{
    setError('');
    setSource('Local report draft');
    const text=header()+[
      `Vehicle category: ${facts.vehicle_category}`,
      `Make: ${details.make||'Not recorded'}`,
      `Model: ${details.model||'Not recorded'}`,
      `Model year: ${details.year||'Not recorded'}`,
      `Color: ${details.color||'Not recorded'}`,
      '',
      `Drivers recorded: ${facts.driver_count}`,
      `Passengers recorded: ${facts.passenger_count}`,
      'Document checks:',
      ...(details.documents.length?details.documents.map(d=>'• '+d):['None recorded']),
      '',
      `Cash findings recorded: ${facts.cash_items}`,
      `Goods findings recorded: ${facts.goods_items}`,
      '',
      'Officer review required. This draft does not establish an inspection outcome.',
    ].join('\n');
    setReport(text);setOpen(true);void persist(text,'Local report draft');
  };
  const generate=async()=>{
    setLoading(true);setError('');
    try{
      const result=await generateInspectionReport(facts);
      const text=header()+result.text;
      setReport(text);setSource('AI-assisted report draft');await persist(text,'AI-assisted report draft');
    }catch(reason){
      setError((reason instanceof Error?reason.message:'AI generation failed.')+
        ' Your local draft remains available for editing and printing.');
    }finally{setLoading(false);}
  };
  const download=()=>{
    const url=URL.createObjectURL(new Blob([report],{type:'text/plain;charset=utf-8'}));
    const link=document.createElement('a');link.href=url;link.download='inspection-report-draft.txt';link.click();
    URL.revokeObjectURL(url);
  };
  return <section className="form-section">
    <button type="button" className="btn primary" onClick={()=>{if(open)setOpen(false);else if(report)setOpen(true);else local();}}>
      {open?'Hide report preview':'Generate Report'}
    </button>
    {open&&<div className="panel" style={{marginTop:12,padding:16}}>
      <h3>Inspection Report Assistant</h3>
      <p>{source} · Review and edit before printing. The inspection is not submitted by this action.</p>
      <label>Editable report draft<textarea rows={15} value={report} onChange={e=>setReport(e.target.value)}/></label>
      {photoError&&<p role="alert">{photoError}</p>}
      <ReportPhotoGallery photos={photos}/>
      <div className="form-actions">
        <button type="button" className="btn secondary" disabled={!report.trim()} onClick={()=>void persist(report,source)}>Save report changes</button>
        <button type="button" className="btn primary" disabled={!report.trim()} onClick={()=>window.print()}>Print Report</button>
        <button type="button" className="btn secondary" disabled={!report.trim()} onClick={download}>Download Report</button>
      </div>
      <details><summary>Optional AI rewriting</summary>
        <p>Requires a configured Gemini service. Only vehicle category, counts and document statuses are sent.</p>
        <label><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/>
          {' '}I agree to send these summary fields to Google Gemini.</label>
        <button type="button" className="btn secondary" disabled={!consent||loading} onClick={()=>void generate()}>
          {loading?'Generating…':'Generate with AI'}
        </button>
      </details>
      {saveNotice&&<p role="status">{saveNotice}</p>}
      {error&&<div role="alert" className="data-connection error">{error}</div>}
    </div>}
    {open&&createPortal(<>
      <style>{`
        .inspection-report-print { display: none; }
        @media print {
          body > *:not(.inspection-report-print) { display: none !important; }
          body > .inspection-report-print { display: block !important; color: #000; background: #fff; padding: 12mm; }
          .inspection-report-print img {max-width:100%;max-height:170mm;object-fit:contain;}
          .inspection-report-print pre { white-space: pre-wrap; overflow-wrap: anywhere; font: 12pt/1.5 Georgia, serif; }
        }
      `}</style>
      <div className="inspection-report-print"><pre>{report}</pre><ReportPhotoGallery photos={photos}/></div>
    </>,document.body)}
  </section>;
}

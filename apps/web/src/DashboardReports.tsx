import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { listGeneratedReports, type GeneratedReport } from './data/apiClient';
import { useInspectionPhotos, ReportPhotoGallery } from './InspectionPhotoGallery';

function ReportViewer({report,onClose}:{report:GeneratedReport;onClose:()=>void}) {
  const {photos,error}=useInspectionPhotos(report.inspection_id??undefined);
  return <section className="panel" style={{padding:16,marginTop:12}}>
    <h3>Report preview · {report.registration||'Vehicle inspection'}</h3>
    <pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{report.text}</pre>
    {error&&<p role="alert">{error}</p>}
    <ReportPhotoGallery photos={photos}/>
    <div className="form-actions">
      <button className="btn primary" onClick={()=>window.print()}>Print report</button>
      <button className="btn secondary" onClick={onClose}>Close preview</button>
    </div>
    {createPortal(<>
      <style>{`
        .inspection-report-print {display:none;}
        @media print {
          body > *:not(.inspection-report-print) {display:none!important;}
          body > .inspection-report-print {display:block!important;color:#000;background:white;padding:12mm;}
          .inspection-report-print pre {white-space:pre-wrap;overflow-wrap:anywhere;font:12pt/1.5 Georgia,serif;}
          .inspection-report-print img {max-width:100%;max-height:170mm;object-fit:contain;}
          .inspection-report-print figure {break-inside:avoid;}
        }
      `}</style>
      <div className="inspection-report-print"><pre>{report.text}</pre><ReportPhotoGallery photos={photos}/></div>
    </>,document.body)}
  </section>;
}

export function DashboardReports() {
  const [reports,setReports]=useState<GeneratedReport[]>([]);
  const [selected,setSelected]=useState<GeneratedReport|null>(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [reload,setReload]=useState(0);
  useEffect(()=>{
    let cancelled=false;setLoading(true);setError('');
    listGeneratedReports().then(rows=>{if(!cancelled)setReports(rows);})
      .catch(e=>{if(!cancelled)setError(e instanceof Error?e.message:'Could not load reports.');})
      .finally(()=>{if(!cancelled)setLoading(false);});
    return ()=>{cancelled=true;};
  },[reload]);
  return <section className="panel form-panel">
    <div className="form-section-head"><h2>Generated inspection reports</h2>
      <button className="btn secondary" onClick={()=>setReload(n=>n+1)}>Refresh</button></div>
    {loading&&<p>Loading reports…</p>}
    {error&&<p role="alert">{error}</p>}
    {!loading&&!error&&!reports.length&&<p>Generate a report from Vehicle Inspection → Review to see it here.</p>}
    {reports.map(report=><article className="panel" key={report.id} style={{padding:12,marginTop:8}}>
      <strong>{report.registration||'Vehicle inspection report'}</strong>
      <p>{report.source} · {new Date(report.updated_at).toLocaleString()}</p>
      <button className="btn secondary" onClick={()=>setSelected(report)}>View report</button>
    </article>)}
    {selected&&<ReportViewer key={selected.id} report={selected} onClose={()=>setSelected(null)}/>}
  </section>;
}

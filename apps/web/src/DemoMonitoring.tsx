export const demoPosts=[
  {id:'demo1',code:'CP-DEMO-101',name:'Shivamogga Main',status:'Active',count:24},
  {id:'demo2',code:'CP-DEMO-102',name:'Sagara',status:'Active',count:18},
  {id:'demo3',code:'CP-DEMO-103',name:'Bhadravathi',status:'Monitoring',count:15},
  {id:'demo4',code:'CP-DEMO-104',name:'Thirthahalli',status:'Active',count:12},
  {id:'demo5',code:'CP-DEMO-105',name:'Shikaripura',status:'Offline',count:0},
  {id:'demo6',code:'CP-DEMO-106',name:'Soraba',status:'Active',count:9},
  {id:'demo7',code:'CP-DEMO-107',name:'Hosanagara',status:'Offline',count:0},
  {id:'demo8',code:'CP-DEMO-108',name:'Shivamogga East',status:'Monitoring',count:7},
];
export function DemoMonitoringSummary({onOpen}:{onOpen:()=>void}){
  return <section className="panel form-section">
    <div className="form-section-head"><div><h2>Checkpost status · Demo preview</h2><p>Fictional sample data</p></div>
      <button className="btn secondary" onClick={onOpen}>Open Live Monitoring</button></div>
    <div className="review-grid">{(['Active','Monitoring','Offline'] as const).map(status=><article key={status}>
      <p>{status}</p><strong>{demoPosts.filter(p=>p.status===status).length}</strong></article>)}</div>
  </section>;
}

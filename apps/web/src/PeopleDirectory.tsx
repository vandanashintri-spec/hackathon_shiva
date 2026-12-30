import { useState, type FormEvent } from 'react';

type Person = { id:string; role:'driver'|'passenger'; name:string; checkpost:string; documentType:string; documentReference:string; inspectionReference:string };
const storageKey='checksetu-person-names-v1';
export function readPeople():Person[]{
  const raw=localStorage.getItem(storageKey);
  if(!raw)return [];
  const rows:unknown=JSON.parse(raw);
  if(!Array.isArray(rows))throw new Error('Saved names could not be read.');
  return rows.filter(p=>p&&typeof p.id==='string'&&typeof p.name==='string'&&(p.role==='driver'||p.role==='passenger'))
    .map(p=>({...p,checkpost:p.checkpost??'',documentType:p.documentType??'',documentReference:p.documentReference??'',inspectionReference:p.inspectionReference??''}));
}
const emptyDetails={checkpost:'',documentType:'',documentReference:'',inspectionReference:''};
export function PeopleDirectory(){
  const [error,setError]=useState('');
  const [people,setPeople]=useState<Person[]>(()=>{try{return readPeople();}catch{return [];}});
  const [name,setName]=useState('');
  const [role,setRole]=useState<Person['role']>('driver');
  const [details,setDetails]=useState(emptyDetails);
  const [editing,setEditing]=useState<string|null>(null);
  const [notice,setNotice]=useState('');
  const reset=()=>{setName('');setRole('driver');setDetails(emptyDetails);setEditing(null);};
  const save=(event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault();setNotice('');setError('');
    if(!name.trim()){setError('Enter the person’s name.');return;}
    try{
      const current=readPeople();
      const person:Person={id:editing??crypto.randomUUID(),role,name:name.trim(),
        checkpost:details.checkpost.trim(),documentType:details.documentType.trim(),
        documentReference:details.documentReference.trim(),inspectionReference:details.inspectionReference.trim()};
      if(editing&&!current.some(p=>p.id===editing))throw new Error('This person is no longer available.');
      const next=editing?current.map(p=>p.id===editing?person:p):[...current,person];
      localStorage.setItem(storageKey,JSON.stringify(next));
      setPeople(next);reset();setNotice('Person details saved on this browser.');
    }catch(e){setError(e instanceof Error?e.message:'Could not save person details.');}
  };
  const remove=(person:Person)=>{
    if(!window.confirm('Delete '+person.name+' from saved people on this browser?'))return;
    setError('');setNotice('');
    try{
      const next=readPeople().filter(p=>p.id!==person.id);
      localStorage.setItem(storageKey,JSON.stringify(next));
      setPeople(next);
      if(editing===person.id)reset();
      setNotice('Person deleted from this browser.');
    }catch(e){setError(e instanceof Error?e.message:'Could not delete the person.');}
  };
  return <main>
    <div className="page-header"><div><p>CheckPost Operations</p><h1>Driver &amp; Passenger Details</h1><span>Save and edit person details on this browser</span></div></div>
    <section className="panel form-section"><h2>{editing?'Edit person':'Add person'}</h2>
      <form onSubmit={save}><div className="form-grid">
        <label>Person type<select value={role} onChange={e=>setRole(e.target.value as Person['role'])}><option value="driver">Driver</option><option value="passenger">Passenger</option></select></label>
        <label>Full name *<input required maxLength={120} value={name} onChange={e=>setName(e.target.value)} placeholder="Enter full name"/></label>
        <label>Checkpost reference<input value={details.checkpost} onChange={e=>setDetails({...details,checkpost:e.target.value})} placeholder="e.g. CP-SYN-101"/></label>
        <label>Document type<select value={details.documentType} onChange={e=>setDetails({...details,documentType:e.target.value})}>
          <option value="">Select document type</option><option>Driving licence</option><option>Voter ID</option><option>Other</option>
        </select></label>
        <label>Document reference<input value={details.documentReference} onChange={e=>setDetails({...details,documentReference:e.target.value})} placeholder="Masked reference only"/></label>
        <label>Inspection reference<input value={details.inspectionReference} onChange={e=>setDetails({...details,inspectionReference:e.target.value})} placeholder="Enter inspection reference"/></label>
      </div>
      {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
      <div className="form-actions"><button type="submit" className="btn primary">{editing?'Save changes':'Save person'}</button>
        {editing&&<button type="button" className="btn secondary" onClick={()=>{reset();setError('');setNotice('');}}>Cancel</button>}</div>
      </form>
    </section>
    <section className="panel form-section"><h2>Saved people</h2>
      {people.length===0?<p>No people saved yet.</p>:people.map(p=><article className="panel person-entry" key={p.id}>
        <div className="form-actions"><strong>{p.name}</strong><span>{p.role==='driver'?'Driver':'Passenger'}</span>
          <button type="button" className="btn secondary" onClick={()=>{setEditing(p.id);setName(p.name);setRole(p.role);setDetails({checkpost:p.checkpost,documentType:p.documentType,documentReference:p.documentReference,inspectionReference:p.inspectionReference});setNotice('');setError('');}}>Edit</button><button type="button" className="btn ghost" onClick={()=>remove(p)}>Delete</button></div>
        <p>Checkpost: {p.checkpost||'—'} · Document: {p.documentType||'—'} · Reference: {p.documentReference||'—'} · Inspection: {p.inspectionReference||'—'}</p>
      </article>)}
    </section>
  </main>;
}

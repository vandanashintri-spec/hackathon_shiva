import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
let seed=1407;
const random=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
const pick=a=>a[Math.floor(random()*a.length)];
const towns=[['Shivamogga Main',13.9299,75.5681],['Sagara',14.1701,75.0299],['Bhadravathi',13.8498,75.708],['Hosanagara',13.9125,75.0444],['Soraba',14.383,75.09],['Thirthahalli',13.6908,75.2458],['Shikaripura',14.272,75.351]];
const checkpoints=towns.map(([name,lat,lng],i)=>({id:'CP-DEMO-'+i,name,lat,lng,status:i===5?'alert':i===6?'offline':'active'}));
const users=[['officer','Field Officer','Demo Officer','FO-001'],['supervisor','Supervisor','Demo Supervisor','SU-001'],['admin','Admin','Demo Admin','AD-001']].map(([key,role,name,badge],i)=>({email:key+'@demo.com',role,name,badge,phone:'0000000000',checkpoint:checkpoints[i].id}));
const now=Date.now();
const inspections=Array.from({length:150},(_,i)=>{
 const cp=pick(checkpoints.slice(0,5));
 return {id:'INS-DEMO-'+String(i+1).padStart(3,'0'),registration:'KA'+pick(['14','15','17','20'])+pick(['AB','BC','CD','DE'])+String(1000+i*37).slice(-4),
 checkpoint:cp.id,vehicle:pick(['Car','Goods vehicle','Bus','Two-wheeler']),driver:'Demo Driver '+(i+1),passengers:i%3,
 cash:Math.round(random()*18000),goods:pick(['Personal luggage','Packaged groceries','Agricultural produce']),
 status:pick(['approved','pending','flagged']),lat:cp.lat+(random()-.5)*.008,lng:cp.lng+(random()-.5)*.008,
 time:new Date(now-Math.floor(random()*7*86400000)).toISOString(),officer:'FO-001',
 document:'Demo registration certificate',evidence:'/demo-evidence.svg'};
});
const incidents=inspections.slice(0,25).map((r,i)=>({id:'INC-DEMO-'+i,inspection:r.id,type:pick(['Document review','Goods clarification','Record correction']),severity:pick(['High','Medium','Low'])}));
const notifications=users.flatMap(u=>Array.from({length:15},(_,i)=>({id:u.role+'-'+i,role:u.role,level:pick(['High','Info','Success']),message:'Demo inspection update '+(i+1)})));
writeFileSync(fileURLToPath(new URL('../src/data/generatedDemo.json',import.meta.url)),JSON.stringify({checkpoints,users,inspections,incidents,notifications},null,2));
console.log('Generated 7 checkpoints, 150 inspections, 25 incidents and 45 notifications.');

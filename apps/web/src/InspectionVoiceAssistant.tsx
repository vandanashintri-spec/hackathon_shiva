import { useEffect, useRef, useState } from 'react';

type SpeechResult = { isFinal: boolean; 0: { transcript: string } };
type SpeechEvent = { resultIndex: number; results: ArrayLike<SpeechResult> };
type Recognition = {
  lang: string; continuous: boolean; interimResults: boolean;
  onresult: ((event: SpeechEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void; stop: () => void; abort: () => void;
};
type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};
export type VoiceField = 'registration'|'category'|'make'|'model'|'year'|'color'|
  'checkpost'|'driver'|'passenger'|'documentType'|'documentNumber'|'documentStatus';
export type VoiceValues = Partial<Record<VoiceField,string>>;

const labels: [VoiceField,string][] = [
  ['registration','vehicle (?:number|registration)|registration number|registration'],
  ['category','vehicle (?:category|type)'], ['make','vehicle make|make'],
  ['model','vehicle model|model(?! year)'], ['year','model year|year'],
  ['color','colou?r'], ['checkpost','check ?post(?: name)?'],
  ['driver','driver (?:full )?name'], ['passenger','passenger (?:full )?name'],
  ['documentType','document type'], ['documentNumber','document (?:number|reference)'],
  ['documentStatus','document (?:status|verification status)'],
];
const pattern = new RegExp('\\b(' + labels.map(([,p])=>'(?:'+p+')').join('|') + ')\\b\\s*(?:is\\s+|[:=]\\s*)?', 'gi');
const digitWords: Record<string,string> = {
  zero:'0', oh:'0', one:'1', two:'2', three:'3', four:'4', five:'5',
  six:'6', seven:'7', eight:'8', nine:'9', ten:'10', eleven:'11',
  twelve:'12', thirteen:'13', fourteen:'14', fifteen:'15', sixteen:'16',
  seventeen:'17', eighteen:'18', nineteen:'19', twenty:'20', thirty:'30',
};
export function parseInspectionSpeech(transcript:string): VoiceValues {
  // Normalize common Kannada field labels before matching the form fields.
  const aliases: [string,string][] = [
    ['ವಾಹನದ ಸಂಖ್ಯೆ','vehicle number'], ['ವಾಹನ ಸಂಖ್ಯೆ','vehicle number'],
    ['ವಾಹನದ ಪ್ರಕಾರ','vehicle category'], ['ವಾಹನ ಪ್ರಕಾರ','vehicle category'],
    ['ತಯಾರಕ','make'], ['ಮಾದರಿ ವರ್ಷ','model year'], ['ಮಾದರಿ','model'],
    ['ಬಣ್ಣ','color'], ['ಚಾಲಕನ ಹೆಸರು','driver name'], ['ಪ್ರಯಾಣಿಕರ ಹೆಸರು','passenger name'],
    ['ಚೆಕ್ ಪೋಸ್ಟ್','checkpost'], ['ದಾಖಲೆ ಸಂಖ್ಯೆ','document number'], ['ಮುಂದೆ','next'],
  ];
  const normalized=aliases.reduce((text,[from,to])=>text.split(from).join(' '+to+' '),transcript)
    .replace(/[೦-೯]/g, digit=>String(digit.charCodeAt(0)-0x0ce6));
  const matches = [...normalized.matchAll(new RegExp(pattern))];
  const values: VoiceValues = {};
  matches.forEach((match,index)=>{
    const field = labels.find(([,p])=>new RegExp('^(?:'+p+')$','i').test(match[1]))?.[0];
    if(!field) return;
    const raw=normalized.slice((match.index??0)+match[0].length,matches[index+1]?.index??normalized.length)
      .replace(/\b(next|then)\b[\s\S]*$/i,'').replace(/^[\s,:;.-]+|[\s,:;.]+$/g,'').trim();
    if(!raw) return;
    let value=raw;
    if(field==='registration') {
      value=raw.split(/[\s-]+/).map(part=>digitWords[part.toLowerCase()]??part).join('').toUpperCase();
      if(!/^[A-Z]{2}\d{1,2}[A-Z]{1,3}\d{4}$/.test(value)) return;
    }
    if(field==='year') {
      value=raw.replace(/\s/g,'');
      if(!/^\d{4}$/.test(value)||Number(value)<1900||Number(value)>2100) return;
    }
    if(field==='category') {
      const choices:Record<string,string>={'car':'Car','ಕಾರು':'Car','light goods vehicle':'Light goods vehicle',
        'passenger bus':'Passenger bus','bus':'Passenger bus','two wheeler':'Two-wheeler','two-wheeler':'Two-wheeler'};
      value=choices[raw.toLowerCase()]??'';
    }
    if(field==='documentStatus') {
      const statuses:Record<string,string>={'present':'present','missing':'missing','invalid':'invalid',
        'expired':'expired','unable to verify':'unable_to_verify','not applicable':'not_applicable'};
      value=statuses[raw.toLowerCase()]??'';
    }
    if(value && value.length<=160) values[field]=value;
  });
  return values;
}

export function InspectionVoiceAssistant({onValues,onNext}:{onValues:(values:VoiceValues)=>void;onNext:()=>void}) {
  const recognition=useRef<Recognition|null>(null);
  const keepListening=useRef(false);
  const restart=useRef<ReturnType<typeof setTimeout>|null>(null);
  const callbacks=useRef({onValues,onNext});
  callbacks.current={onValues,onNext};
  const [listening,setListening]=useState(false);
  const [language,setLanguage]=useState('en-IN');
  const [transcript,setTranscript]=useState('');
  const [recognized,setRecognized]=useState<VoiceValues>({});
  const [message,setMessage]=useState('');
  const [consent,setConsent]=useState(false);
  useEffect(()=>()=>{keepListening.current=false;if(restart.current)clearTimeout(restart.current);recognition.current?.abort();},[]);
  const start=()=>{
    const speechWindow=window as SpeechWindow;
    const Constructor=speechWindow.SpeechRecognition??speechWindow.webkitSpeechRecognition;
    if(!Constructor){setMessage('Speech recognition is unavailable in this browser. Try Chrome or Edge.');return;}
    const instance=new Constructor();
    instance.lang=language;instance.continuous=true;instance.interimResults=true;
    let finals='';
    let nextCount=0;
    instance.onresult=(event)=>{
      let interim='';
      let changed=false;
      for(let i=event.resultIndex;i<event.results.length;i++){
        const result=event.results[i];
        if(result.isFinal){finals+=' '+result[0].transcript;changed=true;}
        else interim+=' '+result[0].transcript;
      }
      setTranscript((finals+interim).trim());
      if(changed){
        const values=parseInspectionSpeech(finals);
        setRecognized(values);
        callbacks.current.onValues(values);
        const count=(finals.match(/\bnext\b|ಮುಂದೆ/gi)??[]).length;
        while(nextCount<count){callbacks.current.onNext();nextCount++;}
      }
    };
    instance.onerror=(event)=>{keepListening.current=false;setMessage('Microphone or speech service error: '+event.error);setListening(false);};
    instance.onend=()=>{
      if(keepListening.current){
        restart.current=setTimeout(()=>{
          if(!keepListening.current)return;
          try{instance.start();}catch{keepListening.current=false;setListening(false);recognition.current=null;}
        },300);
      }else{setListening(false);recognition.current=null;}
    };
    recognition.current=instance;
    try{keepListening.current=true;setTranscript('');setRecognized({});setMessage('Listening. Speak a field label followed by its value.');instance.start();setListening(true);}
    catch{setMessage('Could not start the microphone.');setListening(false);recognition.current=null;}
  };
  return <section className="panel" style={{padding:16,margin:'12px 0'}}>
    <h3>🎙 Vehicle Inspection Voice Assistant</h3>
    <p>Speak naturally using labels such as “vehicle number KA 14 AB 1234, vehicle category Car, color white, next, driver name Ravi”.</p>
    <label>Recognition language <select value={language} disabled={listening} onChange={e=>setLanguage(e.target.value)}>
      <option value="en-IN">English (India)</option><option value="kn-IN">Kannada (India)</option>
    </select></label>
    <label><input type="checkbox" checked={consent} disabled={listening} onChange={e=>setConsent(e.target.checked)}/>
      {' '}Allow microphone use. Your browser may send audio to its speech service.</label>
    <div className="form-actions">
      <button type="button" className="btn primary" disabled={!consent||listening} onClick={start}>🎙 Start voice fill</button>
      <button type="button" className="btn secondary" disabled={!listening} onClick={()=>{keepListening.current=false;if(restart.current)clearTimeout(restart.current);recognition.current?.stop();setListening(false);}}>Stop recording</button>
    </div>
    {message&&<p role="status">{message}</p>}
    {transcript&&<p><strong>Live transcript</strong><br/>{transcript}</p>}
    {Object.keys(recognized).length>0&&<div aria-live="polite">
      <strong>Recognized fields</strong>
      <ul>{Object.entries(recognized).map(([field,value])=><li key={field}>{field}: {value}</li>)}</ul>
    </div>}
    <small>Empty matching fields are filled automatically. Existing values are kept. Say “next” to move to the next step. Review all fields before saving.</small>
  </section>;
}

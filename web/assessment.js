export const REQUIRED = { shoulder: 0.55, hip: 0.60, knee: 0.60, ankle: 0.55 };
export function average(values){return values.length?values.reduce((a,b)=>a+b,0)/values.length:0;}
export function selectSide(landmarks){
  const left=[11,23,25,27], right=[12,24,26,28];
  const score=ids=>average(ids.map(i=>Number(landmarks[i]?.visibility??0)));
  const side=score(left)>=score(right)?"left":"right";
  const ids=side==="left"?left:right;
  const [shoulder,hip,knee,ankle]=ids;
  const visibility=ids.map(i=>Number(landmarks[i]?.visibility??0));
  const valid=visibility.every((v,i)=>v>=Object.values(REQUIRED)[i]) &&
    ids.every(i=>Number.isFinite(landmarks[i]?.x)&&Number.isFinite(landmarks[i]?.y));
  return {side,ids,visibility,confidence:average(visibility),valid};
}
export function jointAngle(a,b,c){
  if(!a||!b||!c)return null;
  const ab=[a.x-b.x,a.y-b.y],cb=[c.x-b.x,c.y-b.y];
  const mag=Math.hypot(...ab)*Math.hypot(...cb);
  if(!Number.isFinite(mag)||mag<1e-8)return null;
  const dot=ab[0]*cb[0]+ab[1]*cb[1];
  return Math.round(Math.acos(Math.max(-1,Math.min(1,dot/mag)))*180/Math.PI);
}
export function classifyDepth(){
  return {status:"cannot_assess",reason:"The reference defines depth using the hip-crease apex and top of the patella. The current pose model estimates hip and knee joint centres, which are not those reference landmarks."};
}
export function classifyBarPath(){
  return {status:"cannot_assess",reason:"The current browser prototype does not reliably detect the barbell and midfoot reference points."};
}
export function detectRepetitions(rows){
  const valid=rows.filter(r=>r.valid&&Number.isFinite(r.relativeHip));
  if(valid.length<8)return {count:0,candidates:[],status:"inconclusive",reason:"Too few reliable pose samples to identify repeated movement cycles."};
  const times=valid.map(r=>r.time), raw=valid.map(r=>r.relativeHip);
  const range=Math.max(...raw)-Math.min(...raw);
  if(range<0.10)return {count:0,candidates:[],status:"inconclusive",reason:"Hip movement range was too small to distinguish squat repetitions."};
  const values=raw.map((v,i)=>(raw[Math.max(0,i-1)]+2*v+raw[Math.min(raw.length-1,i+1)])/4);
  const minProminence=Math.max(0.065,range*0.16), candidates=[];
  for(let i=1;i<values.length-1;i++){
    if(!(values[i]>=values[i-1]&&values[i]>values[i+1]))continue;
    const t=times[i];let left=[],right=[];
    for(let j=i-1;j>=0&&t-times[j]<=1.8;j--)left.push(values[j]);
    for(let j=i+1;j<values.length&&times[j]-t<=1.8;j++)right.push(values[j]);
    if(!left.length||!right.length)continue;
    if(values[i]-Math.min(...left)<minProminence||values[i]-Math.min(...right)<minProminence)continue;
    if(candidates.length&&t-candidates[candidates.length-1].bottomTime<0.75){
      if(values[i]>candidates[candidates.length-1].peakValue)candidates.pop();else continue;
    }
    candidates.push({bottomTime:t,confidence:valid[i].confidence,peakValue:values[i]});
  }
  const clean=candidates.map(({bottomTime,confidence})=>({bottomTime,confidence}));
  return clean.length
    ? {count:clean.length,candidates:clean,status:"candidate",reason:"Candidate bottom positions were identified from repeated hip-lowering peaks. Review each timestamp against the video; this is not a validated competition rep count."}
    : {count:0,candidates:[],status:"inconclusive",reason:"No repeated hip-lowering peaks with sufficient movement before and after the bottom position were found."};
}

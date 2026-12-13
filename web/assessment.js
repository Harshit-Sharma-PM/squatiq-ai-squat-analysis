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
  // Use only valid, time-ordered observations. The hip signal is normalised
  // between shoulder and ankle, so larger values generally indicate descent.
  const valid=rows.filter(r=>r.valid&&Number.isFinite(r.relativeHip))
    .sort((a,b)=>a.time-b.time);
  if(valid.length<10)return {count:0,candidates:[],status:"inconclusive",reason:"Too few reliable pose samples to identify complete squat cycles."};

  const times=valid.map(r=>r.time), raw=valid.map(r=>r.relativeHip);
  const range=Math.max(...raw)-Math.min(...raw);
  if(range<0.075)return {count:0,candidates:[],status:"inconclusive",reason:"Hip movement range was too small to distinguish squat repetitions."};

  // Time-aware moving average reduces single-frame landmark jitter without
  // requiring the bottom to land on an exact sampled frame.
  const values=raw.map((_,i)=>{
    const from=Math.max(0,i-1),to=Math.min(raw.length-1,i+1);
    let sum=0,n=0;
    for(let j=from;j<=to;j++){sum+=raw[j];n++;}
    return sum/n;
  });
  const minProminence=Math.max(0.035,range*0.085);
  const candidates=[];
  const searchWindow=1.35;
  const minCycleGap=0.95;

  for(let i=1;i<values.length-1;i++){
    if(!(values[i]>=values[i-1]&&values[i]>values[i+1]))continue;
    const t=times[i];
    // Do not count a clipped start/end position as a complete repetition.
    if(t-times[0]<0.30||times[times.length-1]-t<0.30)continue;

    let leftMin=Infinity,rightMin=Infinity;
    for(let j=i-1;j>=0&&t-times[j]<=searchWindow;j--)leftMin=Math.min(leftMin,values[j]);
    for(let j=i+1;j<values.length&&times[j]-t<=searchWindow;j++)rightMin=Math.min(rightMin,values[j]);
    if(!Number.isFinite(leftMin)||!Number.isFinite(rightMin))continue;
    const prominence=Math.min(values[i]-leftMin,values[i]-rightMin);
    if(prominence<minProminence)continue;

    const candidate={bottomTime:t,confidence:valid[i].confidence,prominence};
    const previous=candidates[candidates.length-1];
    if(previous&&t-previous.bottomTime<minCycleGap){
      if(candidate.prominence>previous.prominence)candidates[candidates.length-1]=candidate;
      continue;
    }
    candidates.push(candidate);
  }

  const clean=candidates.map(({bottomTime,confidence})=>({bottomTime,confidence}));
  return clean.length
    ? {count:clean.length,candidates:clean,status:"candidate",reason:"Candidate bottom positions were identified from repeated hip-lowering peaks. This remains an experimental count; verify each timestamp against the video."}
    : {count:0,candidates:[],status:"inconclusive",reason:"No complete squat cycles with sufficient movement before and after the bottom position were found. Check framing, tracking and clip boundaries."};
}

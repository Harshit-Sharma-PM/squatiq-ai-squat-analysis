export const REQUIRED = { shoulder: 0.55, hip: 0.60, knee: 0.60, ankle: 0.55 };
export function average(values){return values.length?values.reduce((a,b)=>a+b,0)/values.length:0;}
export function selectSide(landmarks, preferredSide=null){
  const left=[11,23,25,27], right=[12,24,26,28];
  const score=ids=>average(ids.map(i=>Number(landmarks[i]?.visibility??0)));
  const side=preferredSide==="left"||preferredSide==="right"?preferredSide:(score(left)>=score(right)?"left":"right");
  const ids=side==="left"?left:right;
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
/*
 * Detect bottom-position candidates from the selected lifter's normalized hip
 * trajectory. Includes a boundary bottom only when the clip starts at a clear
 * local high point followed by a meaningful return toward standing. This
 * prevents dropping a visible first rep merely because recording began at its
 * bottom. Candidate counts remain estimates and must be visually confirmed.
 */
export function detectRepetitions(rows){
  const valid=rows.filter(r=>r.valid&&Number.isFinite(r.relativeHip)).sort((a,b)=>a.time-b.time);
  if(valid.length<10)return {count:0,candidates:[],status:"inconclusive",reason:"Too few reliable pose samples to identify complete squat cycles."};
  const times=valid.map(r=>r.time),raw=valid.map(r=>r.relativeHip);
  const range=Math.max(...raw)-Math.min(...raw);
  if(range<0.045)return {count:0,candidates:[],status:"inconclusive",reason:"Hip movement range was too small to distinguish squat repetitions."};
  const values=raw.map((_,i)=>{
    const from=Math.max(0,i-1),to=Math.min(raw.length-1,i+1);
    let sum=0,n=0;for(let j=from;j<=to;j++){sum+=raw[j];n++;}
    return sum/n;
  });
  const minProminence=Math.max(0.022,range*0.055);
  const minCycleGap=0.48;
  const edgeGuard=Math.max(0.16,2*(times[1]-times[0]));
  const candidates=[];
  const window=Math.min(2.0,Math.max(1.0,(times[times.length-1]-times[0])*.22));

  // If recording starts at the bottom of a rep, there is no left-hand valley.
  // Accept that first sample only when it is a clear descending edge peak and
  // a substantial lower hip position (standing) follows shortly afterwards.
  if(values[0]>values[1]){
    let rightMin=Infinity;
    for(let j=1;j<values.length&&times[j]-times[0]<=window;j++)rightMin=Math.min(rightMin,values[j]);
    if(Number.isFinite(rightMin)&&values[0]-rightMin>=minProminence){
      candidates.push({bottomTime:times[0],confidence:valid[0].confidence,prominence:values[0]-rightMin,boundary:true});
    }
  }

  for(let i=1;i<values.length-1;i++){
    if(!(values[i]>=values[i-1]&&values[i]>values[i+1]))continue;
    const t=times[i];
    if(t-times[0]<edgeGuard||times[times.length-1]-t<edgeGuard)continue;
    let leftMin=Infinity,rightMin=Infinity;
    for(let j=i-1;j>=0&&t-times[j]<=window;j--)leftMin=Math.min(leftMin,values[j]);
    for(let j=i+1;j<values.length&&times[j]-t<=window;j++)rightMin=Math.min(rightMin,values[j]);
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
  const clean=candidates.map(({bottomTime,confidence,boundary})=>({bottomTime,confidence,...(boundary?{boundaryStart:true}:{})}));
  return clean.length
    ?{count:clean.length,candidates:clean,status:"candidate",reason:"Candidate bottom positions were identified from the selected lifter's smoothed hip movement. A boundary-start candidate is included only when the clip begins at a clear bottom-like peak followed by a return toward standing. Verify every timestamp against the video; fast or shallow repetitions may still be missed."}
    :{count:0,candidates:[],status:"inconclusive",reason:"No complete squat cycles with sufficient movement before and after the bottom position were found. Check framing, tracking and clip boundaries."};
}

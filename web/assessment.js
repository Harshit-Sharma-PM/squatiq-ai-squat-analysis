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

/* Conservative cycle detector: require a prominent bottom with meaningful
 * standing-position evidence on both sides. A three-sample moving average
 * suppresses isolated landmark jitter while retaining faster repetitions.
 * A boundary-start candidate is allowed only if the clip starts at a clear
 * bottom-like peak followed by a full return toward standing. */
export function detectRepetitions(rows){
  const valid=rows.filter(r=>r.valid&&Number.isFinite(r.relativeHip)).sort((a,b)=>a.time-b.time);
  if(valid.length<12)return {count:0,candidates:[],status:"inconclusive",reason:"Too few reliable pose samples to identify complete squat cycles."};
  const times=valid.map(r=>r.time),raw=valid.map(r=>r.relativeHip);
  const duration=times[times.length-1]-times[0];
  const range=Math.max(...raw)-Math.min(...raw);
  if(range<0.06)return {count:0,candidates:[],status:"inconclusive",reason:"Hip movement range was too small to distinguish squat repetitions."};

  // Smooth only a little: a wider moving average can flatten fast squat bottoms.
  const values=raw.map((_,i)=>{
    let sum=0,n=0;
    for(let j=Math.max(0,i-1);j<=Math.min(raw.length-1,i+1);j++){sum+=raw[j];n++;}
    return sum/n;
  });
  const minProminence=Math.max(0.035,range*0.10);
  const minCycleGap=0.70;
  const sampleInterval=average(times.slice(1).map((t,i)=>t-times[i]));
  const edgeGuard=Math.max(0.20,2*sampleInterval);
  // A complete rep may take longer than 1.6 s. Scale the search horizon
  // with clip length, capped to avoid using a distant unrelated posture.
  const window=Math.min(3.2,Math.max(2.0,duration*0.46));
  const candidates=[];

  // Boundary-start candidate: accept only when the clip opens at a clear
  // bottom-like peak and shows a meaningful return toward standing.
  if(values[0]>=values[1]){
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
    ?{count:clean.length,candidates:clean,status:"candidate",reason:clean.length+" candidate bottom position(s) detected using smoothed hip movement. These are not confirmed repetitions; review each timestamp against the video. Fast, shallow or partially clipped repetitions may still be missed."}
    :{count:0,candidates:[],status:"inconclusive",reason:"No complete squat cycles passed the movement and tracking-noise checks. Review the clip boundaries and framing; the app will not count an ambiguous hip-motion fluctuation as a repetition."};
}

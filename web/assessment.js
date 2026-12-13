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

/* Detect bottom-position episodes rather than counting every local maximum.
 * A squat bottom often forms a short plateau; strict peak tests can miss it,
 * while tiny pose jitter can create several adjacent peaks. A relative
 * threshold creates one contiguous episode per descent/bottom and selects
 * the strongest sample (midpoint of a tied plateau) as its timestamp. */
export function detectRepetitions(rows){
  const valid=rows.filter(r=>r.valid&&Number.isFinite(r.relativeHip)).sort((a,b)=>a.time-b.time);
  if(valid.length<12)return {count:0,candidates:[],status:"inconclusive",reason:"Too few reliable pose samples to identify complete squat cycles."};
  const times=valid.map(r=>r.time),raw=valid.map(r=>r.relativeHip);
  const duration=times[times.length-1]-times[0];
  const range=Math.max(...raw)-Math.min(...raw);
  if(range<0.06)return {count:0,candidates:[],status:"inconclusive",reason:"Hip movement range was too small to distinguish squat repetitions."};

  // Three-point smoothing damps isolated landmark jitter without flattening
  // a broad bottom. Keep the original frame timestamp for the selected peak.
  const values=raw.map((_,i)=>{
    let sum=0,n=0;
    for(let j=Math.max(0,i-1);j<=Math.min(raw.length-1,i+1);j++){sum+=raw[j];n++;}
    return sum/n;
  });
  const baseline=Math.min(...values);
  const threshold=baseline+Math.max(0.035,range*0.70);
  const sampleInterval=average(times.slice(1).map((t,i)=>t-times[i]));
  const minEpisodeDuration=Math.max(0.12,1.5*sampleInterval);
  const minCycleGap=Math.max(0.70,3*sampleInterval);
  const candidates=[];
  let i=0;
  while(i<values.length){
    if(values[i]<threshold){i++;continue;}
    const start=i;
    while(i+1<values.length&&values[i+1]>=threshold)i++;
    const end=i;
    const episodeDuration=times[end]-times[start];
    if(episodeDuration>=minEpisodeDuration&&end<values.length-1){
      const peakValue=Math.max(...values.slice(start,end+1));
      const peakIndices=[];
      for(let j=start;j<=end;j++)if(values[j]>=peakValue-0.002)peakIndices.push(j);
      const peakIndex=peakIndices[Math.floor((peakIndices.length-1)/2)];
      const leftFloor=Math.min(baseline,...values.slice(Math.max(0,start- Math.ceil(1.0/Math.max(sampleInterval,.01)),0),start));
      const rightEnd=Math.min(values.length,end+Math.ceil(1.0/Math.max(sampleInterval,.01))+1);
      const rightFloor=Math.min(...values.slice(end+1,rightEnd));
      const prominence=Math.min(peakValue-leftFloor,peakValue-(Number.isFinite(rightFloor)?rightFloor:baseline));
      if(prominence>=Math.max(0.035,range*0.10)){
        const candidate={bottomTime:times[peakIndex],confidence:valid[peakIndex].confidence??0,prominence,...(start===0?{boundaryStart:true}:{})};
        const previous=candidates[candidates.length-1];
        if(previous&&candidate.bottomTime-previous.bottomTime<minCycleGap){
          if(candidate.prominence>previous.prominence)candidates[candidates.length-1]=candidate;
        }else candidates.push(candidate);
      }
    }
    i++;
  }

  // A clip may begin while already at the bottom. Retain this only when the
  // first active episode starts at the boundary and visibly returns toward
  // the standing baseline; otherwise the edge is not a complete cycle.
  if(values[0]>=threshold&&candidates.length===0){
    const firstEnd=values.findIndex((v,index)=>index>0&&v<threshold);
    if(firstEnd>0&&times[firstEnd]-times[0]<=Math.min(3.2,Math.max(2,duration*.46))){
      const peakValue=Math.max(...values.slice(0,firstEnd));
      if(peakValue-values[firstEnd]>=Math.max(0.035,range*.10)){
        const peakIndex=values.slice(0,firstEnd).indexOf(peakValue);
        candidates.push({bottomTime:times[peakIndex],confidence:valid[peakIndex].confidence??0,boundaryStart:true});
      }
    }
  }

  const clean=candidates.map(({bottomTime,confidence,boundaryStart})=>({bottomTime,confidence,...(boundaryStart?{boundaryStart:true}:{})}));
  return clean.length
    ?{count:clean.length,candidates:clean,status:"candidate",reason:clean.length+" candidate bottom-position episode(s) detected using smoothed hip movement. These are candidates, not confirmed repetitions; review each timestamp against the video. Fast, shallow, clipped or poorly tracked repetitions may be missed."}
    :{count:0,candidates:[],status:"inconclusive",reason:"No bottom-position episode passed the movement and tracking-noise checks. Review the clip boundaries and framing; ambiguous hip-motion fluctuations are not counted."};
}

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

/* Candidate-bottom detector. Clip-edge movements are rejected unless both an
 * approach and a return toward standing are visible. Counts remain candidates,
 * not confirmed repetitions. */
export function detectRepetitions(rows) {
  const valid = rows.filter(r => r.valid && Number.isFinite(r.relativeHip) && Number.isFinite(r.time)).sort((a,b) => a.time-b.time);
  if (valid.length < 12) return {count:0,candidates:[],status:"inconclusive",reason:"Too few reliable pose samples to identify candidate squat-bottom positions."};
  const times = valid.map(r=>r.time), raw = valid.map(r=>r.relativeHip);
  const range = Math.max(...raw)-Math.min(...raw);
  if (range < 0.025) return {count:0,candidates:[],status:"inconclusive",reason:"Hip-motion signal was too small or unstable to distinguish candidate squat-bottom positions."};
  const values = raw.map((_,i) => {
    const start=Math.max(0,i-1), end=Math.min(raw.length-1,i+1);
    let sum=0,n=0; for(let j=start;j<=end;j++){sum+=raw[j];n++;}
    return sum/n;
  });
  const sorted=[...values].sort((a,b)=>a-b);
  const baseline=sorted[Math.floor((sorted.length-1)*0.12)];
  const threshold=baseline+Math.max(0.025,range*0.32);
  const sampleInterval=average(times.slice(1).map((t,i)=>t-times[i]));
  const minEpisodeDuration=Math.max(0.12,1.5*sampleInterval);
  const minCycleGap=Math.max(1.35,5*sampleInterval);
  const returnTolerance=Math.max(0.025,range*0.28);
  const minProminence=Math.max(0.025,range*0.20);
  const searchWindow=Math.max(1.2,Math.min(2.5,range>0.2?2.5:1.8));
  const candidates=[];
  let i=0;
  while(i<values.length){
    if(values[i]<threshold){i++;continue;}
    const start=i;
    while(i+1<values.length && values[i+1]>=threshold)i++;
    const end=i;
    if(start>0 && end<values.length-1 && times[end]-times[start]>=minEpisodeDuration){
      let peakIndex=start;
      for(let j=start+1;j<=end;j++)if(values[j]>values[peakIndex])peakIndex=j;
      const left=times[start]-searchWindow,right=times[end]+searchWindow;
      const leftIndices=[],rightIndices=[];
      for(let j=0;j<start;j++)if(times[j]>=left)leftIndices.push(j);
      for(let j=end+1;j<values.length;j++)if(times[j]<=right)rightIndices.push(j);
      if(leftIndices.length && rightIndices.length){
        const leftFloor=Math.min(...leftIndices.map(j=>values[j]));
        const rightFloor=Math.min(...rightIndices.map(j=>values[j]));
        const prominence=Math.min(values[peakIndex]-leftFloor,values[peakIndex]-rightFloor);
        if(leftFloor<=baseline+returnTolerance && rightFloor<=baseline+returnTolerance && prominence>=minProminence){
          const candidate={bottomTime:times[peakIndex],confidence:valid[peakIndex].confidence??0,prominence};
          const previous=candidates[candidates.length-1];
          if(previous && candidate.bottomTime-previous.bottomTime<minCycleGap){
            if(candidate.prominence>previous.prominence)candidates[candidates.length-1]=candidate;
          } else candidates.push(candidate);
        }
      }
    }
    i++;
  }
  return candidates.length
    ? {count:candidates.length,candidates,status:"candidate",reason:candidates.length+" candidate bottom-position episode(s) detected with a visible approach and return. These are not confirmed repetitions; review timestamps against the source video."}
    : {count:0,candidates:[],status:"inconclusive",reason:"No candidate bottom position had a sufficiently clear approach, bottom episode and return toward standing. Review framing, occlusion and the skeleton overlay; do not infer a repetition from an isolated hip-motion peak."};
}

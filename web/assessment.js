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

/* Detect candidate squat-bottom positions from the smoothed hip-height signal.
 * Local peaks are accepted only when there is a visible trough on both sides.
 * A clip-edge movement without an approach or return is rejected. */
export function detectRepetitions(rows) {
  const valid=rows.filter(r=>r.valid&&Number.isFinite(r.relativeHip)&&Number.isFinite(r.time)).sort((a,b)=>a.time-b.time);
  if(valid.length<12)return {count:0,candidates:[],status:"inconclusive",reason:"Too few reliable pose samples to identify candidate squat-bottom positions."};
  const times=valid.map(r=>r.time),raw=valid.map(r=>r.relativeHip);
  const range=Math.max(...raw)-Math.min(...raw);
  if(range<0.025)return {count:0,candidates:[],status:"inconclusive",reason:"Hip-motion signal was too small or unstable to distinguish candidate squat-bottom positions."};
  const values=raw.map((_,i)=>{
    const from=Math.max(0,i-1),to=Math.min(raw.length-1,i+1);
    let sum=0,n=0;for(let j=from;j<=to;j++){sum+=raw[j];n++;}
    return sum/n;
  });
  const sorted=[...values].sort((a,b)=>a-b);
  const baseline=sorted[Math.floor((sorted.length-1)*.12)];
  const threshold=baseline+Math.max(.06,range*.34);
  const interval=average(times.slice(1).map((t,i)=>t-times[i]));
  const radius=Math.max(4,Math.ceil(1.6/Math.max(interval,.01)));
  const minProminence=Math.max(.035,range*.10);
  const candidates=[];
  // If the clip opens at the bottom, retain that observed position but mark
  // it as a boundary candidate because the descent is outside the recording.
  if(values[0]>=threshold&&values[0]>values[1]){
    const rightEnd=Math.min(values.length,1+radius);
    const rightValues=values.slice(1,rightEnd);
    if(rightValues.length){
      const rightFloor=Math.min(...rightValues);
      if(values[0]-rightFloor>=minProminence){
        candidates.push({bottomTime:times[0],confidence:valid[0].confidence??0,prominence:values[0]-rightFloor,boundaryStart:true});
      }
    }
  }
  let i=1;
  while(i<values.length-1){
    if(values[i]<threshold||values[i]<values[i-1]||values[i]<=values[i+1]){i++;continue;}
    const peakStart=i;
    while(i+1<values.length-1&&Math.abs(values[i+1]-values[peakStart])<.003)i++;
    const peakEnd=i;
    const peakIndex=Math.floor((peakStart+peakEnd)/2);
    const leftStart=Math.max(0,peakIndex-radius),rightEnd=Math.min(values.length-1,peakIndex+radius);
    const leftValues=values.slice(leftStart,peakIndex),rightValues=values.slice(peakIndex+1,rightEnd+1);
    const boundaryStart=times[peakIndex]-times[0]<.30;
    if(rightValues.length&&times[times.length-1]-times[peakIndex]>=.30&&(boundaryStart||leftValues.length)){
      const leftFloor=leftValues.length?Math.min(...leftValues):values[peakIndex];
      const rightFloor=Math.min(...rightValues);
      const prominence=values[peakIndex]-rightFloor;
      const hasApproach=boundaryStart||leftFloor<=values[peakIndex]-minProminence;
      const hasReturn=rightFloor<=values[peakIndex]-minProminence;
      if(hasApproach&&hasReturn&&prominence>=minProminence){
        const candidate={bottomTime:times[peakIndex],confidence:valid[peakIndex].confidence??0,prominence,boundaryStart};
        const previous=candidates[candidates.length-1];
        if(previous&&candidate.bottomTime-previous.bottomTime<Math.max(.85,4*interval)){
          if(candidate.prominence>previous.prominence)candidates[candidates.length-1]=candidate;
        }else candidates.push(candidate);
      }
    }
    i++;
  }
  return candidates.length
    ?{count:candidates.length,candidates,status:"candidate",reason:candidates.length+" candidate bottom position(s) detected from local hip-motion peaks. A clip-start position may lack an observed descent; candidates are not confirmed repetitions. Review timestamps against the source video."}
    :{count:0,candidates:[],status:"inconclusive",reason:"No candidate bottom position had a sufficiently clear approach and return in the sampled signal. Review framing, occlusion and the skeleton overlay; do not infer a repetition from an isolated hip-motion peak."};
}

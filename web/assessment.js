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

/* Detect completed squat cycles from the smoothed hip-height signal.
 * Use an adaptive threshold: screen recordings and distant lifters can have
 * small normalized hip excursions even when the visible knee-angle change
 * confirms substantial movement. Group plateaus, then require a return toward
 * the standing baseline before accepting a candidate. */
export function detectRepetitions(rows){
  const valid=rows.filter(r=>r.valid&&Number.isFinite(r.relativeHip)).sort((a,b)=>a.time-b.time);
  if(valid.length<12)return {count:0,candidates:[],status:"inconclusive",reason:"Too few reliable pose samples to identify complete squat cycles."};
  const times=valid.map(r=>r.time),raw=valid.map(r=>r.relativeHip);
  const duration=times[times.length-1]-times[0];
  const range=Math.max(...raw)-Math.min(...raw);
  if(range<0.018)return {count:0,candidates:[],status:"inconclusive",reason:"Hip movement range was too small to distinguish squat repetitions."};

  const values=raw.map((_,i)=>{
    let sum=0,n=0;
    for(let j=Math.max(0,i-1);j<=Math.min(raw.length-1,i+1);j++){sum+=raw[j];n++;}
    return sum/n;
  });
  const baseline=Math.min(...values);
  const amplitudeFloor=Math.max(0.012,range*0.34);
  const threshold=baseline+amplitudeFloor;
  const sampleInterval=average(times.slice(1).map((t,i)=>t-times[i]));
  const minEpisodeDuration=Math.max(0.10,1.25*sampleInterval);
  const minCycleGap=Math.max(0.85,3.5*sampleInterval);
  const candidates=[];
  let i=0;
  while(i<values.length){
    if(values[i]<threshold){i++;continue;}
    const start=i;
    while(i+1<values.length&&values[i+1]>=threshold)i++;
    const end=i;
    const episodeDuration=times[end]-times[start];
    if(episodeDuration>=minEpisodeDuration){
      const segment=values.slice(start,end+1);
      const peakValue=Math.max(...segment);
      const peakIndices=[];
      for(let j=start;j<=end;j++)if(values[j]>=peakValue-0.003)peakIndices.push(j);
      const peakIndex=peakIndices[Math.floor((peakIndices.length-1)/2)];
      const window=Math.max(5,Math.ceil(1.6/Math.max(sampleInterval,.01)));
      const leftStart=Math.max(0,start-window),rightEnd=Math.min(values.length,end+window+1);
      const leftFloor=Math.min(...values.slice(leftStart,start+1));
      const rightFloor=Math.min(...values.slice(end,rightEnd));
      const prominence=Math.min(peakValue-leftFloor,peakValue-rightFloor);
      const minProminence=Math.max(0.010,range*0.12);
      const returned=rightFloor<=baseline+Math.max(0.018,range*0.42) || end===values.length-1;
      if(prominence>=minProminence&&returned&&peakIndex>0&&peakIndex<values.length-1){
        const candidate={bottomTime:times[peakIndex],confidence:valid[peakIndex].confidence??0,prominence};
        const previous=candidates[candidates.length-1];
        if(previous&&candidate.bottomTime-previous.bottomTime<minCycleGap){
          if(candidate.prominence>previous.prominence)candidates[candidates.length-1]=candidate;
        }else candidates.push(candidate);
      }
    }
    i++;
  }

  return candidates.length
    ?{count:candidates.length,candidates,status:"candidate",reason:candidates.length+" candidate bottom-position episode(s) detected from adaptive hip-motion thresholds. These are candidates, not confirmed repetitions; review each timestamp against the video."}
    :{count:0,candidates:[],status:"inconclusive",reason:"No complete bottom-position episode passed the adaptive movement and return-to-standing checks. Review the skeleton overlay and timestamps; occlusion or hip-landmark drift may still hide repetitions."};
}

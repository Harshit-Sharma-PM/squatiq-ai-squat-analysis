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
 * Count complete squat cycles, not local hip-motion peaks.
 * A cycle must leave the standing band, reach a meaningful bottom excursion,
 * and return to the standing band. A clip that starts at the bottom is not
 * counted because its descent is outside the recording. Remaining at/near
 * the bottom cannot create additional repetitions; the detector must re-arm
 * only after a return to the standing band.
 */
export function detectRepetitions(rows) {
  const valid=rows.filter(r=>r.valid&&Number.isFinite(r.relativeHip)&&Number.isFinite(r.time)).sort((a,b)=>a.time-b.time);
  if(valid.length<12)return {count:0,candidates:[],status:"inconclusive",reason:"Too few reliable pose samples to identify complete squat cycles."};
  const raw=valid.map(r=>r.relativeHip);
  const range=Math.max(...raw)-Math.min(...raw);
  if(range<0.025)return {count:0,candidates:[],status:"inconclusive",reason:"Hip-motion signal was too small or unstable to distinguish squat cycles."};
  const values=raw.map((_,i)=>{
    const from=Math.max(0,i-1),to=Math.min(raw.length-1,i+1);
    let sum=0,n=0;for(let j=from;j<=to;j++){sum+=raw[j];n++;}
    return sum/n;
  });
  const sorted=[...values].sort((a,b)=>a-b);
  const baseline=sorted[Math.floor((sorted.length-1)*.15)];
  const depthThreshold=baseline+Math.max(.06,range*.34);
  const standingThreshold=baseline+Math.max(.035,range*.14);
  const interval=average(valid.slice(1).map((r,i)=>r.time-valid[i].time));
  const minCycleSeconds=Math.max(.85,interval*8);
  const candidates=[];
  let state="waiting_for_standing",startTime=null,bottomTime=null,bottomValue=-Infinity,bottomConfidence=0;
  let lastCompletion=-Infinity;
  for(let i=0;i<values.length;i++){
    const value=values[i],row=valid[i];
    if(state==="waiting_for_standing"){
      // A clip-start bottom or a sustained low position is deliberately ignored.
      if(value<=standingThreshold){state="standing";}
      continue;
    }
    if(state==="standing"){
      if(value>=depthThreshold){
        state="descending";startTime=row.time;bottomTime=row.time;bottomValue=value;bottomConfidence=row.confidence??0;
      }
      continue;
    }
    if(state==="descending"){
      if(value>bottomValue){bottomValue=value;bottomTime=row.time;bottomConfidence=row.confidence??0;}
      // A small upward fluctuation does not complete the cycle. Only a clear
      // return to the standing band closes it.
      if(value<=standingThreshold){
        const duration=row.time-startTime;
        const excursion=bottomValue-baseline;
        if(duration>=minCycleSeconds&&excursion>=Math.max(.06,range*.34)&&bottomTime>lastCompletion){
          candidates.push({bottomTime,confidence:bottomConfidence,prominence:excursion,boundaryStart:false,startTime,endTime:row.time});
          lastCompletion=row.time;
        }
        state="standing";startTime=null;bottomTime=null;bottomValue=-Infinity;bottomConfidence=0;
      }
    }
  }
  return candidates.length
    ?{count:candidates.length,candidates,status:"candidate",reason:candidates.length+" complete squat cycle(s) detected. Each count requires a descent to a meaningful bottom excursion and a return to the standing band. Clip-start bottom positions, pauses and repeated low-position frames are not counted. Review each timestamp against the source video."}
    :{count:0,candidates:[],status:"inconclusive",reason:"No complete squat cycle returned to the standing band after a meaningful descent. Clip-start positions and incomplete movements are not counted; review framing, occlusion and the skeleton overlay."};
}

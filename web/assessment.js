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
  if(valid.length<12)return {count:0,reps:[],status:"inconclusive",reason:"Not enough reliable pose samples to count repetitions. Try a clearer, fixed side-view recording."};
  const raw=valid.map(r=>r.relativeHip);
  const sorted=[...raw].sort((a,b)=>a-b);
  const low=sorted[Math.floor((sorted.length-1)*.10)];
  const high=sorted[Math.floor((sorted.length-1)*.90)];
  const range=high-low;
  if(range<.035)return {count:0,reps:[],status:"inconclusive",reason:"The hip movement signal is too small or unstable to identify complete repetitions."};

  // Median-like 5-sample moving average suppresses single-frame pose jitter.
  const values=raw.map((_,i)=>{
    const from=Math.max(0,i-2),to=Math.min(raw.length-1,i+2);
    const window=raw.slice(from,to+1).sort((a,b)=>a-b);
    return window[Math.floor(window.length/2)];
  });
  const interval=average(valid.slice(1).map((r,i)=>r.time-valid[i].time));
  const topThreshold=low+Math.max(.012,range*.18);
  const bottomThreshold=low+Math.max(.035,range*.43);
  const minDuration=Math.max(.65,interval*6);
  const reps=[];
  let armed=false,descending=false,startTime=null,bottomTime=null,bottomValue=-Infinity,bottomConfidence=0;
  for(let i=0;i<values.length;i++){
    const value=values[i],row=valid[i];
    if(!armed){
      // A stable high/standing position is required before a repetition can start.
      if(value<=topThreshold)armed=true;
      continue;
    }
    if(!descending){
      if(value>=bottomThreshold){
        descending=true;startTime=row.time;bottomTime=row.time;bottomValue=value;bottomConfidence=row.confidence??0;
      }
      continue;
    }
    if(value>bottomValue){bottomValue=value;bottomTime=row.time;bottomConfidence=row.confidence??0;}
    if(value<=topThreshold){
      const duration=row.time-startTime;
      const excursion=bottomValue-low;
      if(duration>=minDuration&&excursion>=range*.40){
        reps.push({rep:reps.length+1,startTime,bottomTime,endTime:row.time,confidence:bottomConfidence,prominence:excursion});
      }
      // Require a fresh standing position before another cycle can be counted.
      armed=true;descending=false;startTime=null;bottomTime=null;bottomValue=-Infinity;bottomConfidence=0;
    }
  }
  return reps.length
    ?{count:reps.length,reps,status:"detected",reason:reps.length+" complete repetition(s) detected. Each repetition includes a descent, a bottom position and a return to standing. Review the numbered timestamps against the video."}
    :{count:0,reps:[],status:"inconclusive",reason:"No complete repetition was detected. A count requires a visible descent, bottom position and return to standing. Check full-body visibility and the pose overlay."};
}

export const REQUIRED = { shoulder: 0.55, hip: 0.60, knee: 0.60, ankle: 0.55 };
export function average(values){return values.length?values.reduce((a,b)=>a+b,0)/values.length:0;}
export function selectSide(landmarks, preferredSide=null){
  const left=[11,23,25,27], right=[12,24,26,28];
  const score=ids=>average(ids.map(i=>Number(landmarks[i]?.visibility??0)));
  const side=preferredSide==="left"||preferredSide==="right"?preferredSide:(score(left)>=score(right)?"left":"right");
  const ids=side==="left"?left:right;
  const visibility=ids.map(i=>Number(landmarks[i]?.visibility??0));
  const valid=visibility.every((v,i)=>v>=Object.values(REQUIRED)[i]) && ids.every(i=>Number.isFinite(landmarks[i]?.x)&&Number.isFinite(landmarks[i]?.y));
  return {side,ids,visibility,confidence:average(visibility),valid};
}
export function jointAngle(a,b,c){
  if(!a||!b||!c)return null;
  const ab=[a.x-b.x,a.y-b.y],cb=[c.x-b.x,c.y-b.y],mag=Math.hypot(...ab)*Math.hypot(...cb);
  if(!Number.isFinite(mag)||mag<1e-8)return null;
  const dot=ab[0]*cb[0]+ab[1]*cb[1];
  return Math.round(Math.acos(Math.max(-1,Math.min(1,dot/mag)))*180/Math.PI);
}
export function classifyDepth(){return {status:"cannot_assess",reason:"The reference defines depth using the hip-crease apex and top of the patella. The current pose model estimates hip and knee joint centres, which are not those reference landmarks."};}
export function classifyBarPath(){return {status:"cannot_assess",reason:"The current browser prototype does not reliably detect the barbell and midfoot reference points."};}

/* Reject hip-motion cycles unless knee flexion also supports a squat-like pattern.
   This is a conservative movement-type gate, not a technique/depth verdict. */
export function validateSquatPattern(rows, rep){
  const valid=rows.filter(r=>r.valid&&Number.isFinite(r.time)&&Number.isFinite(r.kneeAngle));
  const checks=rep.reps.map(cycle=>{
    const window=valid.filter(r=>r.time>=cycle.startTime-.8&&r.time<=cycle.endTime);
    const bottom=window.reduce((best,r)=>!best||Math.abs(r.time-cycle.bottomTime)<Math.abs(best.time-cycle.bottomTime)?r:best,null);
    const topAngle=window.length?Math.max(...window.map(r=>r.kneeAngle)):null;
    const bottomAngle=bottom?.kneeAngle??null;
    const flexion=Number.isFinite(topAngle)&&Number.isFinite(bottomAngle)?topAngle-bottomAngle:null;
    return {...cycle,kneeAngle:bottomAngle,kneeFlexion: flexion, squatLike:Number.isFinite(bottomAngle)&&bottomAngle<=125&&Number.isFinite(flexion)&&flexion>=18};
  });
  const required=Math.ceil(checks.length*.75);
  const accepted=checks.filter(x=>x.squatLike);
  const supported=checks.length>0&&accepted.length>=required;
  return {supported,reps:supported?accepted:[],candidateCount:checks.length,acceptedCount:accepted.length,
    reason:supported
      ? accepted.length+" of "+checks.length+" detected cycles also showed a squat-like knee-flexion pattern. Review timestamps; this is not a technique verdict."
      : "This clip did not show a consistent squat-like knee-flexion pattern. SquatIQ detected general body movement, but will not label those cycles as squats. Upload a side-view video showing repeated squat descents and returns to standing."};
}

/* A cycle requires a standing phase, meaningful descent and return to standing. */
export function detectRepetitions(rows) {
  const valid=rows.filter(r=>r.valid&&Number.isFinite(r.relativeHip)&&Number.isFinite(r.time)).sort((a,b)=>a.time-b.time);
  if(valid.length<12)return {count:0,reps:[],status:"inconclusive",reason:"Not enough reliable pose samples to count repetitions. Try a clearer, fixed side-view recording."};
  const raw=valid.map(r=>r.relativeHip),sorted=[...raw].sort((a,b)=>a-b);
  const low=sorted[Math.floor((sorted.length-1)*.10)],high=sorted[Math.floor((sorted.length-1)*.90)],range=high-low;
  if(range<.035)return {count:0,reps:[],status:"inconclusive",reason:"The hip movement signal is too small or unstable to identify complete repetitions."};
  const values=raw.map((_,i)=>{const window=raw.slice(Math.max(0,i-2),Math.min(raw.length-1,i+2)+1).sort((a,b)=>a-b);return window[Math.floor(window.length/2)];});
  const interval=average(valid.slice(1).map((r,i)=>r.time-valid[i].time));
  const topThreshold=low+Math.max(.012,range*.18),bottomThreshold=low+Math.max(.035,range*.43),minDuration=Math.max(.65,interval*6);
  const reps=[];let armed=false,descending=false,startTime=null,bottomTime=null,bottomValue=-Infinity,bottomConfidence=0;
  for(let i=0;i<values.length;i++){
    const value=values[i],row=valid[i];
    if(!armed){if(value<=topThreshold)armed=true;continue;}
    if(!descending){if(value>=bottomThreshold){descending=true;startTime=row.time;bottomTime=row.time;bottomValue=value;bottomConfidence=row.confidence??0;}continue;}
    if(value>bottomValue){bottomValue=value;bottomTime=row.time;bottomConfidence=row.confidence??0;}
    if(value<=topThreshold){
      const duration=row.time-startTime,excursion=bottomValue-low;
      if(duration>=minDuration&&excursion>=range*.40)reps.push({rep:reps.length+1,startTime,bottomTime,endTime:row.time,confidence:bottomConfidence,prominence:excursion});
      armed=true;descending=false;startTime=null;bottomTime=null;bottomValue=-Infinity;bottomConfidence=0;
    }
  }
  return reps.length?{count:reps.length,reps,status:"detected",reason:reps.length+" movement cycle(s) detected. Squat-like knee flexion must also be verified before cycles are labelled as squats."}
    :{count:0,reps:[],status:"inconclusive",reason:"No complete movement cycle was detected. A count requires a visible descent, bottom position and return to standing."};
}

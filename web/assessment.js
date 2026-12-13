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
  return {status:"cannot_assess",reason:"The current browser prototype does not independently detect and track both the barbell centre and the midfoot reference point."};
}

/* The skill remains the source of criterion text, assessability and citations.
   Runtime measurements are passed separately; no generic model rule is substituted. */
export function skillCriterion(skill,id){
  return skill?.criteria?.find(item=>item.id===id)??null;
}
export function skillSourceLabel(skill,id){
  const item=skillCriterion(skill,id);
  return item?.source_pages?.length?"Reference page(s): "+item.source_pages.join(", "):"Reference source unavailable";
}
export function criterionEvidence(skill,id,observed={}){
  const item=skillCriterion(skill,id);
  if(!item)return {id,status:"cannot_assess",reason:"This criterion is not present in the loaded assessment skill.",source_pages:[]};
  const mode=item.assessability||"cannot_assess";
  if(mode==="side_view_informational_only"&&Number.isFinite(observed.torsoAngle2D))
    return {id,status:"informational_estimate",measurement:observed.torsoAngle2D,reason:item.rule||"Informational estimate only.",source_pages:item.source_pages||[]};
  return {id,status:"cannot_assess",reason:item.reason||item.rule||"The required evidence is unavailable for this view.",source_pages:item.source_pages||[]};
}
function median(values){
  const sorted=[...values].sort((a,b)=>a-b),mid=Math.floor(sorted.length/2);
  return sorted.length%2?sorted[mid]:(sorted[mid-1]+sorted[mid])/2;
}
function smoothSignal(values){
  return values.map((_,i)=>median(values.slice(Math.max(0,i-2),Math.min(values.length,i+3))));
}

/*
 * Candidate-bottom detector:
 * - uses the selected side's normalized hip trajectory;
 * - median filtering suppresses one-frame landmark spikes;
 * - adaptive prominence scales with the observed movement range;
 * - candidates need a meaningful return toward standing on BOTH sides;
 * - nearby peaks are merged, retaining the stronger one.
 * It deliberately reports candidates, not confirmed repetitions.
 */
export function detectRepetitions(rows){
  const valid=rows.filter(r=>r.valid&&Number.isFinite(r.relativeHip)&&Number.isFinite(r.time))
    .sort((a,b)=>a.time-b.time);
  if(valid.length<12)return {count:0,candidates:[],status:"inconclusive",reason:"Too few reliable pose samples to identify complete squat cycles."};
  const times=valid.map(r=>r.time),raw=valid.map(r=>r.relativeHip),values=smoothSignal(raw);
  const range=Math.max(...values)-Math.min(...values);
  if(range<0.035)return {count:0,candidates:[],status:"inconclusive",reason:"Hip movement range was too small to distinguish squat repetitions."};
  const duration=times[times.length-1]-times[0];
  const dt=median(times.slice(1).map((t,i)=>t-times[i]).filter(x=>x>0));
  const minProminence=Math.max(0.012,range*0.075);
  const minCycleGap=Math.max(0.42,dt*5);
  const searchWindow=Math.min(2.6,Math.max(0.85,duration*.20));
  const candidates=[];
  for(let i=2;i<values.length-2;i++){
    if(!(values[i]>=values[i-1]&&values[i]>values[i+1]))continue;
    const t=times[i];
    let leftMin=Infinity,rightMin=Infinity;
    for(let j=i-1;j>=0&&t-times[j]<=searchWindow;j--)leftMin=Math.min(leftMin,values[j]);
    for(let j=i+1;j<values.length&&times[j]-t<=searchWindow;j++)rightMin=Math.min(rightMin,values[j]);
    if(!Number.isFinite(leftMin)||!Number.isFinite(rightMin))continue;
    const prominence=Math.min(values[i]-leftMin,values[i]-rightMin);
    if(prominence<minProminence)continue;
    // Reject edge fragments where the clip does not show enough movement on both sides.
    const edgeGuard=Math.max(0.12,dt*2);
    if(t-times[0]<edgeGuard||times[times.length-1]-t<edgeGuard)continue;
    const candidate={bottomTime:t,confidence:valid[i].confidence??0,prominence};
    const previous=candidates[candidates.length-1];
    if(previous&&t-previous.bottomTime<minCycleGap){
      if(candidate.prominence>previous.prominence)candidates[candidates.length-1]=candidate;
    }else candidates.push(candidate);
  }
  const clean=candidates.map(({bottomTime,confidence})=>({bottomTime,confidence}));
  return clean.length
    ?{count:clean.length,candidates:clean,status:"candidate",reason:"Candidate bottom positions were identified from a smoothed hip trajectory with adaptive prominence and cycle separation. Verify each timestamp against the video; partial, very shallow or unusually fast repetitions may be missed."}
    :{count:0,candidates:[],status:"inconclusive",reason:"No complete squat cycles with sufficient movement before and after the bottom position were found. Check framing, tracking and clip boundaries."};
}

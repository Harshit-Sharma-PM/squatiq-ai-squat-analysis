export const REQUIRED = { shoulder: 0.55, hip: 0.60, knee: 0.60, ankle: 0.55 };
export function average(values){return values.length?values.reduce((a,b)=>a+b,0)/values.length:0;}
export function selectSide(landmarks){
  const left=[11,23,25,27], right=[12,24,26,28];
  const score=ids=>average(ids.map(i=>Number(landmarks[i]?.visibility??0)));
  const side=score(left)>=score(right)?"left":"right";
  const ids=side==="left"?left:right;
  const [shoulder,hip,knee,ankle]=ids;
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
export function detectRepetitions(rows){
  // Conservative candidate detector: requires a valid, continuous descent,
  // bottom-region observation and ascent. It deliberately avoids claiming a rep
  // from a single extreme frame or from low-confidence landmarks.
  const valid=rows.filter(r=>r.valid&&Number.isFinite(r.relativeHip));
  if(valid.length<8)return {count:0,candidates:[],status:"inconclusive",reason:"Too few reliable pose samples to confirm a complete movement cycle."};
  const values=valid.map(r=>r.relativeHip);
  const low=Math.min(...values), high=Math.max(...values);
  if(high-low<0.16)return {count:0,candidates:[],status:"inconclusive",reason:"Hip movement range was too small to establish a complete squat cycle."};
  let state="top", bottom=null, candidates=[];
  for(let i=1;i<valid.length;i++){
    const r=valid[i], prev=valid[i-1];
    if(r.time-prev.time>0.85){state="top";bottom=null;continue;}
    if(state==="top" && r.relativeHip>low+0.58*(high-low))state="descending";
    else if(state==="descending" && r.relativeHip>=low+0.78*(high-low)){state="bottom";bottom=r;}
    else if(state==="bottom" && r.relativeHip<low+0.48*(high-low)){
      candidates.push({bottomTime:bottom.time,confidence:Math.min(bottom.confidence,r.confidence)});
      state="top";bottom=null;
    }
  }
  return candidates.length?{count:candidates.length,candidates,status:"candidate",reason:"Candidate cycles are based on image-space hip movement and require visual confirmation."}:{count:0,candidates,status:"inconclusive",reason:"No complete down–bottom–up cycle was confidently observed."};
}

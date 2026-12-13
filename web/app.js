import { renderCoachFeedback } from "./llm-feedback.js";
import { FilesetResolver, PoseLandmarker } from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/+esm";
import { average, selectSide, jointAngle, detectRepetitions, validateSquatPattern, classifyDepth, classifyBarPath } from "./assessment.js";

const $=id=>document.getElementById(id);
const input=$("videoInput"),video=$("video"),canvas=$("overlay"),ctx=canvas.getContext("2d"),stage=$("stage");
const analyzeBtn=$("analyzeBtn"),resetBtn=$("resetBtn");
let videoUrl=null,landmarker=null,busy=false,rows=[],lastDrawn=-1,skill=null,selectedPerson=null;
const skillReady=fetch("./skill.json").then(r=>{if(!r.ok)throw new Error("Assessment skill unavailable");return r.json();}).then(data=>{skill=data;return data;});
function sourceLabel(id){const c=skill?.criteria?.find(x=>x.id===id);return c?"Reference page(s): "+c.source_pages.join(", "):"Reference source unavailable";}

const CONNECTIONS=[[11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],[23,24],[23,25],[25,27],[24,26],[26,28],[27,29],[29,31],[28,30],[30,32]];
function status(s){$("statusLine").textContent=s;}
function clock(t){return String(Math.floor(t/60)).padStart(2,"0")+":"+String(Math.floor(t%60)).padStart(2,"0");}
function clockExact(t){const safe=Math.max(0,Number(t)||0),minutes=Math.floor(safe/60),seconds=(safe-minutes*60).toFixed(1).padStart(4,"0");return String(minutes).padStart(2,"0")+":"+seconds;}
function timeout(p,ms,label){let timer;return Promise.race([p,new Promise((_,rej)=>timer=setTimeout(()=>rej(new Error(label+" timed out.")),ms))]).finally(()=>clearTimeout(timer));}
async function loadModel(){
 if(landmarker)return landmarker;
 status("Loading pose runtime…");
 const vision=await timeout(FilesetResolver.forVisionTasks("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm"),30000,"Pose runtime download");
 status("Downloading pose model…");
 const response=await timeout(fetch("https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task",{mode:"cors",cache:"force-cache"}),45000,"Pose model download");
 if(!response.ok)throw new Error("Pose model server returned HTTP "+response.status);
 const bytes=new Uint8Array(await response.arrayBuffer());
 if(bytes.byteLength<100000)throw new Error("Pose model download was incomplete.");
 status("Initialising pose detection…");
 landmarker=await timeout(PoseLandmarker.createFromOptions(vision,{baseOptions:{modelAssetBuffer:bytes,delegate:"CPU"},runningMode:"VIDEO",numPoses:1,minPoseDetectionConfidence:.50,minPosePresenceConfidence:.50,minTrackingConfidence:.50}),45000,"Pose model initialisation");
 return landmarker;
}
function drawRow(row){
 if(!row||!video.videoWidth)return;
 const w=video.videoWidth,h=video.videoHeight,sw=stage.clientWidth,sh=stage.clientHeight,scale=Math.min(sw/w,sh/h),dw=w*scale,dh=h*scale;
 canvas.width=w;canvas.height=h;canvas.style.width=dw+"px";canvas.style.height=dh+"px";
 canvas.style.left=((sw-dw)/2)+"px";canvas.style.top=((sh-dh)/2)+"px";
 ctx.clearRect(0,0,w,h);
 if(!row.valid)return;
 const pts=row.landmarks;ctx.lineWidth=Math.max(2,w/420);ctx.strokeStyle="#b7f36b";ctx.fillStyle="#efffdc";
 for(const [a,b] of CONNECTIONS){const p=pts[a],q=pts[b];if((p.visibility??0)>.55&&(q.visibility??0)>.55){ctx.beginPath();ctx.moveTo(p.x*w,p.y*h);ctx.lineTo(q.x*w,q.y*h);ctx.stroke();}}
 for(const id of row.ids){const p=pts[id];ctx.beginPath();ctx.arc(p.x*w,p.y*h,Math.max(3,w/220),0,Math.PI*2);ctx.fill();}
 lastDrawn=row.time;
}
function drawAtCurrentTime(){
 if(!rows.length)return;
 let best=null,delta=Infinity;
 for(const r of rows){const d=Math.abs(r.time-video.currentTime);if(d<delta){delta=d;best=r;}}
 drawRow(delta<=.55?best:null);
}
function personSignature(landmarks){
 const ids=[11,12,23,24],pts=ids.map(i=>landmarks[i]).filter(p=>p&&(p.visibility??0)>.45);
 if(pts.length<3)return null;
 const xs=pts.map(p=>p.x),ys=pts.map(p=>p.y);
 const shoulderY=(landmarks[11].y+landmarks[12].y)/2,hipY=(landmarks[23].y+landmarks[24].y)/2;
 const shoulderX=(landmarks[11].x+landmarks[12].x)/2,hipX=(landmarks[23].x+landmarks[24].x)/2;
 const scale=Math.max(.04,Math.hypot(shoulderX-hipX,shoulderY-hipY));
 return {x:(Math.min(...xs)+Math.max(...xs))/2,y:(Math.min(...ys)+Math.max(...ys))/2,scale,torsoX:(shoulderX+hipX)/2,torsoY:(shoulderY+hipY)/2};
}
function poseBox(landmarks){
 const visible=landmarks.map((p,i)=>({p,i})).filter(({p,i})=>p&&(p.visibility??0)>.45&&[11,12,23,24,25,26,27,28].includes(i));
 if(visible.length<6)return null;
 const xs=visible.map(x=>x.p.x),ys=visible.map(x=>x.p.y);
 const left=Math.max(0,Math.min(...xs)),right=Math.min(1,Math.max(...xs));
 const top=Math.max(0,Math.min(...ys)),bottom=Math.min(1,Math.max(...ys));
 const area=(right-left)*(bottom-top);
 if(area<.012)return null;
 return {left,right,top,bottom,area};
}
function boxIoU(a,b){
 const w=Math.max(0,Math.min(a.right,b.right)-Math.max(a.left,b.left));
 const h=Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top));
 const intersection=w*h,union=a.area+b.area-intersection;
 return union>0?intersection/union:0;
}
function uniquePoseCandidates(poses){
 const ranked=poses.map((landmarks,index)=>({landmarks,index,box:poseBox(landmarks),signature:personSignature(landmarks)})).filter(x=>x.box&&x.signature).sort((a,b)=>b.box.area-a.box.area);
 const unique=[];
 for(const candidate of ranked){if(unique.some(existing=>boxIoU(existing.box,candidate.box)>.52))continue;unique.push(candidate);}
 return unique;
}
function chooseDominantCandidate(candidates){
 if(candidates.length===1)return 0;
 const largest=candidates[0]?.box.area||0,second=candidates[1]?.box.area||0;
 return largest>0&&largest/Math.max(second,.0001)>=1.85?0:null;
}
function drawCandidates(poses){
 const w=video.videoWidth,h=video.videoHeight,sw=stage.clientWidth,sh=stage.clientHeight,scale=Math.min(sw/w,sh/h),dw=w*scale,dh=h*scale;
 canvas.width=w;canvas.height=h;canvas.style.width=dw+"px";canvas.style.height=dh+"px";canvas.style.left=((sw-dw)/2)+"px";canvas.style.top=((sh-dh)/2)+"px";
 ctx.clearRect(0,0,w,h);
 poses.forEach((landmarks,i)=>{
  const color=["#b7f36b","#65d8ff","#ffca68","#d9a0ff","#ff8d8d"][i%5];
  ctx.strokeStyle=color;ctx.fillStyle=color;ctx.lineWidth=Math.max(3,w/300);
  for(const [a,b] of CONNECTIONS){const p=landmarks[a],q=landmarks[b];if(p&&q&&(p.visibility??0)>.4&&(q.visibility??0)>.4){ctx.beginPath();ctx.moveTo(p.x*w,p.y*h);ctx.lineTo(q.x*w,q.y*h);ctx.stroke();}}
  const visible=landmarks.filter(p=>p&&(p.visibility??0)>.4);
  if(visible.length){
   const xs=visible.map(p=>p.x*w),ys=visible.map(p=>p.y*h),pad=Math.max(8,w*.012);
   const x=Math.max(0,Math.min(...xs)-pad),y=Math.max(0,Math.min(...ys)-pad),right=Math.min(w,Math.max(...xs)+pad),bottom=Math.min(h,Math.max(...ys)+pad);
   ctx.lineWidth=Math.max(2,w/500);ctx.strokeRect(x,y,right-x,bottom-y);
   const label="PERSON "+(i+1);ctx.font="bold "+Math.max(15,w/42)+"px sans-serif";
   const tw=ctx.measureText(label).width+18,th=Math.max(26,w/32),ly=Math.max(0,y-th);
   ctx.fillStyle=color;ctx.fillRect(x,ly,tw,th);ctx.fillStyle="#101512";ctx.fillText(label,x+9,ly+th*.7);
  }
 });
}
function choosePerson(poses,title="More than one person detected",help="The numbered outlines on the video match the choices below. Select the person performing the squat.",forceConfirm=false){
 if(poses.length===1&&!forceConfirm)return 0;
 drawCandidates(poses);
 const picker=$("personPicker");picker.hidden=false;
 picker.innerHTML='<div class="picker-title">'+title+'</div><div class="picker-options">'+poses.map((landmarks,i)=>{const s=personSignature(landmarks);const place=s?(s.x<.38?"left":s.x>.62?"right":"centre"):"position unclear";return '<button type="button" class="button secondary person-choice" data-person="'+i+'">Person '+(i+1)+' · '+place+'</button>';}).join("")+'<button type="button" class="button secondary person-choice" data-cancel="true">Cancel analysis</button></div><p class="picker-help">'+help+' The coloured outline and PERSON label identify each choice. The app will not switch people silently.</p>';
 return new Promise(resolve=>{
  picker.querySelectorAll("[data-person]").forEach(btn=>btn.addEventListener("click",()=>{picker.hidden=true;resolve(Number(btn.dataset.person));},{once:true}));
  picker.querySelector("[data-cancel]")?.addEventListener("click",()=>{picker.hidden=true;resolve(null);},{once:true});
 });
}
function matchPerson(poses,reference){
 const candidates=poses.map((landmarks,index)=>({index,signature:personSignature(landmarks),box:poseBox(landmarks)})).filter(x=>x.signature&&x.box);
 if(!candidates.length)return null;
 // Single-pose mode: accept the sole full-body candidate as the target even as posture changes.
 if(candidates.length===1)return candidates[0];
 // Preserve identity using horizontal position and body scale. Torso height changes
 // substantially during a squat, so it must not dominate identity matching.
 const scored=candidates.map(c=>{
  const a=c.signature,b=reference;
  const dx=Math.abs(a.torsoX-b.torsoX);
  const dy=Math.abs(a.torsoY-b.torsoY);
  const ratio=a.scale/b.scale;
  const scalePenalty=Math.abs(Math.log(ratio));
  return {...c,score:dx*1.7+dy*.25+scalePenalty*.10,dx,dy,ratio};
 }).filter(c=>c.dx<.32&&c.dy<.62&&c.ratio>.30&&c.ratio<3.2)
   .sort((a,b)=>a.score-b.score);
 if(!scored.length)return null;
 // Do not repeatedly prompt the user when detections overlap or confidence is close.
 // The caller skips an ambiguous frame rather than switching identities.
 if(scored.length>1&&scored[1].score-scored[0].score<.018)return null;
 return scored[0];
}
function frameRow(landmarks,time,lockedSide=null){
 const picked=selectSide(landmarks,lockedSide),[shoulder,hip,knee,ankle]=picked.ids;
 const pts=[landmarks[shoulder],landmarks[hip],landmarks[knee],landmarks[ankle]];
 const span=pts[3].y-pts[0].y;
 const relativeHip=Math.abs(span)>.08?(pts[1].y-pts[0].y)/span:null;
 return {time,side:picked.side,ids:picked.ids,confidence:picked.confidence,valid:picked.valid,relativeHip,landmarks:landmarks.map(p=>({x:p.x,y:p.y,visibility:p.visibility??0})),kneeAngle:picked.valid?jointAngle(pts[1],pts[2],pts[3]):null};
}
function findings(){
 const detected=detectRepetitions(rows);
 const squatCheck=validateSquatPattern(rows,detected);
 const rep=squatCheck.supported
  ? {...detected,reps:squatCheck.reps,count:squatCheck.reps.length,reason:squatCheck.reason}
  : {count:0,reps:[],status:detected.count?"unsupported":"inconclusive",reason:detected.count?squatCheck.reason:detected.reason};
 const valid=rows.filter(r=>r.valid);
 const angles=valid.map(r=>r.kneeAngle).filter(Number.isFinite);
 const avg=average(valid.map(r=>r.confidence));
 $("repCount").innerHTML=rep.count+'<small> verified squat-like cycles</small>'; $("repRing").textContent=rep.count;
 $("kneeAngle").innerHTML=angles.length?Math.min(...angles)+'<small>°</small>':'—<small>°</small>';
 $("visibility").innerHTML=valid.length?Math.round(avg*100)+'<small>%</small>':'—<small>%</small>';
 const criteria=id=>skill?.criteria?.find(x=>x.id===id);
 const items=[
  ["Overall assessment","EVIDENCE ONLY","Experimental movement evidence only. No reference-based technique verdict is issued when the required landmarks or measurements are unavailable."],
  ["Tracking quality",valid.length>=rows.length*.9?"GOOD":valid.length>=rows.length*.6?"PARTIAL":"LOW",valid.length+" of "+rows.length+" retained pose rows passed hip, knee, ankle and shoulder visibility checks. Frames skipped because the lifter could not be matched are excluded from this denominator."],
  ["Complete repetitions",rep.status==="detected"?rep.count+" REPS · REVIEW":rep.status.toUpperCase(),rep.reason],
  ["Squat depth","CANNOT ASSESS",criteria("SQ001")?.reason||"Required anatomical landmarks are unavailable.","SQ001"],
  ["Bar path","CANNOT ASSESS",criteria("SQ003")?.rule||"Barbell and midfoot are not independently tracked.","SQ003"],
  ["Knee angle","2D ESTIMATE",angles.length?"Lowest observed side-view estimate across all sampled frames: "+Math.min(...angles)+"°. Experimental only; not a document-defined pass/fail criterion.":"No reliable knee-angle estimate was available."],
  ["Torso inclination","2D ESTIMATE ONLY","A shoulder-to-hip inclination estimate is available per each repetition where landmarks are visible. The reference supplies no numeric pass/fail threshold.","SQ002"]
 ];
 ["SQ004","SQ005","SQ006","SQ007","SQ008","SQ009"].forEach(id=>{
  const x=criteria(id);if(x)items.push([x.name,"CANNOT ASSESS",x.rule||x.reason||"Required evidence is unavailable.",id]);
 });
 const repEvidence=rep.reps.map((candidate,i)=>{
  const nearest=valid.reduce((best,row)=>!best||Math.abs(row.time-candidate.bottomTime)<Math.abs(best.time-candidate.bottomTime)?row:best,null);
  const pts=nearest?.landmarks||[];
  const shoulder=pts[nearest?.ids?.[0]],hip=pts[nearest?.ids?.[1]];
  const torsoAngle=shoulder&&hip?Math.round(Math.atan2(Math.abs(shoulder.x-hip.x),Math.max(.0001,Math.abs(shoulder.y-hip.y)))*180/Math.PI):null;
  return {rep:i+1,bottomTime:candidate.bottomTime,boundaryStart:Boolean(candidate.boundaryStart),kneeAngle:nearest?.kneeAngle??null,torsoAngle2D:torsoAngle,confidence:candidate.confidence,depthStatus:"cannot_assess",barPathStatus:"cannot_assess",torsoStatus:torsoAngle===null?"cannot_assess":"informational_2d_estimate"};
 });
 if(repEvidence.length){
  items.push(["Detected repetitions","REVIEW",repEvidence.map(x=>"Rep "+x.rep+": bottom at "+clockExact(x.bottomTime)).join(" · ")+" — review each complete cycle timestamp against the source video."]);
  repEvidence.forEach(x=>{
   const angleText=Number.isFinite(x.kneeAngle)?x.kneeAngle+"° (2D estimate)":"unavailable";
   const torsoText=Number.isFinite(x.torsoAngle2D)?x.torsoAngle2D+"° from vertical (2D estimate; no pass/fail threshold)":"unavailable";
   items.push(["Rep "+x.rep+" · Squat depth","CANNOT ASSESS","At "+clockExact(x.bottomTime)+": the required hip-crease apex and top of the patella are not identified by the current pose model.","SQ001"]);
   items.push(["Rep "+x.rep+" · Bar path","CANNOT ASSESS","At "+clock(x.bottomTime)+": the barbell and midfoot reference points are not independently tracked, so bar-over-midfoot cannot be checked.","SQ003"]);
   items.push(["Rep "+x.rep+" · Torso inclination","2D ESTIMATE ONLY","At "+clock(x.bottomTime)+": shoulder-to-hip inclination is approximately "+torsoText+". The reference provides no numeric pass/fail threshold for this angle.","SQ002"]);
   items.push(["Rep "+x.rep+" · Knee angle","2D ESTIMATE", "At "+clock(x.bottomTime)+": knee angle is "+angleText+". This is an image-space estimate, not a document-defined pass/fail criterion."]);
  });
 }
 $("findings").innerHTML=items.map(([t,tag,p,id])=>'<article class="finding"><div class="finding-top"><span class="finding-title">'+t+'</span><span class="finding-tag">'+tag+'</span></div><p>'+p+'</p>'+(id?'<small class="source-note">'+sourceLabel(id)+'</small>':'')+'</article>').join("");
 renderCoachFeedback({
  repCount:rep.count,repetitionStatus:rep.status,repetitionNote:rep.reason,
  minKneeAngle:angles.length?Math.min(...angles):null,confidence:avg,
  validFrames:valid.length,totalFrames:rows.length,
  findings:items.slice(0,14).map(([name,status,evidence])=>({name,status,evidence})),
  repetitions:repEvidence
 });
 $("poseStatus").textContent="ANALYSIS COMPLETE";
}
async function analyze(){
 if(busy)return;busy=true;analyzeBtn.disabled=true;resetBtn.disabled=true;rows=[];
 $("progressTrack").hidden=false;$("progressBar").style.width="0%";
 try{
  await skillReady;
  const model=await loadModel();video.pause();
  if(video.readyState<2)await timeout(new Promise((res,rej)=>{video.addEventListener("loadeddata",res,{once:true});video.addEventListener("error",()=>rej(new Error("Browser could not decode this video.")),{once:true});}),15000,"Video decoding");
  const duration=video.duration;if(!Number.isFinite(duration)||duration<=0)throw new Error("Video duration could not be read.");
  if(duration>45)throw new Error("For this beta, videos must be 45 seconds or shorter. Trim the clip and retry.");
  const fps=10,step=1/fps,total=Math.ceil(duration*fps),ac=document.createElement("canvas"),ax=ac.getContext("2d");
  const scale=Math.min(1,640/Math.max(video.videoWidth,video.videoHeight));ac.width=Math.round(video.videoWidth*scale);ac.height=Math.round(video.videoHeight*scale);
  if(!ac.width||!ac.height)throw new Error("Video dimensions are unavailable.");
  let frame=0,lastTimestamp=0,identity=null,targetIndex=null,missedFrames=0,lockedSide=null;
  for(let t=0;t<duration;t+=step){
   if(Math.abs(video.currentTime-t)>.02)await timeout(new Promise((res,rej)=>{const done=()=>res();video.addEventListener("seeked",done,{once:true});video.currentTime=t;}),10000,"Video seek");
   ax.drawImage(video,0,0,ac.width,ac.height);
   const timestamp=Math.max(performance.now(),lastTimestamp+1);lastTimestamp=timestamp;
   const detection=model.detectForVideo(ac,timestamp),rawPoses=detection.landmarks||[],candidates=uniquePoseCandidates(rawPoses),poses=candidates.map(x=>x.landmarks);
   if(frame===0){
    if(!poses.length)throw new Error("No complete person was detected in the first sampled frame. Choose a clip where the lifter's torso, hips and legs are visible.");
    const dominant=chooseDominantCandidate(candidates);
    targetIndex=dominant===null?await choosePerson(poses,"Select the lifter","The app found multiple distinct people. Coloured outlines identify each candidate; choose the person performing the barbell squat."):dominant;
    if(targetIndex===null)throw new Error("Analysis cancelled during lifter selection.");
    identity=personSignature(poses[targetIndex]);
    lockedSide=selectSide(poses[targetIndex]).side;
    if(!identity)throw new Error("The selected person does not have enough visible shoulder and hip landmarks. Choose a clearer frame.");
   }else if(poses.length){
    const match=matchPerson(poses,identity);
    if(!match){
     // Never ask for a new identity mid-video. A temporary ambiguous detection
     // is safer to skip than to risk analysing a bystander.
     missedFrames++;
     status("Original lifter not confidently matched at "+clock(t)+" · skipping frame "+missedFrames+"/10…");
     frame++;$("progressBar").style.width=Math.round(frame/total*100)+"%";$("frameClock").textContent=clock(t);
     if(missedFrames>12)throw new Error("Pose detection was unavailable for more than 1.2 seconds near "+clock(t)+". Try a brighter, unobstructed side view.");
     await new Promise(r=>setTimeout(r,0));
     continue;
    }
    targetIndex=match.index;
    // Smooth identity reference so a single noisy pose cannot pull tracking
    // toward a background person.
    identity={
     x:match.signature.x*.25+identity.x*.75,
     y:match.signature.y*.25+identity.y*.75,
     scale:match.signature.scale*.25+identity.scale*.75,
     torsoX:match.signature.torsoX*.25+identity.torsoX*.75,
     torsoY:match.signature.torsoY*.25+identity.torsoY*.75
    };
    missedFrames=0;
   }else{
    missedFrames++;
    if(missedFrames>12)throw new Error("Pose detection was unavailable for more than 1.2 seconds near "+clock(t)+". Try a brighter, unobstructed side view.");
    frame++;$("progressBar").style.width=Math.round(frame/total*100)+"%";$("frameClock").textContent=clock(t);
    status("Lifter temporarily not visible at "+clock(t)+" · skipping sample "+missedFrames+"/3…");
    await new Promise(r=>setTimeout(r,0));
    continue;
   }
   if(poses[targetIndex])rows.push(frameRow(poses[targetIndex],t,lockedSide));
   frame++;$("progressBar").style.width=Math.round(frame/total*100)+"%";$("frameClock").textContent=clock(t);
   status("Tracking selected lifter · analysing "+frame+" of "+total+" sampled frames…");
   await new Promise(r=>setTimeout(r,0));
  }
  $("personPicker").hidden=true;
  findings();video.currentTime=0;drawAtCurrentTime();
  status(rep.status==="unsupported"?"Analysis complete, but this clip was not classified as a squat. Try a clear side-view squat recording.":"Analysis complete. Review detected cycle timestamps against your video. No reference-based pass/fail verdict is issued where required landmarks are unavailable.");
 }catch(e){console.error(e);status("Analysis could not finish: "+e.message);}
 finally{busy=false;analyzeBtn.disabled=false;resetBtn.disabled=false;}
}
function clearVideo(){
 if(busy)return;
 video.pause();if(videoUrl)URL.revokeObjectURL(videoUrl);videoUrl=null;video.removeAttribute("src");video.load();input.value="";rows=[];
 $("personPicker").hidden=true;stage.classList.remove("has-video");$("stageHud").hidden=true;$("fileName").textContent="No video selected";
 ctx.clearRect(0,0,canvas.width,canvas.height);$("progressTrack").hidden=true;$("progressBar").style.width="0%";$("frameClock").textContent="00:00";$("poseStatus").textContent="POSE DETECTION READY";
 $("repCount").innerHTML="—<small> complete squat cycles</small>";$("repRing").textContent="0";$("kneeAngle").innerHTML="—<small>°</small>";$("visibility").innerHTML="—<small>%</small>";
 $("findings").innerHTML='<div class="finding-placeholder"><span>✳</span><p>Choose a video to begin a new analysis.</p></div>';
 analyzeBtn.disabled=true;resetBtn.disabled=true;status("Video removed. Choose another video to start a new analysis.");
}
function loadFile(file){
 if(!file)return;if(!file.type.startsWith("video/")){status("Choose an MP4, MOV or WebM video.");return;}
 if(videoUrl)URL.revokeObjectURL(videoUrl);$("personPicker").hidden=true;videoUrl=URL.createObjectURL(file);video.src=videoUrl;video.load();rows=[];ctx.clearRect(0,0,canvas.width,canvas.height);
 $("repCount").innerHTML="—<small> detected cycles</small>";$("repRing").textContent="0";$("kneeAngle").innerHTML="—<small>°</small>";$("visibility").innerHTML="—<small>%</small>";$("progressTrack").hidden=true;$("progressBar").style.width="0%";
 $("findings").innerHTML='<div class="finding-placeholder"><span>✳</span><p>New video selected. Analyse it to generate fresh results.</p></div>';
 $("fileName").textContent=file.name;stage.classList.add("has-video");$("stageHud").hidden=false;analyzeBtn.disabled=false;resetBtn.disabled=false;rows=[];
 $("findings").innerHTML='<div class="finding-placeholder"><span>✳</span><p>Ready to analyse. Select “Analyze movement” to begin.</p></div>';
 status("Video selected. Up to 45 seconds. This beta is optimized for one lifter; keep the full body visible in a fixed side view.");
}
input.addEventListener("change",()=>loadFile(input.files?.[0]));
["dragenter","dragover"].forEach(t=>stage.addEventListener(t,e=>{e.preventDefault();stage.classList.add("drag-over");}));
["dragleave","drop"].forEach(t=>stage.addEventListener(t,e=>{e.preventDefault();stage.classList.remove("drag-over");}));
stage.addEventListener("drop",e=>loadFile(e.dataTransfer?.files?.[0]));
analyzeBtn.addEventListener("click",analyze);
video.addEventListener("timeupdate",drawAtCurrentTime);video.addEventListener("seeked",drawAtCurrentTime);
window.addEventListener("resize",drawAtCurrentTime);
resetBtn.addEventListener("click",clearVideo);
window.addEventListener("beforeunload",()=>{if(videoUrl)URL.revokeObjectURL(videoUrl);});
skillReady.catch(e=>{console.warn("Assessment skill could not load",e);status("Assessment skill could not load. Reload before analysing.");});

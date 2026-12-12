import { FilesetResolver, PoseLandmarker, DrawingUtils } from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/+esm";

const $ = (id) => document.getElementById(id);
const input = $("videoInput"), video = $("video"), canvas = $("overlay"), ctx = canvas.getContext("2d");
const stage = $("stage"), analyzeBtn = $("analyzeBtn"), resetBtn = $("resetBtn");
let videoUrl = null, landmarker = null, busy = false, results = [], lastLandmarks = null;

const CONNECTIONS = [
  [11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],[23,24],
  [23,25],[25,27],[24,26],[26,28],[27,29],[29,31],[28,30],[30,32]
];

function setStatus(message){ $("statusLine").textContent = message; }
function formatTime(seconds){const m=Math.floor(seconds/60),s=Math.floor(seconds%60);return String(m).padStart(2,"0")+":"+String(s).padStart(2,"0");}
function angle(a,b,c){
  const ab=[a.x-b.x,a.y-b.y], cb=[c.x-b.x,c.y-b.y];
  const dot=ab[0]*cb[0]+ab[1]*cb[1], mag=Math.hypot(...ab)*Math.hypot(...cb);
  return mag ? Math.round(Math.acos(Math.max(-1,Math.min(1,dot/mag)))*180/Math.PI) : null;
}
function averageVisibility(points){return points.reduce((s,p)=>s+(p.visibility??0),0)/points.length;}
function updateMetrics(){
  const reps=results.filter(r=>r.repBottom).length;
  const angles=results.map(r=>r.kneeAngle).filter(Number.isFinite);
  const vis=results.map(r=>r.visibility).filter(Number.isFinite);
  $("repCount").innerHTML = results.length ? reps+'<small> reps</small>' : '—<small> reps</small>';
  $("repRing").textContent=reps;
  $("kneeAngle").innerHTML=angles.length?Math.min(...angles)+'<small>°</small>':'—<small>°</small>';
  $("visibility").innerHTML=vis.length?Math.round(vis.reduce((a,b)=>a+b,0)/vis.length*100)+'<small>%</small>':'—<small>%</small>';
}
function renderFindings(){
  const angles=results.map(r=>r.kneeAngle).filter(Number.isFinite);
  const vis=results.map(r=>r.visibility).filter(Number.isFinite);
  const reps=results.filter(r=>r.repBottom).length;
  const items=[];
  if(!results.length){$("findings").innerHTML='<div class="finding-placeholder"><span>✳</span><p>No analysable pose frames were detected. Try a brighter, unobstructed side view.</p></div>';return;}
  if(vis.length && vis.reduce((a,b)=>a+b,0)/vis.length<.72) items.push(["Improve camera visibility","RECORDING","Some body landmarks were difficult to detect. Keep your full body in frame with clear lighting."]);
  else items.push(["Pose landmarks detected","OBSERVED","The model identified body landmarks in the analysed frames. This confirms visibility, not movement quality."]);
  if(angles.length) items.push(["Knee-angle estimate", "2D ESTIMATE", "The smallest detected knee angle was "+Math.min(...angles)+"°. SquatIQ uses the more visible side of the body in each frame; perspective and landmark placement can still materially affect this estimate."]);
  if(reps===0) items.push(["Rep count inconclusive","REVIEW","No complete down-and-up cycle was confidently counted. Check that the full hip and knee movement is visible."]);
  else items.push(["Movement cycles detected","COUNT ONLY",reps+" candidate squat cycle(s) were detected from hip landmark movement. Review the video to confirm each repetition."]);
  $("findings").innerHTML=items.map(([t,tag,p])=>'<article class="finding"><div class="finding-top"><span class="finding-title">'+t+'</span><span class="finding-tag">'+tag+'</span></div><p>'+p+'</p></article>').join("");
}
async function withTimeout(promise, ms, label){
  let timer;
  try{
    return await Promise.race([
      promise,
      new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error(label+" timed out after "+Math.round(ms/1000)+" seconds.")),ms);})
    ]);
  }finally{clearTimeout(timer);}
}
async function loadModel(){
  if(landmarker)return landmarker;
  setStatus("Loading pose runtime…");
  let vision, lastError;
  const wasmSources=[
    "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm",
    "https://unpkg.com/@mediapipe/tasks-vision@0.10.14/wasm"
  ];
  for(const source of wasmSources){
    try{
      vision=await withTimeout(FilesetResolver.forVisionTasks(source),25000,"Pose runtime download");
      break;
    }catch(error){lastError=error;console.warn("Pose runtime source failed:",source,error);}
  }
  if(!vision)throw new Error("Could not load the pose runtime. Check your internet connection, disable content-blocking extensions for this site, and refresh. Details: "+(lastError?.message||"CDN unavailable"));
  setStatus("Downloading pose model…");
  const controller=new AbortController();
  const abortTimer=setTimeout(()=>controller.abort(),45000);
  let modelBytes;
  try{
    const response=await fetch("https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task",{mode:"cors",signal:controller.signal,cache:"force-cache"});
    if(!response.ok)throw new Error("Model server returned HTTP "+response.status);
    modelBytes=new Uint8Array(await response.arrayBuffer());
    if(modelBytes.byteLength<100000)throw new Error("Downloaded pose model appears incomplete.");
  }catch(error){
    throw new Error(error.name==="AbortError"?"Pose model download timed out. Check your connection and try again.":"Could not download the pose model: "+error.message);
  }finally{clearTimeout(abortTimer);}
  setStatus("Initialising pose detection (CPU-compatible mode)…");
  const options={baseOptions:{modelAssetBuffer:modelBytes,delegate:"CPU"},runningMode:"VIDEO",numPoses:1,minPoseDetectionConfidence:.45,minPosePresenceConfidence:.45,minTrackingConfidence:.45};
  try{
    landmarker=await withTimeout(PoseLandmarker.createFromOptions(vision,options),45000,"Pose model initialisation");
  }catch(error){
    throw new Error("Pose model could not initialise in this browser. Refresh the page and try again. Details: "+error.message);
  }
  setStatus("Pose detection ready. Analysing video…");
  return landmarker;
}
function drawPose(landmarks){
  const w=video.videoWidth,h=video.videoHeight;
  const stageW=stage.clientWidth,stageH=stage.clientHeight,scale=Math.min(stageW/w,stageH/h);
  const drawW=w*scale,drawH=h*scale;
  canvas.width=w;canvas.height=h;
  canvas.style.width=drawW+"px";canvas.style.height=drawH+"px";
  canvas.style.left=((stageW-drawW)/2)+"px";canvas.style.top=((stageH-drawH)/2)+"px";
  lastLandmarks=landmarks;
  ctx.clearRect(0,0,w,h);
  ctx.lineWidth=Math.max(2,w/420);ctx.strokeStyle="#b7f36b";ctx.fillStyle="#efffdc";
  for(const [a,b] of CONNECTIONS){const p=landmarks[a],q=landmarks[b];if((p.visibility??0)>.35&&(q.visibility??0)>.35){ctx.beginPath();ctx.moveTo(p.x*w,p.y*h);ctx.lineTo(q.x*w,q.y*h);ctx.stroke();}}
  landmarks.forEach(p=>{if((p.visibility??0)>.4){ctx.beginPath();ctx.arc(p.x*w,p.y*h,Math.max(2,w/240),0,Math.PI*2);ctx.fill();}});
}
function analyzeFrame(landmarks,time){
  // A side-view recording often hides the far side. Use the more visible
  // shoulder/hip/knee/ankle chain instead of averaging both sides.
  const leftIds=[11,23,25,27],rightIds=[12,24,26,28];
  const leftVisibility=averageVisibility(leftIds.map(i=>landmarks[i]));
  const rightVisibility=averageVisibility(rightIds.map(i=>landmarks[i]));
  const side=leftVisibility>=rightVisibility?"left":"right";
  const ids=side==="left"?leftIds:rightIds;
  const [shoulderId,hipId,kneeId,ankleId]=ids;
  const vis=averageVisibility(ids.map(i=>landmarks[i]));
  const kneeAngle=angle(landmarks[hipId],landmarks[kneeId],landmarks[ankleId]);
  const hipY=landmarks[hipId].y;
  const shoulderY=landmarks[shoulderId].y;
  const ankleY=landmarks[ankleId].y;
  const verticalSpan=ankleY-shoulderY;
  const relativeHip=Math.abs(verticalSpan)>.05?(hipY-shoulderY)/verticalSpan:null;
  return {time,side,visibility:vis,kneeAngle:Number.isFinite(kneeAngle)?kneeAngle:null,hipY,relativeHip};
}
async function analyze(){
  if(busy)return;busy=true;analyzeBtn.disabled=true;resetBtn.disabled=true;results=[];
  $("progressTrack").hidden=false;$("progressBar").style.width="0%";
  try{
    const model=await loadModel();
    setStatus("Pose model ready. Preparing video…");
    video.pause();
    if(video.readyState<2){
      await withTimeout(new Promise((resolve,reject)=>{
        const onReady=()=>{cleanup();resolve();},onError=()=>{cleanup();reject(new Error("Browser could not decode this video."));};
        const cleanup=()=>{video.removeEventListener("loadeddata",onReady);video.removeEventListener("error",onError);};
        video.addEventListener("loadeddata",onReady,{once:true});video.addEventListener("error",onError,{once:true});
      }),15000,"Video decoding");
    }
    const duration=video.duration;
    if(!Number.isFinite(duration)||duration<=0)throw new Error("This video could not be read. Try another MP4 or WebM file.");
    setStatus("Video ready ("+formatTime(duration)+"). Preparing first frame…");
    if(video.currentTime!==0){
      video.currentTime=0;
      await withTimeout(new Promise((resolve,reject)=>{
        const onSeeked=()=>{cleanup();resolve();},cleanup=()=>video.removeEventListener("seeked",onSeeked);
        video.addEventListener("seeked",onSeeked,{once:true});
      }),10000,"Initial video seek");
    }
    // Start with a conservative workload for CPU-only browsers.
    const fps=1.5, total=Math.max(1,Math.ceil(duration*fps)), step=1/fps;
    const analysisCanvas=document.createElement("canvas");
    const analysisCtx=analysisCanvas.getContext("2d");
    if(!analysisCtx)throw new Error("This browser could not create a video analysis canvas.");
    const maxDimension=480, scale=Math.min(1,maxDimension/Math.max(video.videoWidth,video.videoHeight));
    analysisCanvas.width=Math.max(1,Math.round(video.videoWidth*scale));
    analysisCanvas.height=Math.max(1,Math.round(video.videoHeight*scale));
    if(!analysisCanvas.width||!analysisCanvas.height)throw new Error("Video dimensions are unavailable. Re-export the clip as MP4 and try again.");
    setStatus("Video prepared ("+analysisCanvas.width+"×"+analysisCanvas.height+"). Running first pose check…");
    let state="standing", bottomSeen=false, reps=0, frame=0;
    for(let t=0;t<duration;t+=step){
      if(Math.abs(video.currentTime-t)>.015){
        await new Promise((resolve,reject)=>{
          const timer=setTimeout(()=>{video.removeEventListener("seeked",onSeeked);reject(new Error("Video seek timed out at "+formatTime(t)+". Try re-exporting the video as MP4."));},8000);
          const onSeeked=()=>{clearTimeout(timer);resolve();};
          video.addEventListener("seeked",onSeeked,{once:true});
          video.currentTime=t;
        });
      }
      analysisCtx.drawImage(video,0,0,analysisCanvas.width,analysisCanvas.height);
      setStatus("Detecting pose in frame "+(frame+1)+" of "+total+"…");
      const timestamp=performance.now();
      const detection=model.detectForVideo(analysisCanvas,timestamp);
      if(detection.landmarks?.length){
        const pts=detection.landmarks[0], row=analyzeFrame(pts,t);
        results.push(row);drawPose(pts);
        if(row.visibility>.5){
          if(state==="standing"&&row.relativeHip>.56){state="descending";bottomSeen=false;}
          else if(state==="descending"&&row.relativeHip>.66){bottomSeen=true;}
          else if(state==="descending"&&bottomSeen&&row.relativeHip<.53){reps++;row.repBottom=true;state="standing";}
        }
      }
      frame++;$("progressBar").style.width=Math.min(100,frame/total*100)+"%";
      $("frameClock").textContent=formatTime(t);
      updateMetrics();
      setStatus("Analysing video… "+Math.round(frame/total*100)+"% ("+frame+"/"+total+" frames)");
      // Yield to the browser after every frame so progress and controls repaint.
      await new Promise(r=>setTimeout(r,0));
    }
    updateMetrics();renderFindings();$("poseStatus").textContent="ANALYSIS COMPLETE";
    setStatus("Analysis complete. "+results.length+" pose frames sampled. Review the overlay and notes; candidate rep counts may need manual confirmation.");
  }catch(err){console.error(err);setStatus("Analysis could not finish: "+(err.message||"Unexpected browser error"));}
  finally{busy=false;analyzeBtn.disabled=false;resetBtn.disabled=false;}
}
function loadSelectedFile(file){
  if(!file)return;
  if(!file.type.startsWith("video/")){setStatus("Please choose a supported video file.");return;}
  if(videoUrl)URL.revokeObjectURL(videoUrl);
  videoUrl=URL.createObjectURL(file);video.src=videoUrl;video.load();
  $("fileName").textContent=file.name;stage.classList.add("has-video");$("stageHud").hidden=false;
  analyzeBtn.disabled=false;resetBtn.disabled=false;results=[];lastLandmarks=null;updateMetrics();
  $("findings").innerHTML='<div class="finding-placeholder"><span>✳</span><p>Ready to analyse. Select “Analyze movement” to begin.</p></div>';
  setStatus("Video loaded. Processing happens in this browser; the video is not sent to a server.");
}
input.addEventListener("change",()=>loadSelectedFile(input.files?.[0]));
["dragenter","dragover"].forEach(type=>stage.addEventListener(type,event=>{event.preventDefault();stage.classList.add("drag-over");}));
["dragleave","drop"].forEach(type=>stage.addEventListener(type,event=>{event.preventDefault();stage.classList.remove("drag-over");}));
stage.addEventListener("drop",event=>loadSelectedFile(event.dataTransfer?.files?.[0]));
window.addEventListener("resize",()=>{if(lastLandmarks&&video.videoWidth)drawPose(lastLandmarks);});
analyzeBtn.addEventListener("click",analyze);
resetBtn.addEventListener("click",()=>{
  video.pause();video.currentTime=0;ctx.clearRect(0,0,canvas.width,canvas.height);lastLandmarks=null;results=[];
  updateMetrics();$("findings").innerHTML='<div class="finding-placeholder"><span>✳</span><p>Analysis reset. Run it again when ready.</p></div>';
  $("progressTrack").hidden=true;$("poseStatus").textContent="POSE DETECTION READY";$("frameClock").textContent="00:00";
  setStatus("Analysis reset. Your selected video remains available.");
});
video.addEventListener("loadedmetadata",()=>{if(video.videoWidth&&video.videoHeight){canvas.width=video.videoWidth;canvas.height=video.videoHeight;}});
window.addEventListener("beforeunload",()=>{if(videoUrl)URL.revokeObjectURL(videoUrl);});

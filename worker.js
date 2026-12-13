const MODEL = "@cf/zai-org/glm-4.7-flash";
const JSON_HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };
function json(data,status=200){return new Response(JSON.stringify(data),{status,headers:JSON_HEADERS});}
function cleanText(value,max=500){return typeof value==="string"?value.replace(/[<>]/g,"").slice(0,max):"";}
function parseModelJson(result){
  const raw=typeof result==="string"?result:
    typeof result?.response==="string"?result.response:
    typeof result?.generated_text==="string"?result.generated_text:
    typeof result?.choices?.[0]?.message?.content==="string"?result.choices[0].message.content:
    typeof result?.result?.response==="string"?result.result.response:"";
  const start=raw.indexOf("{"),end=raw.lastIndexOf("}");
  if(start<0||end<=start)throw new Error("Model did not return JSON.");
  return JSON.parse(raw.slice(start,end+1));
}
function validateFeedback(parsed,repetitions){
  const expected=repetitions.map(x=>x.rep),seen=new Set();
  const perRepFeedback=Array.isArray(parsed.perRepFeedback)?parsed.perRepFeedback.map(item=>{
    const rep=Number.isInteger(item?.rep)?item.rep:null,note=cleanText(item?.note,220);
    if(rep===null||!expected.includes(rep)||seen.has(rep)||!note)throw new Error("AI per-repetition feedback failed evidence validation.");
    seen.add(rep);return {rep,note};
  }):[];
  if(seen.size!==expected.length)throw new Error("AI omitted one or more candidate-repetition explanations.");
  const output={
    headline:cleanText(parsed.headline,100),summary:cleanText(parsed.summary,500),
    observed:Array.isArray(parsed.observed)?parsed.observed.slice(0,2).map(x=>cleanText(x,180)):[],
    focus:Array.isArray(parsed.focus)?parsed.focus.slice(0,2).map(x=>cleanText(x,180)):[],
    limitations:cleanText(parsed.limitations,220),perRepFeedback
  };
  if(!output.headline||!output.summary||!output.limitations)throw new Error("AI returned incomplete explanation fields.");
  return output;
}
export default {
  async fetch(request,env){
    const url=new URL(request.url);
    if(url.pathname==="/api/health"&&request.method==="GET")return json({ok:true,aiConfigured:Boolean(env.AI),model:MODEL});
    if(url.pathname!=="/api/feedback")return env.ASSETS.fetch(request);
    if(request.method!=="POST")return json({error:"Method not allowed."},405);
    if(!env.AI)return json({error:"The AI service is not configured yet."},503);
    const contentLength=Number(request.headers.get("content-length")||0);
    if(contentLength>16000)return json({error:"Assessment payload is too large."},413);
    let body;try{body=await request.json();}catch{return json({error:"Invalid JSON request."},400);}
    const reps=Number(body?.repCount),confidence=Number(body?.confidence),angle=body?.minKneeAngle==null?null:Number(body.minKneeAngle);
    const validFrames=Number(body?.validFrames),totalFrames=Number(body?.totalFrames);
    if(!Number.isInteger(reps)||reps<0||reps>20||!Number.isFinite(confidence)||confidence<0||confidence>1||
      !Number.isInteger(validFrames)||!Number.isInteger(totalFrames)||totalFrames<1||validFrames<0||validFrames>totalFrames||
      (angle!==null&&(!Number.isFinite(angle)||angle<0||angle>180)))return json({error:"Assessment evidence failed validation."},400);
    const findings=Array.isArray(body.findings)?body.findings.slice(0,20).map(item=>({name:cleanText(item?.name,80),status:cleanText(item?.status,40),evidence:cleanText(item?.evidence,450)})):[];
    const repetitions=Array.isArray(body.repetitions)?body.repetitions.slice(0,20).map(item=>({
      rep:Number.isInteger(item?.rep)?item.rep:null,bottomTime:Number.isFinite(Number(item?.bottomTime))?Number(item.bottomTime):null,
      kneeAngle:item?.kneeAngle==null?null:Number(item.kneeAngle),torsoAngle2D:item?.torsoAngle2D==null?null:Number(item.torsoAngle2D),
      confidence:Number.isFinite(Number(item?.confidence))?Number(item.confidence):null,
      depthStatus:cleanText(item?.depthStatus,30),barPathStatus:cleanText(item?.barPathStatus,30),torsoStatus:cleanText(item?.torsoStatus,40)
    })):[];
    if(repetitions.length!==reps||repetitions.some((x,i)=>x.rep!==i+1||x.bottomTime===null||!Number.isFinite(x.bottomTime)))
      return json({error:"Per-repetition evidence must contain one ordered timestamped record for every candidate rep."},400);
    const evidence={candidateRepCount:reps,repetitionStatus:cleanText(body.repetitionStatus,40),repetitionNote:cleanText(body.repetitionNote,450),
      minimumKneeAngle2DEstimate:angle,averageLandmarkConfidence:Number(confidence.toFixed(3)),validFrames,totalFrames,findings,perRepetitionEvidence:repetitions};
    const prompt=`You are SquatIQ's plain-language report writer. You are not a judge, doctor or measurement engine.
Rewrite only the deterministic evidence below for a recreational lifter.
Rules:
- Never calculate, alter or infer measurements, counts, timestamps, verdicts or criteria.
- Always call the repetition count a candidate count, never confirmed reps.
- Preserve cannot_assess and informational estimate statuses. Never convert missing evidence into a pass/fail.
- Knee and torso angles are 2D image-space estimates, not calibrated biomechanics or document-defined thresholds.
- Do not diagnose pain, injury or muscle activation. Do not give corrections for unassessed criteria.
- Explain each candidate rep separately. Use the exact rep number and timestamp; do not add, remove, reorder or merge reps.
- Every claim must be directly traceable to the supplied evidence.
- Return only JSON with headline, summary, observed (max 2), focus (max 2), perRepFeedback (exactly one for every supplied rep), limitations.
Evidence:
${JSON.stringify(evidence)}`;
    try{
      const inference=env.AI.run(MODEL,{messages:[{role:"system",content:"Return only valid JSON. Do not add unsupported coaching claims."},{role:"user",content:prompt}],max_completion_tokens:520,temperature:.1,reasoning_effort:"low",chat_template_kwargs:{enable_thinking:false},response_format:{type:"json_object"}});
      const result=await Promise.race([inference,new Promise((_,reject)=>setTimeout(()=>reject(new Error("AI inference timed out after 25 seconds.")),25000))]);
      const output=validateFeedback(parseModelJson(result),repetitions);
      return json({feedback:output,model:MODEL});
    }catch(error){console.error("SquatIQ Workers AI inference failed:",error);return json({error:"AI explanation failed evidence validation: "+cleanText(error?.message||"Unknown Workers AI error.",180)+". Deterministic findings remain unchanged."},502);}
  }
};

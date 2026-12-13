const MODEL = "@cf/zai-org/glm-4.7-flash";
const JSON_HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
}

function cleanText(value, max = 500) {
  return typeof value === "string" ? value.replace(/[<>]/g, "").slice(0, max) : "";
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/health" && request.method === "GET") return json({ ok: true, aiConfigured: Boolean(env.AI), model: MODEL });
    if (url.pathname !== "/api/feedback") return env.ASSETS.fetch(request);
    if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);
    if (!env.AI) return json({ error: "The AI service is not configured yet." }, 503);
    const contentLength = Number(request.headers.get("content-length") || 0);
    if (contentLength > 16000) return json({ error: "Assessment payload is too large." }, 413);

    let body;
    try { body = await request.json(); } catch { return json({ error: "Invalid JSON request." }, 400); }

    const reps = Number(body?.repCount);
    const confidence = Number(body?.confidence);
    const angle = body?.minKneeAngle == null ? null : Number(body.minKneeAngle);
    const validFrames = Number(body?.validFrames);
    const totalFrames = Number(body?.totalFrames);
    if (!Number.isInteger(reps) || reps < 0 || reps > 100 ||
        !Number.isFinite(confidence) || confidence < 0 || confidence > 1 ||
        !Number.isInteger(validFrames) || !Number.isInteger(totalFrames) ||
        totalFrames < 1 || validFrames < 0 || validFrames > totalFrames ||
        (angle !== null && (!Number.isFinite(angle) || angle < 0 || angle > 180))) {
      return json({ error: "Assessment evidence failed validation." }, 400);
    }

    const findings = Array.isArray(body.findings) ? body.findings.slice(0, 14).map(item => ({
      name: cleanText(item?.name, 80),
      status: cleanText(item?.status, 40),
      evidence: cleanText(item?.evidence, 450)
    })) : [];
    const repetitions = Array.isArray(body.repetitions) ? body.repetitions.slice(0, 20).map(item => ({
      rep: Number.isInteger(item?.rep) ? item.rep : null,
      bottomTime: Number.isFinite(Number(item?.bottomTime)) ? Number(item.bottomTime) : null,
      kneeAngle: item?.kneeAngle == null ? null : Number(item.kneeAngle),
      torsoAngle2D: item?.torsoAngle2D == null ? null : Number(item.torsoAngle2D),
      confidence: Number.isFinite(Number(item?.confidence)) ? Number(item.confidence) : null,
      depthStatus: cleanText(item?.depthStatus, 30),
      barPathStatus: cleanText(item?.barPathStatus, 30),
      torsoStatus: cleanText(item?.torsoStatus, 40)
    })) : [];

    const evidence = {
      detectedCycleCount: reps,
      repetitionStatus: cleanText(body.repetitionStatus, 40),
      repetitionNote: cleanText(body.repetitionNote, 450),
      minimumKneeAngle2DEstimate: angle,
      averageLandmarkConfidence: Number(confidence.toFixed(3)),
      validFrames,
      totalFrames,
      findings,
      perRepetitionEvidence: repetitions
    };

    const prompt = `You are SquatIQ's plain-language report writer. You are NOT a sports scientist, judge, doctor, or measurement engine.
Convert only the supplied deterministic assessment evidence into a concise, supportive explanation for a recreational lifter.

NON-NEGOTIABLE RULES:
- Do not calculate, alter, infer, or invent measurements, rep counts, timestamps, verdicts, or criteria.
- Describe the detector output as "detected movement cycles". Do not claim that a cycle is a confirmed repetition; ask the user to review its timestamp against the video.
- "CANNOT ASSESS" must remain cannot assess. Never turn missing evidence into a positive or negative verdict.
- A 2D knee angle is an image-space estimate, not a calibrated biomechanical measurement and not a depth verdict.
- Do not diagnose pain, injury, muscle activation, or medical conditions.
- If evidence is limited or tracking is incomplete, say so plainly.
- Do not give technical corrections for criteria that were not assessed.
- Explain each detected cycle separately when perRepetitionEvidence is supplied. Use everyday wording such as "Rep 1" while making clear that the timestamp needs user review. Preserve timestamps exactly; do not merge or invent cycles.
- Mention that torso inclination is an image-space estimate only, not a document-defined pass/fail standard.
- When a criterion is cannot assess, explain what specific view or landmark is missing and avoid suggesting a verdict.
- Use everyday language, short sentences, and a calm encouraging tone.
- Return ONLY valid JSON with this exact shape:
{"headline":"short neutral headline","summary":"2-3 plain-language sentences","observed":["up to 2 factual observations"],"focus":["up to 2 cautious next steps grounded in assessed evidence"],"perRepFeedback":[{"rep":1,"note":"one short explanation tied only to this rep's supplied timestamp and evidence"}],"limitations":"one short sentence explaining key uncertainty"}.
- perRepFeedback must contain one entry for each supplied perRepetitionEvidence item, use its exact cycle number, and never add or remove a candidate.
- Every statement must be traceable to the evidence below. If there is no safe focus area, return an empty focus array.

DETERMINISTIC EVIDENCE:
${JSON.stringify(evidence)}`;

    try {
      const inference = env.AI.run(MODEL, {
        messages: [
          { role: "system", content: "Return only the requested JSON. Never add unsupported coaching claims." },
          { role: "user", content: prompt }
        ],
        max_completion_tokens: 900,
        temperature: 0.15,
        reasoning_effort: "low",
        chat_template_kwargs: { enable_thinking: false },
        response_format: { type: "json_object" }
      });
      const result = await Promise.race([
        inference,
        new Promise((_, reject) => setTimeout(() => reject(new Error("AI inference timed out after 35 seconds.")), 35000))
      ]);
      const raw = typeof result === "string" ? result :
        typeof result?.response === "string" ? result.response :
        typeof result?.generated_text === "string" ? result.generated_text :
        typeof result?.choices?.[0]?.message?.content === "string" ? result.choices[0].message.content :
        typeof result?.result?.response === "string" ? result.result.response : "";
      const start = raw.indexOf("{");
      const end = raw.lastIndexOf("}");
      if (start < 0 || end <= start) throw new Error("Model did not return JSON.");
      let parsed;
      try {
        parsed = JSON.parse(raw.slice(start, end + 1));
      } catch (firstParseError) {
        // Some model responses contain a trailing comma or are cut off near
        // the token limit. Retry once with a shorter, JSON-only instruction.
        const retryPrompt = `Return one complete valid JSON object only. No markdown or commentary. Match this exact schema:
{"headline":"string","summary":"2-3 short sentences","observed":["string"],"focus":["string"],"perRepFeedback":[{"rep":1,"note":"string"}],"limitations":"string"}
Include exactly one perRepFeedback item for each supplied repetition, in the same order. Do not invent evidence.
EVIDENCE:
${JSON.stringify(evidence)}`;
        const retryResult = await env.AI.run(MODEL, {
          messages: [
            { role: "system", content: "Output valid JSON only. Do not use markdown fences." },
            { role: "user", content: retryPrompt }
          ],
          max_completion_tokens: 900,
          temperature: 0,
          chat_template_kwargs: { enable_thinking: false },
          response_format: { type: "json_object" }
        });
        const retryRaw = typeof retryResult === "string" ? retryResult :
          typeof retryResult?.response === "string" ? retryResult.response :
          typeof retryResult?.generated_text === "string" ? retryResult.generated_text :
          typeof retryResult?.choices?.[0]?.message?.content === "string" ? retryResult.choices[0].message.content :
          typeof retryResult?.result?.response === "string" ? retryResult.result.response : "";
        const retryStart = retryRaw.indexOf("{");
        const retryEnd = retryRaw.lastIndexOf("}");
        if (retryStart < 0 || retryEnd <= retryStart) throw firstParseError;
        parsed = JSON.parse(retryRaw.slice(retryStart, retryEnd + 1));
      }
      const allowedRepNumbers = new Set(repetitions.map(item => item.rep).filter(Number.isInteger));
      const output = {
        headline: cleanText(parsed.headline, 100) || "Your movement review",
        summary: cleanText(parsed.summary, 500),
        observed: Array.isArray(parsed.observed) ? parsed.observed.slice(0, 2).map(x => cleanText(x, 180)) : [],
        focus: Array.isArray(parsed.focus) ? parsed.focus.slice(0, 2).map(x => cleanText(x, 180)) : [],
        limitations: cleanText(parsed.limitations, 220),
        perRepFeedback: Array.isArray(parsed.perRepFeedback) ? parsed.perRepFeedback.slice(0, 20).map(item => ({
          rep: Number.isInteger(item?.rep) ? item.rep : null,
          note: cleanText(item?.note, 220)
        })).filter(item => item.rep !== null && allowedRepNumbers.has(item.rep) && item.note) : []
      };
      if (!output.summary || !output.limitations || !output.headline || !Array.isArray(output.observed) || !Array.isArray(output.focus)) throw new Error("Incomplete explanation.");
      if (output.perRepFeedback.length !== repetitions.length ||
          output.perRepFeedback.some((item, index) => item.rep !== repetitions[index].rep)) {
        throw new Error("AI response did not explain every supplied repetition in order. Please retry; deterministic findings are unchanged.");
      }
      return json({ feedback: output, model: MODEL });
    } catch (error) {
      console.error("SquatIQ Workers AI inference failed:", error);
      return json({ error: "AI explanation failed: " + cleanText(error?.message || "Unknown Workers AI error.", 180) + ". Your deterministic assessment is unchanged." }, 502);
    }
  }
};

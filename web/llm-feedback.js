export async function renderCoachFeedback(payload) {
  const root = document.getElementById("coachFeedback");
  if (!root) return;
  root.innerHTML = "";
  const heading = document.createElement("h3");
  heading.className = "coach-headline";
  heading.textContent = "Plain-language coaching notes";
  const state = document.createElement("p");
  state.className = "coach-state";
  state.textContent = "Preparing an explanation from verified assessment evidence…";
  root.append(heading, state);

  try {
    const healthResponse = await fetch("/api/health", { cache: "no-store" });
    if (!healthResponse.ok) throw new Error("AI service health check failed (HTTP " + healthResponse.status + ").");
    const health = await healthResponse.json();
    if (health.aiConfigured !== true) throw new Error("Cloudflare Workers AI is not bound to this deployment. Check the Worker AI binding.");
    const response = await fetch("/api/feedback", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.feedback) throw new Error(data.error || "AI explanation unavailable (HTTP " + response.status + ").");
    const f = data.feedback;
    root.replaceChildren();
    const title = document.createElement("h3");
    title.className = "coach-headline";
    title.textContent = "Evidence-based movement explanation";
    const summary = document.createElement("p");
    summary.className = "coach-summary";
    summary.textContent = payload.repCount + " complete repetition(s) detected. Each repetition is listed below with its bottom-position timestamp. Check the video at those moments to confirm the movement.";
    root.append(title, summary);

    if (Array.isArray(f.perRepFeedback) && f.perRepFeedback.length) {
      const repSection = document.createElement("section");
      repSection.className = "coach-group";
      const repHeading = document.createElement("h4");
      repHeading.textContent = "What happened in each rep";
      const repList = document.createElement("ul");
      for (const item of f.perRepFeedback.slice(0, 20)) {
        if (!Number.isInteger(item.rep) || typeof item.note !== "string") continue;
        const li = document.createElement("li");
        li.textContent = "Rep " + item.rep + ": " + item.note.replace(/candidate bottom position/gi,"bottom of the squat").replace(/candidate position/gi,"bottom position").replace(/candidate\\s*(\\d+)/gi,"Rep $1");
        repList.append(li);
      }
      if (repList.children.length) {
        repSection.append(repHeading, repList);
        root.append(repSection);
      }
    }

    const groups = [
      ["What the analysis observed", f.observed],
      ["What to review next", f.focus]
    ];
    for (const [label, values] of groups) {
      if (!Array.isArray(values) || !values.length) continue;
      const section = document.createElement("section");
      section.className = "coach-group";
      const sub = document.createElement("h4");
      sub.textContent = label;
      const list = document.createElement("ul");
      for (const value of values.slice(0, 2)) {
        const li = document.createElement("li");
        li.textContent = value;
        list.append(li);
      }
      section.append(sub, list);
      root.append(section);
    }
    const note = document.createElement("p");
    note.className = "coach-limit";
    note.textContent = "Evidence limits: " + f.limitations;
    root.append(note);
    const attribution = document.createElement("span");
    attribution.className = "coach-attribution";
    attribution.textContent = "AI-written explanation · measurements and assessment status remain deterministic";
    root.append(attribution);
  } catch (error) {
    const fallback = document.createElement("p");
    fallback.className = "coach-state coach-error";
    fallback.textContent = "AI explanation unavailable: " + error.message + " The detected cycles, measurements and source-linked findings remain available above. No AI verdict has been substituted.";
    root.replaceChildren(heading, fallback);
  }
}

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
    title.textContent = f.headline;
    const summary = document.createElement("p");
    summary.className = "coach-summary";
    summary.textContent = f.summary;
    root.append(title, summary);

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
    state.textContent = error.message + " The measured evidence and technique notes above are still available.";
    state.classList.add("coach-error");
  }
}

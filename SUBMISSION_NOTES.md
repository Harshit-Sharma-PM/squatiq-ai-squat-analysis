# SquatIQ — submission build note

## Product
SquatIQ is a browser-based prototype for reviewing a side-view barbell squat video. The user uploads a clip, the browser samples frames, MediaPipe estimates pose landmarks, the app overlays the selected body-side landmarks on the playable video, and a deterministic assessment layer produces timestamped candidate evidence. Cloudflare Workers AI is used only to rewrite the supplied evidence into plain-language coaching notes.

## Architecture and data handling
- Frontend: static JavaScript, HTML and CSS served as Cloudflare Worker assets.
- Pose model: MediaPipe Tasks Vision Pose Landmarker Lite, loaded from public CDNs and run in the browser.
- Sampling: 10 frames per second, downscaled to a maximum 640-pixel long edge; beta duration limit is 45 seconds.
- Assessment: inspectable runtime skill at `web/skill.json`; deterministic rules and evidence statuses in `web/assessment.js`.
- AI explanation: Cloudflare Workers AI model `@cf/zai-org/glm-4.7-flash`, called through `/api/feedback`. The worker receives derived metrics and findings, not the uploaded video or video frames.
- Hosting: Cloudflare Worker static assets and Workers AI binding configured in `wrangler.jsonc`.

## What is implemented
- Browser upload, processing progress, playable video and synchronized pose overlay.
- Single-lifter-first flow with explicit person selection when the opening frame is ambiguous; no silent identity switching.
- Candidate repetition detection with a median-filtered hip trajectory, adaptive prominence, two-sided return-to-standing evidence and cycle separation. Regression tests cover synthetic five-rep, faster-tempo, noisy and partial-cycle traces; these are not a substitute for real-video validation.
- Per-candidate-repetition evidence cards with timestamps, source-page references and explicit cannot-assess / 2D-estimate statuses.
- AI explanation with server-side validation that every candidate rep has exactly one ordered explanation; malformed, missing or duplicated rep notes fail closed to the deterministic findings. The browser independently checks the returned rep sequence.
- Automated JavaScript syntax and assessment tests through GitHub Actions.

## Important limits — disclose during the walkthrough
- Repetition counts are candidates, not validated or guaranteed counts. The detector was hardened against noisy trajectories and partial cycles, but real-video accuracy remains unverified. Confirm every timestamp against the video; fast, shallow, occluded or unusual-tempo repetitions may be missed.
- Current pose landmarks do not identify the reference's hip-crease apex or top of patella. Squat depth is therefore cannot assess, not pass/fail.
- The barbell and midfoot are not independently tracked. Bar path is cannot assess. This is a material uncompleted assignment requirement, not a cosmetic limitation.
- Torso inclination is a 2D shoulder-to-hip estimate only; the reference does not define a numeric pass/fail threshold for it.
- Knee angle is an image-space estimate, not a calibrated biomechanical measurement or a reference-defined criterion.
- Stance width, toe angle, outward knee tracking, exact gaze target and close-up low-bar placement cannot be assessed from the supported side-view clip.
- The app is a prototype, not medical advice, competition judging or a substitute for a qualified coach.

## AI use and verification
AI assistance was used to scaffold the browser app, assessment engine, source-derived skill, and feedback service. The deterministic assessment remains authoritative. The LLM is constrained to paraphrase supplied evidence; it must not change measurements, rep counts, timestamps or statuses. A meaningful failure found during review was missed repetitions in a five-repetition clip; the detector was revised to use shorter smoothing and adaptive local prominence, and regression tests cover five-rep and varied-tempo synthetic traces. Synthetic tests do not establish accuracy on real-world videos.

## Required final manual verification before submission
1. Run the exact common sample from the assignment and save a screenshot of the uploaded video, overlay, candidate count and timestamp cards.
2. Run one difficult/unsuitable clip (for example, poor lighting, partial occlusion or a non-side view) and confirm that the app reports uncertainty rather than inventing results.
3. Confirm `/api/health` returns `aiConfigured: true`, then run one analysis and confirm the Coach explanation is AI-generated rather than the fallback.
4. Visually verify every candidate timestamp against the source video. Do not claim the count is correct until it matches.
5. Record actual end-to-end build time and observed per-video AI cost/usage from the Cloudflare dashboard; do not estimate or invent these values.

## Time and cost disclosure
- Actual build time: **[enter your actual elapsed build time before submission]**.
- Browser pose inference: no per-video application upload; model assets are downloaded from public CDNs.
- LLM cost: Cloudflare Workers AI usage is subject to the account's current allocation and pricing. Check the Cloudflare dashboard for actual usage; do not describe it as unconditionally free.


## Hardening pass (submission-hardening branch)
- Replaced single-window peak heuristics with median-filtered, adaptive two-sided prominence detection. Added synthetic regression coverage for five repetitions, faster cycles with landmark noise, sparse samples and a partial descent.
- Made the runtime skill the source for primary criterion statuses, rule text and source-page labels in the UI.
- Added fail-closed AI output validation: exactly one ordered per-repetition note is required for every supplied candidate repetition. If the model omits, duplicates or reorders a rep, the AI panel falls back and deterministic findings remain unchanged.
- Not completed: automatic barbell/midfoot tracking; reference-defined hip-crease and patella landmark detection; real-video common-sample validation; difficult-video evidence. These require additional vision implementation and manual playback verification.

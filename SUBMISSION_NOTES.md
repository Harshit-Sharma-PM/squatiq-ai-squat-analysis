# SquatIQ — submission build note

## Product and canonical benchmark

SquatIQ is a browser-based prototype for reviewing a side-view barbell squat video. The user uploads a clip, the browser samples frames, MediaPipe estimates pose landmarks, the app overlays the selected body-side landmarks on the playable video, and a deterministic assessment layer produces timestamped candidate evidence.

The canonical common input is the user's screen recording of the exact YouTube Shorts sample linked on page 1 of the assignment PDF: `Screen Recording 2026-12-13 181120.mp4` (20 seconds, 30 FPS, 476 × 792). Frame-by-frame manual review shows five visible bottom positions: the clip opens with the lifter already at the bottom, followed by positions near 4, 8, 12 and 16 seconds. The opening position has no visible descent before it, so it is a clip-start candidate rather than a complete cycle. Four complete descent-bottom-return cycles are observable within the clip. Approximate review windows are 00:00.0–00:01.2, 00:03.8–00:04.6, 00:07.8–00:08.4, 00:11.8–00:12.4 and 00:15.8–00:16.6. The source recording is not redistributed in the repository; its evidence manifest is `evidence/common-sample-benchmark.json`.

Important distinction: this is manual visual review of the source recording, not a completed MediaPipe end-to-end run. Do not claim that SquatIQ's detector has matched the expected two until the exact file is uploaded to the deployed app and its timestamps are checked.

## Architecture and data handling

- Frontend: static JavaScript, HTML and CSS served as Cloudflare Worker assets.
- Pose model: MediaPipe Tasks Vision Pose Landmarker Lite, loaded from public CDNs and run in the browser.
- Sampling: 10 frames per second, downscaled to a maximum 640-pixel long edge; beta duration limit is 45 seconds.
- Assessment: inspectable runtime skill at `web/skill.json`; deterministic rules and evidence statuses in `web/assessment.js`.
- Rep detection: temporal smoothing plus bottom-position episode segmentation to avoid counting every local jitter peak separately; broad plateaus are represented by one candidate.
- AI explanation: Cloudflare Workers AI model `@cf/zai-org/glm-4.7-flash`, called through `/api/feedback`. The worker receives derived metrics and findings, not the uploaded video or video frames.
- Hosting: Cloudflare Worker static assets and Workers AI binding configured in `wrangler.jsonc`.

## What is implemented

- Browser upload, processing progress, playable video and synchronized pose overlay.
- Single-lifter-first flow with explicit person selection when the opening frame is ambiguous; no silent identity switching.
- Candidate bottom-position episode detection and per-candidate evidence cards with timestamps and source-page references.
- Explicit cannot-assess / 2D-estimate statuses when required evidence is unavailable.
- AI explanation with per-repetition notes, evidence constraints, timeout handling and a visible fallback state when the AI service fails.
- Automated JavaScript syntax and assessment tests through GitHub Actions.

## Known limits and remaining verification

- Rep counts remain candidates, not validated or guaranteed counts. The common sample has five manually reviewed candidate bottom positions, including one clip-start position, and four complete cycles observable in the clip. The deployed browser model still needs to be run against the exact screen recording to confirm detector timestamps and whether it separates the boundary candidate correctly.
- Current pose landmarks do not identify the reference's hip-crease apex or top of the patella. Squat depth is therefore cannot assess, not pass/fail.
- The barbell and midfoot are not independently tracked. Bar path is cannot assess.
- Torso inclination is a 2D shoulder-to-hip estimate only; the reference does not define a numeric pass/fail threshold.
- Knee angle is an image-space estimate, not a calibrated biomechanical measurement or a reference-defined criterion.
- Stance width, toe angle, outward knee tracking, exact gaze target and close-up low-bar placement cannot be assessed from the supported side-view clip.
- A difficult/unsuitable clip still needs an end-to-end run before evidence can be claimed.
- AI health and a real generated explanation still need to be verified against the deployed Worker. The model may fail or return malformed output; the UI must retain deterministic findings and clearly disclose AI unavailability.
- The app is a prototype, not medical advice, competition judging or a substitute for a qualified coach.

## AI use and verification

AI assistance was used to scaffold the browser app, assessment engine, source-derived skill, and feedback service. The deterministic assessment remains authoritative. The LLM is constrained to paraphrase supplied evidence; it must not change measurements, candidate counts, timestamps or statuses.

A real issue caught during this iteration: strict local-maximum counting can miss a broad squat-bottom plateau or overcount small tracking oscillations. The detector was changed to group contiguous bottom-position episodes and select one representative timestamp per episode. CI exposed a regression where closely spaced peaks merged into one candidate; the threshold was adjusted and the automated suite is being rerun. These synthetic unit traces test detector behavior only; they do not establish accuracy on real videos.

## Time and cost disclosure

- Actual build time: **not reliably measured; do not invent a figure**.
- Browser pose inference: no per-video application upload; model assets are downloaded from public CDNs.
- LLM cost: Cloudflare Workers AI usage is subject to the account's current allocation and pricing. Check the Cloudflare dashboard for actual usage; do not describe it as unconditionally free.

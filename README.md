# SquatIQ — browser-based squat analysis

SquatIQ is an experimental squat-video analysis prototype. The recommended demo is the browser app in `web/`, served as Cloudflare Worker static assets with a small API route for evidence-bound LLM explanations. No local Python or Node setup is needed.

## Browser demo

- App: https://squatiq-ai-squat-analysis.hs576787.workers.dev/
- Source: https://github.com/Harshit-Sharma-PM/squatiq-ai-squat-analysis
- Common-sample benchmark evidence: [evidence/common-sample-benchmark.json](evidence/common-sample-benchmark.json)

The browser app uses MediaPipe Pose Landmarker to detect body landmarks locally, draw a pose overlay, estimate 2D knee angles and identify candidate bottom-position episodes. The selected video is not uploaded to an application backend.

## Common sample — canonical input

Use the user's screen recording of the exact YouTube Shorts sample linked on page 1 of the assignment PDF:
- File: `Screen Recording 2026-12-13 181120.mp4`
- Duration: 20 seconds; 30 FPS; 476 × 792.
- Manual visual review: two distinct squat descents to bottom and returns to standing.
- Approximate bottom-position review windows: 00:07.8–00:08.4 and 00:11.8–00:12.4.
- The recording is intentionally not committed to the repository; the evidence manifest records the review anchors and expected count. Use this exact file for the common-sample run; do not substitute stock footage or synthetic signals.

The detector must remain general-purpose. The expected count of two is a regression target for this one source, not a hardcoded special case. The manual frame review is complete; an end-to-end browser MediaPipe rerun on this exact file is still required before claiming that the detector reproduces two.

## Deploy on Cloudflare Workers

See [web/README.md](web/README.md) for the click-by-click setup. The root `wrangler.jsonc` serves `web/` as static assets and binds Workers AI as `env.AI`. No API key or environment variable is required. Workers AI usage is subject to the account's current allocation and pricing.

## Python reference prototype

The original Streamlit/OpenCV/MediaPipe implementation remains in the repository as a reference implementation. It can be run with Python 3.10 or 3.11, but is not required for the Cloudflare-hosted browser app.

## Current scope and limitations

- One-person pose detection using the MediaPipe Lite pose model.
- Side-view oriented knee angle estimate from 2D pose landmarks.
- Candidate repetition detection using smoothed bottom-position episodes. The detector groups broad bottom plateaus to reduce duplicate peaks and requires visual verification.
- Pose overlay synchronized to video playback and seeking.
- Separate, source-cited assessment skill at `web/skill.json`.
- Deterministic assessment statuses remain authoritative. The LLM only explains supplied evidence and must not change measurements, candidate counts or cannot-assess statuses.
- Depth remains cannot assess because current pose landmarks do not identify the reference's hip-crease apex or top of patella. Bar path remains cannot assess until barbell and midfoot are independently tracked.

Knee angle is not a calibrated biomechanical measurement. Camera angle, occlusion, body orientation and landmark error affect estimates. Rep counting remains heuristic and is not validated across lifters, camera positions or tempos. This is an experimental prototype, not medical advice, competition judging or a substitute for a qualified coach.

## Privacy

The app has no video upload endpoint or analytics SDK. Video frames are processed in the browser. Only derived measurements and deterministic finding text are sent to the Cloudflare Worker for plain-language explanation. No raw video or frames are sent to the LLM.

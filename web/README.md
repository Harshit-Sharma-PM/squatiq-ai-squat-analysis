# SquatIQ browser app

This static app runs MediaPipe Pose Landmarker in the user's browser. Uploaded video is processed locally in the browser and is not posted to an application backend.

## Deploy to Cloudflare Pages (no local setup)

1. Open Cloudflare Dashboard → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
2. Select `Harshit-Sharma-PM/squatiq-ai-squat-analysis`.
3. Set **Production branch** to `main`.
4. Set **Root directory (path)** to `web`.
5. Choose **None** as the framework preset. Leave the build command empty.
6. Set **Build output directory** to `/` (the root of the selected `web` directory).
7. Deploy.

The app uses a Cloudflare Worker with static assets and a Workers AI binding. Keep the existing Worker deployment configuration (Wrangler config at the repository root); do not deploy this as a static-only Pages project. No external model API key is required. Workers AI has a daily free allocation, and usage beyond that may require a paid plan. Check current limits before wider use.

## Runtime dependencies

The app loads MediaPipe Tasks Vision and the pose landmark model from public CDNs when a user starts analysis. A network connection is required to load these assets. Video frames are analysed in-browser after loading. The video itself is not uploaded to SquatIQ.

## Current prototype scope and caveats

- The app requests up to three pose detections per sampled frame, filters incomplete/tiny detections, and removes overlapping duplicate pose boxes before tracking. If one candidate is clearly dominant in the opening frame (at least 1.85× the next candidate's visible body-box area), it is selected automatically; otherwise the user selects from coloured, labelled outlines. Frame-to-frame association uses shoulder/hip torso position and scale. A single unmatched candidate now causes a safe stop rather than an identity prompt or silent switch; a confirmation prompt appears only when multiple distinct candidates remain plausible. Up to three consecutive no-pose samples are skipped. This is still a heuristic, not a persistent identity tracker; occlusion, crossing people, camera movement and substantial changes in body orientation can cause tracking loss.
- Six pose samples per second, downscaled to a maximum 640-pixel long edge; clips are limited to 45 seconds in this beta.
- Per-frame shoulder/hip/knee/ankle visibility gating before a knee-angle estimate or movement sample is accepted.
- Candidate repetition detection using smoothed local hip-lowering peaks, with minimum movement prominence and spacing checks. Candidate counts and timestamps still require visual confirmation; the detector is not validated across varied lifters, camera positions or squat tempos.
- Timestamp-synchronized pose overlay that follows playback and seeking of the uploaded video.
- Runtime assessment skill in `skill.json`, separate from application code, with source-page references and explicit cannot-assess rules.
- Depth is deliberately marked cannot assess: the reference defines depth using the hip-crease apex and top of the patella, which are not directly identified by the current MediaPipe joint-centre landmarks.
- Bar path is deliberately marked cannot assess until the barbell and midfoot are independently tracked.
- An optional Workers AI explanation layer converts deterministic evidence into plain language. It is not allowed to create or alter measurements, rep counts or assessment statuses.

The 2D angle is not a calibrated biomechanical measurement. Camera angle, occlusion, body orientation, crowded backgrounds and landmark error affect it. The pose model can still miss the intended lifter or return only a background person in difficult/occluded scenes. The multi-person guard cannot prove identity when only one person is detected; inspect the skeleton overlay carefully and use a crop that excludes other people. Rep counting is heuristic and requires visual confirmation. The app does not yet satisfy all assignment requirements: barbell tracking, validated hip-crease/patella depth landmarks, torso-angle reporting, robust person identity tracking and per-repetition reference-standard verdicts remain unfinished. The current repetition detector is an experimental heuristic, not a validated counting model. This is an experimental product prototype, not medical advice, competition judging or a replacement for a qualified coach.

## Privacy

The app does not contain a video upload endpoint or analytics SDK. The static app shell and pose model assets are fetched from hosting/CDN providers; the selected video is read locally by the browser. Only derived measurements and deterministic finding text are sent to the Cloudflare Worker for plain-language explanation. No video frames or raw video are sent to the LLM.

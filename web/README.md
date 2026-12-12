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

The app is static; no environment variables, API key, Worker or paid service is required. Cloudflare Pages hosting is subject to Cloudflare's current plan limits.

## Runtime dependencies

The app loads MediaPipe Tasks Vision and the pose landmark model from public CDNs when a user starts analysis. A network connection is required to load these assets. Video frames are analysed in-browser after loading. The video itself is not uploaded to SquatIQ.

## Current prototype scope and caveats

- One-person pose detection using the MediaPipe Lite pose model.
- Side-view oriented knee angle estimate from shoulder/hip/knee/ankle landmarks.
- Candidate repetition count using a simple hip-position state machine.
- Overlay of detected pose landmarks and bones.
- No AI-generated coaching verdicts and no LLM integration.

The 2D angle is not a calibrated biomechanical measurement. Camera angle, occlusion, body orientation and landmark error affect it. Rep counting is heuristic and requires visual confirmation. This is an experimental product prototype, not medical advice, competition judging or a replacement for a qualified coach.

## Privacy

The app does not contain an upload endpoint or analytics SDK. The static app shell and model assets are fetched from hosting/CDN providers; the selected video is read locally by the browser.

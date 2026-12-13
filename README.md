# SquatIQ — browser-based squat analysis

SquatIQ is an experimental squat-video analysis prototype. The recommended demo is the static browser app in `web/`, designed for Cloudflare Pages so no local Python or Node setup is needed.

## Browser demo (recommended)

The browser app uses MediaPipe Pose Landmarker to detect body landmarks locally, draw a pose overlay, estimate 2D knee angles and count candidate squat cycles. The selected video is not uploaded to an application backend.

### Deploy on Cloudflare Pages

See [web/README.md](web/README.md) for the complete click-by-click setup. In short:

- Connect this GitHub repository to Cloudflare Pages.
- Production branch: `main`
- Root directory: `web`
- Framework preset: `None`
- Build command: leave empty
- Build output directory: `/`

No API key or environment variable is required.

## Python reference prototype

The original Streamlit/OpenCV/MediaPipe implementation remains in the repository as a reference implementation. It can be run with Python 3.10 or 3.11 using the steps below, but it is not required for the Cloudflare-hosted browser app.

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements-python.txt
streamlit run app/main.py
```

## Current scope and limitations

- One-person pose detection using the MediaPipe Lite pose model.
- Side-view oriented knee angle estimate from 2D pose landmarks.
- Candidate repetition count using a simple hip-position state machine.
- Pose overlay and explanatory technique notes.
- Deterministic measurements, candidate reps and evidence statuses remain authoritative.
- A separate Cloudflare Workers AI endpoint rewrites only the supplied evidence into plain language; it cannot change measurements, rep counts or cannot-assess statuses.

Knee angle is not a calibrated biomechanical measurement. Camera angle, occlusion, body orientation and landmark error affect estimates. Rep counting is heuristic and requires visual confirmation. This is an experimental product prototype, not medical advice, competition judging or a substitute for a qualified coach.

## Privacy and external assets

The browser app has no video upload endpoint or analytics SDK. It loads the pose runtime and model from public CDNs when analysis starts, so an internet connection is needed. The selected video is processed in the browser. When the user requests analysis, only derived numeric metrics and deterministic findings are sent to the Cloudflare Worker AI endpoint for wording; the video and frames are not sent.

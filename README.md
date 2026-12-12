# SquatIQ — local-first AI squat analysis

A Streamlit prototype using OpenCV, MediaPipe Pose, a separately maintained YAML assessment skill, and a deterministic rule engine.

## Status and limitations

This is an initial prototype, not a validated coaching or medical product. The depth output is an image-space hip/knee landmark ordering proxy, not calibrated anatomical depth. Rep detection is heuristic. Barbell tracking is not integrated. Criteria that cannot be assessed from the available side view are withheld as `cannot_assess` or informational-only.

## Windows setup

Python 3.10 or 3.11 is recommended.

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
streamlit run app/main.py
```

## Project structure

- `app/` — Streamlit interface
- `vision/` — video I/O, pose landmarks, geometry and repetition heuristic
- `skills/` — versioned low-bar squat assessment YAML
- `assessment/` — deterministic rules and safe explanations
- `tests/` — automated unit tests

Run tests with `pytest -q`.

## LLM boundary

The current prototype uses deterministic explanations and does not call an LLM. If added later, an LLM may only explain verified findings; it must not create or alter metrics, statuses, timestamps or citations.

## Privacy

Video processing is local. Temporary upload files are removed after normal processing completion; abrupt process termination may bypass cleanup. Avoid sensitive footage.

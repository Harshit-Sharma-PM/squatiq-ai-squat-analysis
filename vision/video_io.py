from pathlib import Path
import cv2

ALLOWED_EXTENSIONS = {".mp4", ".mov", ".avi", ".mkv"}

def inspect_video(path: str):
    p = Path(path)
    if p.suffix.lower() not in ALLOWED_EXTENSIONS:
        raise ValueError(f"Unsupported video format: {p.suffix}")
    cap = cv2.VideoCapture(str(p))
    if not cap.isOpened():
        raise ValueError("Video could not be opened. Try MP4 (H.264) or MOV.")
    fps = cap.get(cv2.CAP_PROP_FPS) or 0
    frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 0)
    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0)
    cap.release()
    if fps <= 0 or frames <= 0 or width <= 0 or height <= 0:
        raise ValueError("Video metadata is incomplete or invalid.")
    return {"fps": fps, "frames": frames, "duration": frames / fps, "width": width, "height": height}

def iter_frames(path: str, sample_fps: float = 12.0, max_frames: int = 600):
    cap = cv2.VideoCapture(str(path))
    source_fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    stride = max(1, round(source_fps / sample_fps))
    index = 0
    emitted = 0
    try:
        while cap.isOpened() and emitted < max_frames:
            ok, frame = cap.read()
            if not ok:
                break
            if index % stride == 0:
                yield index, index / source_fps, frame
                emitted += 1
            index += 1
    finally:
        cap.release()

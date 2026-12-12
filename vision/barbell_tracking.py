"""Conservative barbell tracker. Tracks a user-selected ROI; no automatic bar claim.
The user draws a rectangle around the visible bar in the first frame.
"""
import cv2

def track_bar_roi(frames, roi):
    x, y, w, h = map(int, roi)
    tracker = cv2.TrackerCSRT_create() if hasattr(cv2, 'TrackerCSRT_create') else None
    if tracker is None:
        return {"available": False, "reason": "OpenCV build does not include CSRT tracking."}
    first = frames[0]
    tracker.init(first, (x, y, w, h))
    points = []
    for i, frame in enumerate(frames):
        ok, box = tracker.update(frame)
        if ok:
            bx, by, bw, bh = box
            points.append({"frame": i, "x": bx + bw/2, "y": by + bh/2})
        else:
            points.append({"frame": i, "x": None, "y": None})
    return {"available": True, "points": points, "method": "CSRT ROI tracking"}

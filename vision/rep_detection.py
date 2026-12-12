from statistics import median

def detect_reps(frames, min_depth_delta=0.035):
    """Detect coarse movement cycles from normalized hip image-y.

    This is a prototype heuristic, not validated repetition counting. In image
    coordinates, y increases downwards. A cycle completes when the hip returns
    close to the standing baseline after a clear descent and ascent.
    """
    valid = [f for f in frames if f.get("hip_y") is not None and f.get("confidence", 0) >= 0.35]
    if len(valid) < 8:
        return []
    top_band = sorted(f["hip_y"] for f in valid)[:max(3, len(valid)//5)]
    baseline = median(top_band)
    descent_threshold = baseline + min_depth_delta * 0.25
    bottom_threshold = baseline + min_depth_delta
    state, start, bottom, max_y = "top", None, None, baseline
    reps = []
    for f in valid:
        y = f["hip_y"]
        if state == "top":
            if y > descent_threshold:
                state, start, max_y = "descending", f["timestamp"], y
        elif state == "descending":
            if y > max_y:
                max_y, bottom = y, f["timestamp"]
            if y >= bottom_threshold:
                state = "bottom"
        elif state == "bottom":
            if y > max_y:
                max_y, bottom = y, f["timestamp"]
            elif y < max_y - min_depth_delta * 0.25:
                state = "ascending"
        elif state == "ascending":
            if y > max_y:
                max_y, bottom, state = y, f["timestamp"], "bottom"
            elif y <= baseline + min_depth_delta * 0.15:
                reps.append({"start": start, "bottom": bottom, "end": f["timestamp"]})
                state, start, bottom, max_y = "top", None, None, baseline
    return reps

from assessment.rule_engine import assess_depth

def point(y, visibility=0.95): return {"x": 10, "y": y, "visibility": visibility}

def test_hip_below_knee_meets_proxy():
    assert assess_depth(point(120), point(100))["status"] == "meets_standard"

def test_hip_above_knee_does_not_meet_proxy():
    assert assess_depth(point(90), point(110))["status"] == "does_not_meet_standard"

def test_missing_landmark_cannot_assess():
    assert assess_depth(None, point(100))["status"] == "cannot_assess"

def test_low_visibility_cannot_assess():
    assert assess_depth(point(120, .2), point(100))["status"] == "cannot_assess"

def test_rep_detector_finds_one_simple_cycle():
    from vision.rep_detection import detect_reps
    ys = [0.20, 0.20, 0.21, 0.24, 0.29, 0.34, 0.37, 0.34, 0.29, 0.24, 0.21, 0.20, 0.20]
    frames = [{"timestamp": i / 10, "hip_y": y, "confidence": .95} for i, y in enumerate(ys)]
    reps = detect_reps(frames, min_depth_delta=.035)
    assert len(reps) == 1
    assert reps[0]["start"] < reps[0]["bottom"] < reps[0]["end"]

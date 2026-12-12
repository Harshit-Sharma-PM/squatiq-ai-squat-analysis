from .skill_loader import load_skill

def assess_depth(hip, knee, visibility_threshold=0.55):
    """Image-space proxy only. Hip below knee means larger y in image coordinates.
    This is not a calibrated anatomical hip-crease/patella measurement.
    """
    if not hip or not knee:
        return {"status": "cannot_assess", "reason": "Required hip or knee landmark missing."}
    if min(hip.get("visibility", 0), knee.get("visibility", 0)) < visibility_threshold:
        return {"status": "cannot_assess", "reason": "Landmark visibility is below the configured threshold."}
    if abs(hip["y"] - knee["y"]) < 2:
        return {"status": "cannot_assess", "reason": "Landmark ordering is too close to distinguish reliably."}
    status = "meets_standard" if hip["y"] > knee["y"] else "does_not_meet_standard"
    return {"status": status, "measurement": {"hip_y_px": round(hip["y"], 1), "knee_y_px": round(knee["y"], 1), "image_space_delta_px": round(hip["y"]-knee["y"], 1)},
            "reason": "Image-space landmark ordering proxy; anatomical hip crease and patella are not directly segmented."}

def build_assessment(pose_frames, reps, skill=None):
    skill = skill or load_skill()
    findings = []
    for i, rep in enumerate(reps, 1):
        candidates = [f for f in pose_frames if rep["start"] <= f["timestamp"] <= rep["end"]]
        if not candidates:
            depth = {"status": "cannot_assess", "reason": "No pose frames found in repetition interval."}
            bottom_frame = None
        else:
            bottom_frame = max(candidates, key=lambda f: f.get("hip_y", -1))
            depth = assess_depth(bottom_frame.get("hip"), bottom_frame.get("knee"))
        criterion = next(c for c in skill["criteria"] if c["id"] == "SQ001")
        findings.append({"rep": i, "criterion_id": criterion["id"], "criterion": criterion["name"],
            "status": depth["status"], "timestamp": bottom_frame["timestamp"] if bottom_frame else rep.get("bottom"),
            "source_pages": criterion["source_pages"], "evidence": depth.get("measurement"), "reason": depth["reason"]})
    for c in skill["criteria"]:
        if c["id"] != "SQ001":
            findings.append({"rep": None, "criterion_id": c["id"], "criterion": c["name"],
                "status": "cannot_assess", "timestamp": None, "source_pages": c["source_pages"],
                "evidence": None, "reason": "This MVP does not yet collect sufficient validated evidence for this criterion."})
    return {"skill_id": skill["skill"]["id"], "skill_version": skill["skill"]["version"], "findings": findings}

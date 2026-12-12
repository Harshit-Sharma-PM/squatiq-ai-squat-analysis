def explain_finding(finding):
    """Deterministic safe fallback. Optional LLM may paraphrase this text only."""
    status = finding["status"]
    if status == "meets_standard":
        return "The visible hip and knee landmarks meet the configured image-space depth proxy in this frame. This is not a calibrated anatomical measurement."
    if status == "does_not_meet_standard":
        return "The visible hip landmark does not appear below the knee landmark in this frame. Review the annotated frame; landmark placement and camera angle can affect this estimate."
    return "This criterion cannot be assessed reliably from the available video evidence. Record a clearer side view or use an additional camera angle where appropriate."

import math

def midpoint(a, b):
    if not a or not b: return None
    return {"x": (a["x"] + b["x"]) / 2, "y": (a["y"] + b["y"]) / 2, "visibility": min(a.get("visibility", 1), b.get("visibility", 1))}

def angle_at(a, b, c):
    """Angle ABC in degrees; returns None for missing/degenerate points."""
    if not all((a, b, c)): return None
    v1 = (a["x"] - b["x"], a["y"] - b["y"])
    v2 = (c["x"] - b["x"], c["y"] - b["y"])
    n1, n2 = math.hypot(*v1), math.hypot(*v2)
    if n1 == 0 or n2 == 0: return None
    dot = max(-1.0, min(1.0, (v1[0]*v2[0] + v1[1]*v2[1])/(n1*n2)))
    return math.degrees(math.acos(dot))

def torso_angle_from_horizontal(shoulder, hip):
    if not shoulder or not hip: return None
    dx, dy = shoulder["x"] - hip["x"], shoulder["y"] - hip["y"]
    return abs(math.degrees(math.atan2(dy, dx)))

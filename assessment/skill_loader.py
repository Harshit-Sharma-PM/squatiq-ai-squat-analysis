from pathlib import Path
import yaml

def load_skill(path=None):
    path = Path(path) if path else Path(__file__).resolve().parents[1] / "skills" / "low_bar_squat_assessment.yaml"
    with path.open(encoding="utf-8") as f:
        data = yaml.safe_load(f)
    if not data or "skill" not in data or "criteria" not in data:
        raise ValueError("Invalid assessment skill YAML")
    return data

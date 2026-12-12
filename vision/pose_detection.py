import cv2
import mediapipe as mp

POSE_NAMES = {"nose": 0, "left_shoulder": 11, "right_shoulder": 12,
              "left_elbow": 13, "right_elbow": 14, "left_wrist": 15,
              "right_wrist": 16, "left_hip": 23, "right_hip": 24,
              "left_knee": 25, "right_knee": 26, "left_ankle": 27,
              "right_ankle": 28, "left_heel": 29, "right_heel": 30,
              "left_foot_index": 31, "right_foot_index": 32}

class PoseEstimator:
    def __init__(self, min_detection_confidence=0.5, min_tracking_confidence=0.5):
        self.mp_pose = mp.solutions.pose
        self.pose = self.mp_pose.Pose(static_image_mode=False, model_complexity=1,
            min_detection_confidence=min_detection_confidence,
            min_tracking_confidence=min_tracking_confidence)

    def process(self, bgr_frame):
        rgb = cv2.cvtColor(bgr_frame, cv2.COLOR_BGR2RGB)
        result = self.pose.process(rgb)
        if not result.pose_landmarks:
            return None
        h, w = bgr_frame.shape[:2]
        points = {}
        for name, idx in POSE_NAMES.items():
            lm = result.pose_landmarks.landmark[idx]
            points[name] = {"x": lm.x * w, "y": lm.y * h, "visibility": float(lm.visibility)}
        return points

    def close(self):
        self.pose.close()

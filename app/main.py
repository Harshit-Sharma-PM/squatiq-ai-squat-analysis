import json, tempfile, os
from pathlib import Path
import cv2
import streamlit as st
from vision.video_io import inspect_video, iter_frames
from vision.pose_detection import PoseEstimator
from vision.geometry import midpoint, torso_angle_from_horizontal
from vision.rep_detection import detect_reps
from assessment.rule_engine import build_assessment
from assessment.feedback import explain_finding

st.set_page_config(page_title="SquatIQ | AI Squat Analysis", page_icon="🏋️", layout="wide")
st.title("🏋️ SquatIQ")
st.caption("Evidence-led low-bar squat review · Local-first prototype")
st.info("This prototype provides movement-analysis assistance, not medical advice, injury prediction or a substitute for a qualified coach.")
with st.sidebar:
    st.header("Recording guidance")
    st.markdown("- Record from a fixed side view.\n- Keep the full body and bar visible.\n- Use good lighting.\n- Avoid other people crossing the frame.\n- MP4/MOV/AVI/MKV supported.")
    st.caption("Video is processed locally. Temporary processing files are removed after normal completion; abrupt termination may bypass cleanup. Avoid sensitive footage.")

uploaded = st.file_uploader("Upload a side-view squat video", type=["mp4", "mov", "avi", "mkv"])
if uploaded:
    suffix = Path(uploaded.name).suffix.lower()
    with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
        tmp.write(uploaded.getbuffer())
        video_path = tmp.name
    try:
        meta = inspect_video(video_path)
        c1,c2,c3,c4 = st.columns(4)
        c1.metric("Duration", f"{meta['duration']:.1f}s")
        c2.metric("Frame rate", f"{meta['fps']:.1f} fps")
        c3.metric("Resolution", f"{meta['width']} × {meta['height']}")
        c4.metric("Frames", f"{meta['frames']}")
        st.video(uploaded)
        if st.button("Analyse squat", type="primary"):
            progress = st.progress(0, text="Extracting frames and estimating pose…")
            pose = PoseEstimator()
            rows, annotated = [], []
            try:
                frame_items = list(iter_frames(video_path, sample_fps=10, max_frames=500))
                total = max(1, len(frame_items))
                for i,(frame_no,timestamp,frame) in enumerate(frame_items):
                    pts = pose.process(frame)
                    if pts:
                        left_vis = min(pts['left_hip']['visibility'], pts['left_knee']['visibility'])
                        right_vis = min(pts['right_hip']['visibility'], pts['right_knee']['visibility'])
                        side = 'left' if left_vis >= right_vis else 'right'
                        hip, knee = pts[f'{side}_hip'], pts[f'{side}_knee']
                        hip_mid = midpoint(pts['left_hip'], pts['right_hip'])
                        shoulder_mid = midpoint(pts['left_shoulder'], pts['right_shoulder'])
                        rows.append({'timestamp': timestamp, 'hip_y': hip_mid['y']/meta['height'],
                                     'confidence': min(hip_mid['visibility'], shoulder_mid['visibility']),
                                     'hip': hip, 'knee': knee, 'shoulder': shoulder_mid,
                                     'torso_angle': torso_angle_from_horizontal(shoulder_mid, hip_mid)})
                        draw = frame.copy()
                        for name in ['left_shoulder','right_shoulder','left_hip','right_hip','left_knee','right_knee','left_ankle','right_ankle']:
                            p=pts[name]
                            if p['visibility'] > .35:
                                cv2.circle(draw,(int(p['x']),int(p['y'])),6,(50,220,120),-1)
                        cv2.putText(draw, f"{timestamp:.2f}s", (20,35), cv2.FONT_HERSHEY_SIMPLEX,.8,(0,255,255),2)
                        annotated.append(cv2.cvtColor(draw,cv2.COLOR_BGR2RGB))
                    progress.progress((i+1)/total, text=f"Analysing frame {i+1}/{total}")
            finally:
                pose.close()
            reps = detect_reps(rows)
            result = build_assessment(rows, reps)
            st.session_state['result'] = result
            st.session_state['annotated'] = annotated
            st.session_state['reps'] = reps
            progress.empty()
    except Exception as e:
        st.error(f"Video processing error: {e}")
    finally:
        try:
            os.unlink(video_path)
        except OSError:
            pass

if 'result' in st.session_state:
    result=st.session_state['result']
    st.divider()
    st.header("Assessment results")
    st.caption(f"Assessment skill: {result['skill_id']} · v{result['skill_version']}")
    st.metric("Movement cycles detected", len(st.session_state['reps']))
    if not st.session_state['reps']:
        st.warning("No complete squat cycles were detected. Try a longer, fixed side-view recording with the full body visible.")
    for f in result['findings']:
        label = f"{f['criterion_id']} · {f['criterion'].replace('_',' ').title()}" + (f" · Rep {f['rep']}" if f['rep'] else "")
        with st.expander(label, expanded=(f['criterion_id']=='SQ001')):
            status_label={'meets_standard':'Meets image-space proxy','does_not_meet_standard':'Does not meet image-space proxy','cannot_assess':'Cannot assess'}[f['status']]
            st.write(f"**Result:** {status_label}")
            st.write(explain_finding(f))
            st.write(f"**Reference pages:** {', '.join(map(str,f['source_pages']))}")
            if f['timestamp'] is not None:
                st.write(f"**Evidence timestamp:** {f['timestamp']:.2f}s")
            if f['evidence']:
                st.json(f['evidence'])
            st.caption(f['reason'])
    if st.session_state.get('annotated'):
        st.subheader("Annotated frame samples")
        frames=st.session_state['annotated']
        cols=st.columns(min(3,len(frames)))
        for i,frame in enumerate(frames[::max(1,len(frames)//3)][:3]):
            cols[i].image(frame, use_container_width=True)
    st.download_button("Download assessment JSON", json.dumps(result,indent=2), file_name="squatiq_assessment.json", mime="application/json")

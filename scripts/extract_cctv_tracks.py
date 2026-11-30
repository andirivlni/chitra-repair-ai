import cv2
import json
import os
from ultralytics import YOLO

def main():
    video_path = "video/cctv workshop 2.mp4"
    model_path = "mod2.pt"
    output_json = "public/cctv-detections-track.json"

    print("Loading model mod2.pt...")
    model = YOLO(model_path)
    
    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        print(f"Error: Cannot open {video_path}")
        return

    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    width = cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 1920.0
    height = cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 1080.0
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    print(f"Video: {width}x{height} @ {fps} FPS, Total: {total_frames} frames ({round(total_frames/fps, 1)}s)")

    # Sample every 1.0 second (30 frames stride)
    stride = int(fps)
    timeline = []
    
    frame_idx = 0
    sampled_count = 0

    while True:
        ret, frame = cap.read()
        if not ret:
            break

        if frame_idx % stride == 0:
            timestamp_sec = round(frame_idx / fps, 2)
            # Fast inference with image size 640
            results = model.predict(frame, imgsz=640, conf=0.40, verbose=False)
            boxes_data = []

            if results and len(results) > 0 and results[0].boxes:
                boxes = results[0].boxes
                for i, box in enumerate(boxes):
                    cls_id = int(box.cls[0].item())
                    label = model.names[cls_id]
                    conf = float(box.conf[0].item())
                    xyxy = box.xyxy[0].tolist()

                    x1_pct = (xyxy[0] / width) * 100.0
                    y1_pct = (xyxy[1] / height) * 100.0
                    x2_pct = (xyxy[2] / width) * 100.0
                    y2_pct = (xyxy[3] / height) * 100.0
                    w_pct = x2_pct - x1_pct
                    h_pct = y2_pct - y1_pct

                    # Filter out tiny noise
                    if w_pct < 1.5 or h_pct < 3.0:
                        continue

                    boxes_data.append({
                        "id": f"det-{frame_idx}-{i}",
                        "trackId": f"T-0{i+1}",
                        "label": label,
                        "confidence": round(conf, 2),
                        "x": round(x1_pct, 1),
                        "y": round(y1_pct, 1),
                        "w": round(w_pct, 1),
                        "h": round(h_pct, 1),
                    })

            timeline.append({
                "time": timestamp_sec,
                "boxes": boxes_data
            })
            sampled_count += 1
            if sampled_count % 15 == 0:
                print(f"Progress: {timestamp_sec}s / {round(total_frames/fps, 1)}s ({sampled_count} pts)")

        frame_idx += 1

    cap.release()

    os.makedirs(os.path.dirname(output_json), exist_ok=True)
    with open(output_json, "w") as fp:
        json.dump({
            "video": "cctv workshop 2.mp4",
            "fps": fps,
            "duration": round(total_frames / fps, 2),
            "timeline": timeline
        }, fp, indent=2)

    print(f"Finished! Exported {len(timeline)} timeline points to {output_json}")

if __name__ == "__main__":
    main()

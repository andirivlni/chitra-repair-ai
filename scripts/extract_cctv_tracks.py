import collections
import json
import math
import os
from typing import Any
import cv2
from ultralytics import YOLO


def box_iou(a: dict[str, Any], b: dict[str, Any]) -> float:
    ax1, ay1, ax2, ay2 = a["x"], a["y"], a["x"] + a["w"], a["y"] + a["h"]
    bx1, by1, bx2, by2 = b["x"], b["y"], b["x"] + b["w"], b["y"] + b["h"]
    ix = max(0.0, min(ax2, bx2) - max(ax1, bx1))
    iy = max(0.0, min(ay2, by2) - max(ay1, by1))
    inter = ix * iy
    if inter <= 0.0:
        return 0.0
    union = (a["w"] * a["h"]) + (b["w"] * b["h"]) - inter
    return inter / union if union > 0.0 else 0.0


def suppress_cross_class_overlaps(
    items: list[dict[str, Any]], iou_thresh: float = 0.45
) -> list[dict[str, Any]]:
    """Keep only the highest-confidence box when multiple classes overlap on the same person."""
    ordered = sorted(items, key=lambda item: item["confidence"], reverse=True)
    kept: list[dict[str, Any]] = []
    for cand in ordered:
        if any(box_iou(cand, prev) > iou_thresh for prev in kept):
            continue
        kept.append(cand)
    return kept


def assign_stable_track_ids(timeline: list[dict[str, Any]]) -> None:
    """Ensure every box has a spatially continuous trackId across frames even if ByteTrack drops."""
    next_id = 1
    active_tracks: list[dict[str, Any]] = []

    for frame_idx, pt in enumerate(timeline):
        used_tracks: set[str] = set()
        for box in pt["boxes"]:
            cx = box["x"] + box["w"] / 2.0
            cy = box["y"] + box["h"] / 2.0
            raw_tid = box.get("rawTrackId")

            matched = None
            if raw_tid is not None:
                for tr in active_tracks:
                    if tr["rawTrackId"] == raw_tid and frame_idx - tr["lastSeen"] <= 4:
                        matched = tr
                        break

            if matched is None:
                best_dist = 4.5
                for tr in active_tracks:
                    if tr["trackId"] in used_tracks or frame_idx - tr["lastSeen"] > 4:
                        continue
                    dist = math.hypot(cx - tr["cx"], cy - tr["cy"])
                    if dist < best_dist:
                        best_dist = dist
                        matched = tr

            if matched is None:
                tid = f"T-{next_id:02d}"
                next_id += 1
                matched = {
                    "trackId": tid,
                    "rawTrackId": raw_tid,
                    "cx": cx,
                    "cy": cy,
                    "lastSeen": frame_idx,
                }
                active_tracks.append(matched)
            else:
                matched["cx"] = cx
                matched["cy"] = cy
                matched["lastSeen"] = frame_idx
                if raw_tid is not None:
                    matched["rawTrackId"] = raw_tid

            used_tracks.add(matched["trackId"])
            box["trackId"] = matched["trackId"]

        active_tracks = [tr for tr in active_tracks if frame_idx - tr["lastSeen"] <= 8]


def smooth_timeline_labels(timeline: list[dict[str, Any]]) -> None:
    """Stabilize labels per trackId using confidence-weighted sliding temporal window + hysteresis."""
    track_history: dict[str, dict[int, dict[str, Any]]] = collections.defaultdict(dict)
    for idx, pt in enumerate(timeline):
        for box in pt["boxes"]:
            track_history[box["trackId"]][idx] = box

    weights = {0: 1.4, -1: 1.1, 1: 1.1, -2: 0.8, 2: 0.8}
    prev_label_by_track: dict[str, str] = {}

    for idx, pt in enumerate(timeline):
        for box in pt["boxes"]:
            tid = box["trackId"]
            hist = track_history[tid]
            scores: dict[str, float] = collections.defaultdict(float)
            label_confs: dict[str, list[float]] = collections.defaultdict(list)

            for offset, w in weights.items():
                neighbor = hist.get(idx + offset)
                if neighbor is not None:
                    lbl = neighbor["rawLabel"]
                    conf = neighbor["rawConfidence"]
                    scores[lbl] += w * conf
                    label_confs[lbl].append(conf)

            ranked = sorted(scores.items(), key=lambda kv: kv[1], reverse=True)
            best_label, best_score = ranked[0]
            prev_label = prev_label_by_track.get(tid)

            # Hysteresis: avoid single-step flips unless margin > 15%
            if prev_label and prev_label != best_label and prev_label in scores:
                if best_score < scores[prev_label] * 1.15:
                    best_label = prev_label

            prev_label_by_track[tid] = best_label
            box["label"] = best_label
            if best_label in label_confs:
                box["confidence"] = round(
                    sum(label_confs[best_label]) / len(label_confs[best_label]), 2
                )

    # Strip helper fields only after all window lookups finish
    for pt in timeline:
        for box in pt["boxes"]:
            box.pop("rawTrackId", None)
            box.pop("rawLabel", None)
            box.pop("rawConfidence", None)


def process_video(
    source_video: str,
    web_video_label: str,
    output_json: str,
    model_path: str = "cv-engine/weights/exp-5.pt",
    sample_interval_sec: float = 0.5,
    imgsz: int = 768,
) -> None:
    model = YOLO(model_path)
    cap = cv2.VideoCapture(source_video)
    if not cap.isOpened():
        raise RuntimeError(f"Cannot open {source_video}")

    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    width = cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 1920.0
    height = cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 1080.0
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    stride = max(1, int(round(fps * sample_interval_sec)))

    print(
        f"[{web_video_label}] {int(width)}x{int(height)} @ {fps:.1f}fps, "
        f"{total_frames} frames, stride={stride}, imgsz={imgsz}"
    )

    timeline: list[dict[str, Any]] = []
    frame_idx = 0

    while True:
        ret, frame = cap.read()
        if not ret:
            break
        if frame_idx % stride == 0:
            t = round(frame_idx / fps, 2)
            results = model.track(
                frame,
                imgsz=imgsz,
                conf=0.35,
                iou=0.45,
                agnostic_nms=True,
                persist=True,
                tracker="bytetrack.yaml",
                verbose=False,
            )
            raw_items: list[dict[str, Any]] = []
            if results and len(results) > 0 and results[0].boxes is not None:
                boxes = results[0].boxes
                ids = (
                    boxes.id.int().tolist()
                    if boxes.id is not None
                    else [None] * len(boxes)
                )
                for i, box in enumerate(boxes):
                    cls_id = int(box.cls[0].item())
                    label = model.names[cls_id]
                    conf = float(box.conf[0].item())
                    x1, y1, x2, y2 = box.xyxy[0].tolist()
                    x_pct = (x1 / width) * 100.0
                    y_pct = (y1 / height) * 100.0
                    w_pct = ((x2 - x1) / width) * 100.0
                    h_pct = ((y2 - y1) / height) * 100.0
                    if w_pct < 1.5 or h_pct < 3.0:
                        continue
                    raw_items.append(
                        {
                            "id": f"det-{frame_idx}-{i}",
                            "rawTrackId": ids[i],
                            "rawLabel": label,
                            "rawConfidence": conf,
                            "label": label,
                            "confidence": round(conf, 2),
                            "x": round(x_pct, 1),
                            "y": round(y_pct, 1),
                            "w": round(w_pct, 1),
                            "h": round(h_pct, 1),
                        }
                    )

            deduped = suppress_cross_class_overlaps(raw_items, iou_thresh=0.45)
            timeline.append({"time": t, "boxes": deduped})
            if len(timeline) % 50 == 0:
                print(f"  processed {len(timeline)} points ({t:.1f}s)")

        frame_idx += 1

    cap.release()
    assign_stable_track_ids(timeline)
    smooth_timeline_labels(timeline)

    os.makedirs(os.path.dirname(output_json), exist_ok=True)
    payload = {
        "video": web_video_label,
        "fps": 10.0,
        "duration": round(total_frames / fps, 2),
        "timeline": timeline,
    }
    with open(output_json, "w", encoding="utf-8") as fp:
        json.dump(payload, fp, separators=(",", ":"))

    counts = collections.Counter(b["label"] for p in timeline for b in p["boxes"])
    print(
        f"  done: {len(timeline)} pts, {sum(counts.values())} boxes, "
        f"classes={dict(counts)} -> {output_json}"
    )


def main() -> None:
    targets = [
        (
            "public/video/repair-ws-1.mp4",
            "public/video/repair-ws-1.mp4",
            "public/cctv-detections-track-ws1.json",
        ),
        (
            "public/video/repair-ws-2.mp4",
            "public/video/repair-ws-2.mp4",
            "public/cctv-detections-track-ws2.json",
        ),
    ]
    for src, web_vid, out_json in targets:
        if os.path.exists(src):
            process_video(src, web_vid, out_json)


if __name__ == "__main__":
    main()

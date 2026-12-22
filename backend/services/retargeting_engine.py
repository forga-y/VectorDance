"""
Motion Retargeting Engine & Quality Evaluator.
Implements Strategy Pattern for adapting canonical Motion Data v1.0 across
distinct SVG Character Rigs (proportion scaling, joint limits, exaggeration, occlusion order).
"""
from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Any, Dict, List, Tuple


def _clamp(value: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, value))


class RetargetStrategy(ABC):
    @abstractmethod
    def retarget_frame(
        self,
        frame: Dict[str, Any],
        rig_spec: Dict[str, Any],
        exaggeration: float,
    ) -> Dict[str, Any]:
        """Adapt a single canonical MotionFrame to the target character rig."""


class StandardHumanoidStrategy(RetargetStrategy):
    """Balanced anatomical mapping respecting character joint ranges."""

    def retarget_frame(
        self,
        frame: Dict[str, Any],
        rig_spec: Dict[str, Any],
        exaggeration: float,
    ) -> Dict[str, Any]:
        limits: Dict[str, Tuple[float, float]] = rig_spec.get("joint_limits", {})
        ext_gains: Dict[str, float] = (rig_spec.get("extensions") or {}).get("joint_gain") or {}
        gain = _clamp(exaggeration, 0.5, 1.6)
        joints = frame.get("joints", {})
        adapted: Dict[str, float] = {}
        clamped_joints: List[str] = []

        for joint, angle in joints.items():
            ext_mult = _clamp(float(ext_gains.get(joint, 1.0)), 0.4, 1.8)
            scaled = float(angle) * gain * ext_mult
            lo, hi = limits.get(joint, (-175.0, 175.0))
            bounded = _clamp(scaled, float(lo), float(hi))
            if abs(bounded - scaled) > 0.5:
                clamped_joints.append(joint)
            adapted[joint] = round(bounded, 2)

        root = dict(frame.get("root", {}))
        prop_scale = float(rig_spec.get("root_motion_scale", 1.0))
        root["x"] = round(0.5 + (float(root.get("x", 0.5)) - 0.5) * prop_scale, 4)
        root["y"] = round(0.54 + (float(root.get("y", 0.54)) - 0.54) * prop_scale, 4)

        return {
            "t": frame["t"],
            "root": root,
            "joints": adapted,
            "clamped_joints": clamped_joints,
            "confidence": frame.get("confidence", {}),
            "is_keyframe": frame.get("is_keyframe", False),
            "events": frame.get("events", []),
            "limb_depths": frame.get("limb_depths", {}),
            "hand_gestures": frame.get("hand_gestures", {"left": "relaxed", "right": "relaxed"}),
        }


class ChibiExaggeratedStrategy(RetargetStrategy):
    """
    Q-style character adaptation: larger head, shorter limbs.
    Amplifies shoulder/hip arcs & head bounce while tightly guarding elbow/knee overlap.
    """

    def retarget_frame(
        self,
        frame: Dict[str, Any],
        rig_spec: Dict[str, Any],
        exaggeration: float,
    ) -> Dict[str, Any]:
        limits: Dict[str, Tuple[float, float]] = rig_spec.get("joint_limits", {})
        ext_gains: Dict[str, float] = (rig_spec.get("extensions") or {}).get("joint_gain") or {}
        gain = _clamp(exaggeration * 1.18, 0.6, 1.75)
        joints = frame.get("joints", {})
        adapted: Dict[str, float] = {}
        clamped_joints: List[str] = []

        for joint, angle in joints.items():
            mult = gain * _clamp(float(ext_gains.get(joint, 1.0)), 0.4, 1.8)
            if joint in ("left_shoulder", "right_shoulder", "head_tilt"):
                mult *= 1.12
            elif joint in ("left_knee", "right_knee"):
                mult *= 0.92
            scaled = float(angle) * mult
            lo, hi = limits.get(joint, (-175.0, 175.0))
            bounded = _clamp(scaled, float(lo), float(hi))
            if abs(bounded - scaled) > 0.5:
                clamped_joints.append(joint)
            adapted[joint] = round(bounded, 2)

        root = dict(frame.get("root", {}))
        prop_scale = float(rig_spec.get("root_motion_scale", 0.85))
        root["x"] = round(0.5 + (float(root.get("x", 0.5)) - 0.5) * prop_scale, 4)
        root["y"] = round(0.56 + (float(root.get("y", 0.56)) - 0.56) * prop_scale * 1.15, 4)

        return {
            "t": frame["t"],
            "root": root,
            "joints": adapted,
            "clamped_joints": clamped_joints,
            "confidence": frame.get("confidence", {}),
            "is_keyframe": frame.get("is_keyframe", False),
            "events": frame.get("events", []),
            "limb_depths": frame.get("limb_depths", {}),
            "hand_gestures": frame.get("hand_gestures", {"left": "relaxed", "right": "relaxed"}),
        }


class MechaConstrainedStrategy(RetargetStrategy):
    """Articulated geometric character with crisp mechanical detents and strict joint stops."""

    def retarget_frame(
        self,
        frame: Dict[str, Any],
        rig_spec: Dict[str, Any],
        exaggeration: float,
    ) -> Dict[str, Any]:
        limits: Dict[str, Tuple[float, float]] = rig_spec.get("joint_limits", {})
        ext_gains: Dict[str, float] = (rig_spec.get("extensions") or {}).get("joint_gain") or {}
        gain = _clamp(exaggeration * 0.92, 0.5, 1.35)
        joints = frame.get("joints", {})
        adapted: Dict[str, float] = {}
        clamped_joints: List[str] = []

        for joint, angle in joints.items():
            ext_mult = _clamp(float(ext_gains.get(joint, 1.0)), 0.4, 1.8)
            scaled = float(angle) * gain * ext_mult
            lo, hi = limits.get(joint, (-145.0, 145.0))
            bounded = _clamp(scaled, float(lo), float(hi))
            if abs(bounded - scaled) > 0.5:
                clamped_joints.append(joint)
            adapted[joint] = round(bounded, 2)

        root = dict(frame.get("root", {}))
        prop_scale = float(rig_spec.get("root_motion_scale", 0.9))
        root["x"] = round(0.5 + (float(root.get("x", 0.5)) - 0.5) * prop_scale, 4)
        root["y"] = round(0.54 + (float(root.get("y", 0.54)) - 0.54) * prop_scale, 4)

        return {
            "t": frame["t"],
            "root": root,
            "joints": adapted,
            "clamped_joints": clamped_joints,
            "confidence": frame.get("confidence", {}),
            "is_keyframe": frame.get("is_keyframe", False),
            "events": frame.get("events", []),
            "limb_depths": frame.get("limb_depths", {}),
            "hand_gestures": frame.get("hand_gestures", {"left": "relaxed", "right": "relaxed"}),
        }


class RetargetingEngine:
    STRATEGIES: Dict[str, RetargetStrategy] = {
        "standard": StandardHumanoidStrategy(),
        "chibi": ChibiExaggeratedStrategy(),
        "mecha": MechaConstrainedStrategy(),
    }

    def retarget_sequence(
        self,
        motion_data: Dict[str, Any],
        rig_spec: Dict[str, Any],
        exaggeration: float = 1.0,
    ) -> Dict[str, Any]:
        profile = str(rig_spec.get("retarget_profile", "standard"))
        strategy = self.STRATEGIES.get(profile, self.STRATEGIES["standard"])
        frames = motion_data.get("frames", [])
        retargeted_frames = [
            strategy.retarget_frame(frame, rig_spec, exaggeration) for frame in frames
        ]
        quality = self.evaluate_quality(frames, retargeted_frames)

        return {
            "rig_id": rig_spec.get("id", "custom_rig"),
            "profile": profile,
            "exaggeration": exaggeration,
            "frames": retargeted_frames,
            "quality_report": quality,
        }

    def evaluate_quality(
        self, source_frames: List[Dict[str, Any]], target_frames: List[Dict[str, Any]]
    ) -> Dict[str, Any]:
        if not source_frames or not target_frames:
            return {
                "pose_fidelity": 0.0,
                "temporal_smoothness": 0.0,
                "joint_limit_clamps": 0,
                "mean_confidence": 0.0,
                "keyframe_ratio": 0.0,
            }

        total_diff = 0.0
        angle_count = 0
        clamp_events = 0
        conf_sum = 0.0
        conf_count = 0
        keyframe_count = 0

        for src, tgt in zip(source_frames, target_frames):
            if src.get("is_keyframe"):
                keyframe_count += 1
            clamp_events += len(tgt.get("clamped_joints", []))
            for k, val in src.get("joints", {}).items():
                tgt_val = tgt.get("joints", {}).get(k, val)
                total_diff += abs(float(val) - float(tgt_val))
                angle_count += 1
            for _, c in src.get("confidence", {}).items():
                conf_sum += float(c)
                conf_count += 1

        # Compute jerk / frame-to-frame smoothness
        jerk_sum = 0.0
        jerk_count = 0
        for i in range(1, len(target_frames) - 1):
            f0, f1, f2 = target_frames[i - 1], target_frames[i], target_frames[i + 1]
            for j in ("left_shoulder", "right_shoulder", "left_hip", "right_hip"):
                a0 = float(f0["joints"].get(j, 0.0))
                a1 = float(f1["joints"].get(j, 0.0))
                a2 = float(f2["joints"].get(j, 0.0))
                jerk_sum += abs((a2 - a1) - (a1 - a0))
                jerk_count += 1

        mean_err = total_diff / max(1, angle_count)
        pose_fidelity = round(_clamp(100.0 - mean_err * 0.65, 0.0, 100.0), 1)
        mean_jerk = jerk_sum / max(1, jerk_count)
        temporal_smoothness = round(_clamp(100.0 - mean_jerk * 1.4, 0.0, 100.0), 1)
        mean_conf = round((conf_sum / max(1, conf_count)) * 100.0, 1)

        return {
            "pose_fidelity": pose_fidelity,
            "temporal_smoothness": temporal_smoothness,
            "joint_limit_clamps": clamp_events,
            "mean_confidence": mean_conf,
            "keyframe_ratio": round((keyframe_count / len(source_frames)) * 100.0, 1),
        }

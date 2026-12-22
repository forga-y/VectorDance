"""
Character Rig Schema v1.0 Validator & Extension Specification.
"""
from __future__ import annotations

import re
from typing import Any, Dict, List, Tuple

CHARACTER_SCHEMA_VERSION = "vd-character-rig/1.0"

PROPORTION_BOUNDS: Dict[str, Tuple[float, float]] = {
    "headRadius": (12.0, 54.0),
    "torsoHeight": (42.0, 135.0),
    "shoulderWidth": (26.0, 86.0),
    "hipWidth": (20.0, 68.0),
    "upperArmLength": (26.0, 80.0),
    "forearmLength": (24.0, 76.0),
    "thighLength": (30.0, 96.0),
    "shinLength": (28.0, 92.0),
    "limbThickness": (6.0, 24.0),
}

REQUIRED_JOINTS = (
    "spine_tilt",
    "head_tilt",
    "left_shoulder",
    "left_elbow",
    "right_shoulder",
    "right_elbow",
    "left_hip",
    "left_knee",
    "left_ankle",
    "right_hip",
    "right_knee",
    "right_ankle",
)

VALID_SLOTS = {
    "head",
    "torso",
    "upper_arm",
    "forearm",
    "thigh",
    "shin",
    "shoe",
    "accessory",
    "hand_relaxed",
    "hand_open",
    "hand_orchid",
    "hand_point",
    "hand_fist",
}

SAFE_PATH_RE = re.compile(r"^[MmLlHhVvCcSsQqTtAaZz0-9.,+\-\sEe]+$")


def validate_character_rig(payload: Any) -> Dict[str, Any]:
    issues: List[Dict[str, str]] = []
    if not isinstance(payload, dict):
        return {
            "valid": False,
            "issues": [{"level": "error", "field": "root", "message": "Rig payload must be a JSON object"}],
            "detected_slots": [],
        }

    name = str(payload.get("name") or "").strip()
    if not name:
        issues.append({"level": "error", "field": "name", "message": "Missing character name"})

    props = payload.get("proportions")
    if not isinstance(props, dict):
        issues.append({"level": "error", "field": "proportions", "message": "Missing proportions block"})
    else:
        for key, (lo, hi) in PROPORTION_BOUNDS.items():
            val = props.get(key)
            if not isinstance(val, (int, float)):
                issues.append({"level": "error", "field": f"proportions.{key}", "message": f"Missing numeric proportions.{key}"})
            elif float(val) < lo or float(val) > hi:
                issues.append({"level": "error", "field": f"proportions.{key}", "message": f"{key}={val} out of range [{lo}, {hi}]"})

    limits = payload.get("joint_limits")
    if isinstance(limits, dict):
        for j in REQUIRED_JOINTS:
            if j in limits:
                lim = limits[j]
                if (
                    not isinstance(lim, list)
                    or len(lim) != 2
                    or not isinstance(lim[0], (int, float))
                    or not isinstance(lim[1], (int, float))
                    or float(lim[0]) >= float(lim[1])
                    or float(lim[0]) < -180
                    or float(lim[1]) > 180
                ):
                    issues.append({"level": "error", "field": f"joint_limits.{j}", "message": "Joint limit must satisfy -180 <= min < max <= 180"})

    detected_slots: List[str] = []
    custom_slots = payload.get("custom_slots")
    if isinstance(custom_slots, dict):
        for slot_name, slot_obj in custom_slots.items():
            if slot_name not in VALID_SLOTS:
                issues.append({"level": "warning", "field": f"custom_slots.{slot_name}", "message": f"Unknown slot '{slot_name}' ignored"})
                continue
            if not isinstance(slot_obj, dict) or not isinstance(slot_obj.get("paths"), list) or len(slot_obj["paths"]) == 0:
                issues.append({"level": "error", "field": f"custom_slots.{slot_name}", "message": "Slot must declare non-empty paths list"})
                continue
            valid_slot = True
            for idx, prim in enumerate(slot_obj["paths"]):
                d = str((prim or {}).get("d") or "").strip() if isinstance(prim, dict) else ""
                if not d or not SAFE_PATH_RE.match(d):
                    issues.append({"level": "error", "field": f"custom_slots.{slot_name}.paths[{idx}]", "message": "Unsafe or invalid SVG path command"})
                    valid_slot = False
            if valid_slot:
                detected_slots.append(slot_name)

    has_error = any(i["level"] == "error" for i in issues)
    return {
        "valid": not has_error,
        "schema_version": CHARACTER_SCHEMA_VERSION,
        "issues": issues,
        "detected_slots": detected_slots,
    }


def get_character_schema_spec() -> Dict[str, Any]:
    return {
        "schema_version": CHARACTER_SCHEMA_VERSION,
        "proportion_bounds": {k: list(v) for k, v in PROPORTION_BOUNDS.items()},
        "required_joints": list(REQUIRED_JOINTS),
        "supported_slots": sorted(VALID_SLOTS),
        "retarget_profiles": ["standard", "chibi", "mecha"],
        "extension_points": [
            "custom_slots (head, torso, upper_arm, forearm, thigh, shin, shoe, hand_*)",
            "extensions.joint_gain (per-joint gain multiplier hook)",
            "extensions.strategy_plugin (runtime kinematic hook)",
        ],
    }

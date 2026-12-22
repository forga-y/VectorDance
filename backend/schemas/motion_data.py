"""
Motion Data v1.0 Schema Definitions.
Independent intermediate representation decoupling Pose Estimation from SVG Character Rigs.
"""
from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Any, Dict, List


@dataclass
class Keypoint2D:
    name: str
    x: float
    y: float
    z: float = 0.0
    visibility: float = 1.0


@dataclass
class RawPoseFrame:
    timestamp: float  # VFR-safe exact timestamp in seconds
    keypoints: Dict[str, Keypoint2D]
    is_keyframe: bool = False


@dataclass
class MotionRoot:
    x: float
    y: float
    rotation: float
    facing: str = "front"  # front | left | right | back
    torso_scale: float = 1.0  # signed foreshortening in [-1, 1] for 2.5D turns


@dataclass
class MotionFrame:
    t: float
    root: MotionRoot
    joints: Dict[str, float]
    confidence: Dict[str, float]
    is_keyframe: bool = False
    occluded_joints: List[str] = field(default_factory=list)
    events: List[str] = field(default_factory=list)
    limb_depths: Dict[str, float] = field(default_factory=dict)
    hand_gestures: Dict[str, str] = field(
        default_factory=lambda: {"left": "relaxed", "right": "relaxed"}
    )


@dataclass
class MotionSourceMeta:
    duration: float
    fps: float
    timebase: str = "seconds"
    variable_frame_rate: bool = True
    pose_model: str = "mediapipe_pose_landmarker"
    title: str = "Untitled Choreography"
    vlm_modulated: bool = False


@dataclass
class MotionSkeletonMeta:
    type: str = "humanoid"
    coordinate_system: str = "normalized_body"
    version: str = "1.0"


@dataclass
class MotionData:
    version: str
    source: MotionSourceMeta
    skeleton: MotionSkeletonMeta
    frames: List[MotionFrame]

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)

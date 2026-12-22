"""
Pose Processing & Kinematic Solver.
Converts image-normalized raw pose landmarks into aspect-corrected,
body-normalized Motion Data v1.0 with:
- 33-pt foot/heel/toe ankle flexion angles
- Optional 42-pt hand gesture pass-through
- 2.5D torso foreshortening & Z-depth ordering
- Velocity-adaptive OneEuro Filter with ±180° angular unwrapping
- Closed-loop VLM semantic modulation (beat-hit locking & phase cutoff adaptation)
"""
from __future__ import annotations

import math
from typing import Any, Dict, List, Optional, Tuple

from backend.schemas.motion_data import (
    Keypoint2D,
    MotionData,
    MotionFrame,
    MotionRoot,
    MotionSkeletonMeta,
    MotionSourceMeta,
)


def _clamp(value: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, value))


def _angle_deg_aspect(
    ax: float, ay: float, bx: float, by: float, aspect_ratio: float
) -> float:
    """
    Compute true geometric vector angle in degrees relative to vertical downward axis (+Y),
    compensating for source video aspect ratio (width / height).
    """
    dx = (bx - ax) * aspect_ratio
    dy = by - ay
    return math.degrees(math.atan2(dx, dy))


def _normalize_angle_diff(target: float, parent: float) -> float:
    diff = (target - parent + 180.0) % 360.0 - 180.0
    return round(diff, 2)


def _unwrap_angle(prev_deg: float, curr_deg: float) -> float:
    """Keep angle continuous across +/-180 deg boundary so smoothing never flips."""
    diff = (curr_deg - prev_deg + 180.0) % 360.0 - 180.0
    return prev_deg + diff


class _OneEuroScalar:
    """Velocity-adaptive low-pass filter (Casiez et al., CHI 2012) for smooth yet snappy motion."""

    def __init__(self, min_cutoff: float = 1.6, beta: float = 0.04, d_cutoff: float = 1.0) -> None:
        self.min_cutoff = min_cutoff
        self.beta = beta
        self.d_cutoff = d_cutoff
        self.x_prev: Optional[float] = None
        self.dx_prev: float = 0.0
        self.t_prev: Optional[float] = None

    @staticmethod
    def _alpha(cutoff: float, dt: float) -> float:
        tau = 1.0 / (2.0 * math.pi * max(1e-4, cutoff))
        return 1.0 / (1.0 + tau / max(1e-4, dt))

    def filter(
        self,
        t: float,
        x: float,
        min_cutoff_override: Optional[float] = None,
        beta_override: Optional[float] = None,
    ) -> float:
        if self.x_prev is None or self.t_prev is None:
            self.x_prev = x
            self.t_prev = t
            self.dx_prev = 0.0
            return x

        dt = max(1e-3, t - self.t_prev)
        dx = (x - self.x_prev) / dt
        a_d = self._alpha(self.d_cutoff, dt)
        dx_hat = a_d * dx + (1.0 - a_d) * self.dx_prev

        mc = min_cutoff_override if min_cutoff_override is not None else self.min_cutoff
        bt = beta_override if beta_override is not None else self.beta
        cutoff = mc + bt * abs(dx_hat)
        a = self._alpha(cutoff, dt)
        x_hat = a * x + (1.0 - a) * self.x_prev

        self.x_prev = x_hat
        self.dx_prev = dx_hat
        self.t_prev = t
        return x_hat


class PoseProcessor:
    """Stateless kinematic pipeline from raw keypoints to Motion Data v1.0."""

    JOINT_NAMES = (
        "spine_tilt",
        "head_tilt",
        "left_shoulder",
        "left_elbow",
        "right_shoulder",
        "right_elbow",
        "left_hip",
        "left_knee",
        "right_hip",
        "right_knee",
        "left_ankle",
        "right_ankle",
    )

    def process_raw_sequence(
        self,
        raw_frames: List[Dict[str, Any]],
        source_meta: Dict[str, Any],
        smoothing_strength: float = 0.35,
        preserve_peaks: bool = True,
        vlm_context: Optional[Dict[str, Any]] = None,
    ) -> MotionData:
        if not raw_frames:
            raise ValueError("raw_frames cannot be empty")

        aspect_ratio = float(source_meta.get("aspect_ratio") or 1.0)
        aspect_ratio = _clamp(aspect_ratio, 0.35, 2.5)

        motion_frames: List[MotionFrame] = []
        sorted_frames = sorted(raw_frames, key=lambda f: float(f.get("t", 0.0)))

        # Anchor scale to median torso length and detect mirrored front-facing clips
        torso_lengths: List[float] = []
        signed_dx_samples: List[float] = []
        nose_dz_samples: List[float] = []
        for frame in sorted_frames:
            kp = frame.get("keypoints", {})
            ls = kp.get("left_shoulder")
            rs = kp.get("right_shoulder")
            lh = kp.get("left_hip")
            rh = kp.get("right_hip")
            nose = kp.get("nose")
            if ls and rs and lh and rh:
                sx = (ls["x"] + rs["x"]) * 0.5
                sy = (ls["y"] + rs["y"]) * 0.5
                hx = (lh["x"] + rh["x"]) * 0.5
                hy = (lh["y"] + rh["y"]) * 0.5
                dist = math.hypot((sx - hx) * aspect_ratio, sy - hy)
                if dist > 0.03:
                    torso_lengths.append(dist)
            ls_vis = float(ls.get("visibility", 1.0)) if ls else 0.0
            rs_vis = float(rs.get("visibility", 1.0)) if rs else 0.0
            nose_vis = float(nose.get("visibility", 0.0)) if nose else 0.0
            if ls and rs and ls_vis >= 0.45 and rs_vis >= 0.45:
                signed_dx_samples.append((float(ls["x"]) - float(rs["x"])) * aspect_ratio)
                if nose and nose_vis >= 0.5 and "z" in nose and "z" in ls and "z" in rs:
                    sz = 0.5 * (float(ls["z"]) + float(rs["z"]))
                    nose_dz_samples.append(float(nose["z"]) - sz)

        median_torso = sorted(torso_lengths)[len(torso_lengths) // 2] if torso_lengths else 0.22
        mirror_sign = 1.0
        if signed_dx_samples and nose_dz_samples:
            med_dx = sorted(signed_dx_samples)[len(signed_dx_samples) // 2]
            med_dz = sorted(nose_dz_samples)[len(nose_dz_samples) // 2]
            if med_dx < -0.02 and med_dz < -0.025:
                mirror_sign = -1.0

        for frame in sorted_frames:
            t = float(frame.get("t", 0.0))
            kp = frame.get("keypoints", {})
            motion_frames.append(
                self._solve_frame(t, kp, median_torso, aspect_ratio, frame, mirror_sign=mirror_sign)
            )

        repaired = self._repair_outliers(motion_frames)
        smoothed = self._one_euro_smooth(
            repaired,
            strength=_clamp(smoothing_strength, 0.0, 0.85),
            preserve_peaks=preserve_peaks,
            vlm_context=vlm_context,
        )
        self._detect_keyframes(smoothed, vlm_context=vlm_context)

        duration = float(source_meta.get("duration") or (smoothed[-1].t if smoothed else 0.0))
        fps = float(source_meta.get("fps") or 30.0)
        has_vlm_mod = bool(
            vlm_context and (vlm_context.get("phases") or vlm_context.get("events"))
        )

        return MotionData(
            version="1.0",
            source=MotionSourceMeta(
                duration=round(duration, 3),
                fps=round(fps, 2),
                timebase="seconds",
                variable_frame_rate=bool(source_meta.get("variable_frame_rate", True)),
                pose_model=str(source_meta.get("pose_model", "mediapipe_pose_landmarker")),
                title=str(source_meta.get("title", "Dance Sequence")),
                vlm_modulated=has_vlm_mod,
            ),
            skeleton=MotionSkeletonMeta(
                type="humanoid",
                coordinate_system="normalized_body",
                version="1.0",
            ),
            frames=smoothed,
        )

    def _solve_frame(
        self,
        t: float,
        kp: Dict[str, Dict[str, float]],
        median_torso: float,
        aspect_ratio: float,
        raw_frame: Dict[str, Any],
        mirror_sign: float = 1.0,
    ) -> MotionFrame:
        def get_pt(name: str, fallback: Tuple[float, float], vis_default: float = 0.2) -> Keypoint2D:
            raw = kp.get(name)
            if not raw:
                return Keypoint2D(name=name, x=fallback[0], y=fallback[1], z=0.0, visibility=vis_default)
            return Keypoint2D(
                name=name,
                x=float(raw.get("x", fallback[0])),
                y=float(raw.get("y", fallback[1])),
                z=float(raw.get("z", 0.0)),
                visibility=float(raw.get("visibility", 1.0)),
            )

        # Note: MediaPipe anatomical left (11, 23, ...) is on viewer-right in front view.
        lh = get_pt("left_hip", (0.54, 0.56))
        rh = get_pt("right_hip", (0.46, 0.56))
        ls = get_pt("left_shoulder", (0.56, 0.34))
        rs = get_pt("right_shoulder", (0.44, 0.34))
        le = get_pt("left_elbow", (0.62, 0.44))
        re = get_pt("right_elbow", (0.38, 0.44))
        lw = get_pt("left_wrist", (0.66, 0.54))
        rw = get_pt("right_wrist", (0.34, 0.54))
        lk = get_pt("left_knee", (0.54, 0.72))
        rk = get_pt("right_knee", (0.46, 0.72))
        la = get_pt("left_ankle", (0.54, 0.88))
        ra = get_pt("right_ankle", (0.46, 0.88))
        nose = get_pt("nose", (0.50, 0.22))

        l_heel = kp.get("left_heel")
        r_heel = kp.get("right_heel")
        l_toe = kp.get("left_foot_index")
        r_toe = kp.get("right_foot_index")

        if mirror_sign < 0:
            lh, rh = rh, lh
            ls, rs = rs, ls
            le, re = re, le
            lw, rw = rw, lw
            lk, rk = rk, lk
            la, ra = ra, la
            l_heel, r_heel = r_heel, l_heel
            l_toe, r_toe = r_toe, l_toe

        hip_x = (lh.x + rh.x) * 0.5
        hip_y = (lh.y + rh.y) * 0.5
        shoulder_x = (ls.x + rs.x) * 0.5
        shoulder_y = (ls.y + rs.y) * 0.5

        spine_angle = _angle_deg_aspect(shoulder_x, shoulder_y, hip_x, hip_y, aspect_ratio)
        head_abs = _angle_deg_aspect(nose.x, nose.y, shoulder_x, shoulder_y, aspect_ratio)
        head_tilt = _normalize_angle_diff(head_abs, spine_angle)

        l_upper_arm = _angle_deg_aspect(ls.x, ls.y, le.x, le.y, aspect_ratio)
        l_forearm = _angle_deg_aspect(le.x, le.y, lw.x, lw.y, aspect_ratio)
        r_upper_arm = _angle_deg_aspect(rs.x, rs.y, re.x, re.y, aspect_ratio)
        r_forearm = _angle_deg_aspect(re.x, re.y, rw.x, rw.y, aspect_ratio)

        l_thigh = _angle_deg_aspect(lh.x, lh.y, lk.x, lk.y, aspect_ratio)
        l_shin = _angle_deg_aspect(lk.x, lk.y, la.x, la.y, aspect_ratio)
        r_thigh = _angle_deg_aspect(rh.x, rh.y, rk.x, rk.y, aspect_ratio)
        r_shin = _angle_deg_aspect(rk.x, rk.y, ra.x, ra.y, aspect_ratio)

        # Signed 2.5D shoulder span relative to expected shoulder width (~0.58 * torso)
        shoulder_dx = (ls.x - rs.x) * aspect_ratio
        expected_shoulder = max(0.06, median_torso * 0.58)
        torso_scale = _clamp(shoulder_dx / expected_shoulder, -1.0, 1.0)

        # Guard against transient 2D shoulder crossovers during squats / raised arms while clearly facing camera
        shoulder_z = (ls.z + rs.z) * 0.5
        nose_in_front = nose.visibility >= 0.42 and (nose.z - shoulder_z) < -0.022
        if torso_scale < -0.15 and nose_in_front:
            torso_scale = abs(torso_scale)

        facing = "front"
        if torso_scale < -0.2 and not nose_in_front:
            facing = "back"
        elif abs(torso_scale) <= 0.28:
            facing = "right" if (nose.x - shoulder_x) >= 0 else "left"

        # 33-pt Foot / Toe orientation (landmarks 29/30 heel, 31/32 foot_index)
        default_l_foot = 65.0 if torso_scale >= 0 else -65.0
        default_r_foot = -65.0 if torso_scale >= 0 else 65.0

        if l_toe and (l_heel or la):
            ox = float((l_heel or {}).get("x", la.x))
            oy = float((l_heel or {}).get("y", la.y))
            tx = float(l_toe["x"])
            ty = float(l_toe["y"])
            if math.hypot((tx - ox) * aspect_ratio, ty - oy) > 0.012:
                l_foot_abs = _angle_deg_aspect(ox, oy, tx, ty, aspect_ratio)
                l_ankle_rel = _normalize_angle_diff(l_foot_abs, l_shin)
            else:
                l_ankle_rel = default_l_foot
            l_foot_vis = float(l_toe.get("visibility", 0.8))
        else:
            l_ankle_rel = default_l_foot
            l_foot_vis = la.visibility

        if r_toe and (r_heel or ra):
            ox = float((r_heel or {}).get("x", ra.x))
            oy = float((r_heel or {}).get("y", ra.y))
            tx = float(r_toe["x"])
            ty = float(r_toe["y"])
            if math.hypot((tx - ox) * aspect_ratio, ty - oy) > 0.012:
                r_foot_abs = _angle_deg_aspect(ox, oy, tx, ty, aspect_ratio)
                r_ankle_rel = _normalize_angle_diff(r_foot_abs, r_shin)
            else:
                r_ankle_rel = default_r_foot
            r_foot_vis = float(r_toe.get("visibility", 0.8))
        else:
            r_ankle_rel = default_r_foot
            r_foot_vis = ra.visibility

        norm_root_x = _clamp(0.5 + (hip_x - 0.5) * min(1.0, aspect_ratio * 1.1), 0.15, 0.85)
        norm_root_y = _clamp(hip_y, 0.22, 0.78)

        joints = {
            "spine_tilt": round(_clamp(spine_angle, -60.0, 60.0), 2),
            "head_tilt": round(_clamp(head_tilt, -50.0, 50.0), 2),
            "left_shoulder": _normalize_angle_diff(l_upper_arm, spine_angle),
            "left_elbow": _normalize_angle_diff(l_forearm, l_upper_arm),
            "right_shoulder": _normalize_angle_diff(r_upper_arm, spine_angle),
            "right_elbow": _normalize_angle_diff(r_forearm, r_upper_arm),
            "left_hip": _normalize_angle_diff(l_thigh, spine_angle),
            "left_knee": _normalize_angle_diff(l_shin, l_thigh),
            "right_hip": _normalize_angle_diff(r_thigh, spine_angle),
            "right_knee": _normalize_angle_diff(r_shin, r_thigh),
            "left_ankle": l_ankle_rel,
            "right_ankle": r_ankle_rel,
        }

        confidence = {
            "spine_tilt": round(min(ls.visibility, rs.visibility, lh.visibility, rh.visibility), 3),
            "head_tilt": round(nose.visibility, 3),
            "left_shoulder": round(min(ls.visibility, le.visibility), 3),
            "left_elbow": round(min(le.visibility, lw.visibility), 3),
            "right_shoulder": round(min(rs.visibility, re.visibility), 3),
            "right_elbow": round(min(re.visibility, rw.visibility), 3),
            "left_hip": round(min(lh.visibility, lk.visibility), 3),
            "left_knee": round(min(lk.visibility, la.visibility), 3),
            "right_hip": round(min(rh.visibility, rk.visibility), 3),
            "right_knee": round(min(rk.visibility, ra.visibility), 3),
            "left_ankle": round(l_foot_vis, 3),
            "right_ankle": round(r_foot_vis, 3),
        }

        occluded = [k for k, v in confidence.items() if v < 0.45]

        limb_depths = {
            "left_arm": round((le.z + lw.z) * 0.5, 4),
            "right_arm": round((re.z + rw.z) * 0.5, 4),
            "left_leg": round((lk.z + la.z) * 0.5, 4),
            "right_leg": round((rk.z + ra.z) * 0.5, 4),
        }

        raw_gestures = raw_frame.get("hand_gestures") or {}
        hand_gestures = {
            "left": str(raw_gestures.get("left", "relaxed")),
            "right": str(raw_gestures.get("right", "relaxed")),
        }

        return MotionFrame(
            t=round(t, 4),
            root=MotionRoot(
                x=round(norm_root_x, 4),
                y=round(norm_root_y, 4),
                rotation=round(spine_angle * 0.35, 2),
                facing=facing,
                torso_scale=round(torso_scale, 3),
            ),
            joints=joints,
            confidence=confidence,
            is_keyframe=bool(raw_frame.get("is_keyframe", False)),
            occluded_joints=occluded,
            events=list(raw_frame.get("events", [])),
            limb_depths=limb_depths,
            hand_gestures=hand_gestures,
        )

    def _repair_outliers(self, frames: List[MotionFrame]) -> List[MotionFrame]:
        if len(frames) < 3:
            return frames
        for i in range(1, len(frames) - 1):
            prev_f, curr_f, next_f = frames[i - 1], frames[i], frames[i + 1]
            for joint in self.JOINT_NAMES:
                conf = curr_f.confidence.get(joint, 1.0)
                if conf < 0.42:
                    unwrapped_next = _unwrap_angle(prev_f.joints[joint], next_f.joints[joint])
                    curr_f.joints[joint] = round((prev_f.joints[joint] + unwrapped_next) * 0.5, 2)
        return frames

    def _vlm_modulation_at_time(
        self, t: float, vlm_context: Optional[Dict[str, Any]]
    ) -> Tuple[float, float, Optional[str]]:
        """
        Returns (cutoff_multiplier, beta_multiplier, active_event_type) from VLM semantic phases/events.
        Near hit/apex events: boost cutoff sharply to preserve dance accents.
        Low-intensity hold phases: tighten min_cutoff to stabilize micro-jitter.
        """
        if not vlm_context:
            return (1.0, 1.0, None)

        events = vlm_context.get("events") or []
        for ev in events:
            ev_t = float(ev.get("t", -999.0))
            if abs(t - ev_t) <= 0.14:
                return (6.0, 3.0, str(ev.get("type", "vlm_hit")))

        phases = vlm_context.get("phases") or []
        for ph in phases:
            if float(ph.get("start", 0.0)) <= t <= float(ph.get("end", 0.0)):
                intensity = str(ph.get("intensity", "medium")).lower()
                if intensity == "high":
                    return (1.65, 1.85, None)
                if intensity == "low":
                    return (0.72, 0.75, None)
                return (1.0, 1.0, None)

        return (1.0, 1.0, None)

    def _one_euro_smooth(
        self,
        frames: List[MotionFrame],
        strength: float,
        preserve_peaks: bool,
        vlm_context: Optional[Dict[str, Any]],
    ) -> List[MotionFrame]:
        if strength <= 0.01 or len(frames) < 3:
            return frames

        # Map strength [0.05..0.85] -> OneEuro min_cutoff [10.0 Hz .. 0.8 Hz]
        base_min_cutoff = max(0.75, 8.5 * (1.0 - strength) + 0.75)
        base_beta = 0.065 if preserve_peaks else 0.012

        joint_filters = {
            j: _OneEuroScalar(min_cutoff=base_min_cutoff, beta=base_beta, d_cutoff=1.2)
            for j in self.JOINT_NAMES
        }
        root_x_filter = _OneEuroScalar(min_cutoff=base_min_cutoff * 1.15, beta=base_beta * 0.5)
        root_y_filter = _OneEuroScalar(min_cutoff=base_min_cutoff * 1.15, beta=base_beta * 0.5)
        torso_filter = _OneEuroScalar(min_cutoff=base_min_cutoff * 0.9, beta=base_beta * 0.4)

        unwrapped_prev: Dict[str, float] = dict(frames[0].joints)
        out: List[MotionFrame] = []

        for idx, curr_f in enumerate(frames):
            cutoff_mult, beta_mult, ev_type = self._vlm_modulation_at_time(curr_f.t, vlm_context)
            eff_cutoff = base_min_cutoff * cutoff_mult
            eff_beta = base_beta * beta_mult

            # Also check local peak reversals in raw curve when preserve_peaks is True
            new_joints: Dict[str, float] = {}
            for j in self.JOINT_NAMES:
                raw_val = curr_f.joints[j]
                cont_val = _unwrap_angle(unwrapped_prev[j], raw_val) if idx > 0 else raw_val
                unwrapped_prev[j] = cont_val

                local_cutoff = eff_cutoff
                if preserve_peaks and 0 < idx < len(frames) - 1:
                    p_u = _unwrap_angle(cont_val, frames[idx - 1].joints[j])
                    n_u = _unwrap_angle(cont_val, frames[idx + 1].joints[j])
                    if (cont_val - p_u) * (n_u - cont_val) < 0 and abs((cont_val - p_u) - (n_u - cont_val)) > 11.0:
                        local_cutoff *= 3.5

                filtered = joint_filters[j].filter(
                    curr_f.t, cont_val, min_cutoff_override=local_cutoff, beta_override=eff_beta
                )
                new_joints[j] = round(((filtered + 180.0) % 360.0) - 180.0, 2)

            fx = root_x_filter.filter(curr_f.t, curr_f.root.x, min_cutoff_override=eff_cutoff * 1.2)
            fy = root_y_filter.filter(curr_f.t, curr_f.root.y, min_cutoff_override=eff_cutoff * 1.2)
            fts = torso_filter.filter(curr_f.t, curr_f.root.torso_scale, min_cutoff_override=eff_cutoff)

            events = list(curr_f.events)
            if ev_type and ev_type not in events:
                events.append(ev_type)

            smoothed_ts = round(_clamp(fts, -1.0, 1.0), 3)
            smoothed_rot = round(float(new_joints.get("spine_tilt", 0.0)) * 0.35, 2)
            smoothed_facing = (
                "back"
                if (smoothed_ts < -0.25 and curr_f.root.facing == "back")
                else "front"
                if smoothed_ts > 0.25
                else curr_f.root.facing
            )

            out.append(
                MotionFrame(
                    t=curr_f.t,
                    root=MotionRoot(
                        x=round(_clamp(fx, 0.12, 0.88), 4),
                        y=round(_clamp(fy, 0.2, 0.8), 4),
                        rotation=smoothed_rot,
                        facing=smoothed_facing,
                        torso_scale=smoothed_ts,
                    ),
                    joints=new_joints,
                    confidence=curr_f.confidence,
                    is_keyframe=curr_f.is_keyframe or bool(ev_type),
                    occluded_joints=curr_f.occluded_joints,
                    events=events,
                    limb_depths=curr_f.limb_depths,
                    hand_gestures=curr_f.hand_gestures,
                )
            )
        return out

    def _detect_keyframes(
        self, frames: List[MotionFrame], vlm_context: Optional[Dict[str, Any]] = None
    ) -> None:
        if not frames:
            return
        frames[0].is_keyframe = True
        frames[-1].is_keyframe = True
        vlm_event_times = [float(ev.get("t", -999.0)) for ev in (vlm_context or {}).get("events", [])]

        for i in range(1, len(frames) - 1):
            energy = sum(
                abs(((frames[i].joints[j] - frames[i - 1].joints[j] + 180.0) % 360.0) - 180.0)
                for j in ("left_shoulder", "right_shoulder", "left_hip", "right_hip")
            )
            near_vlm = any(abs(frames[i].t - evt) <= 0.08 for evt in vlm_event_times)
            if energy > 22.0 or frames[i].events or near_vlm:
                frames[i].is_keyframe = True

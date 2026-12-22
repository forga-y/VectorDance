"""
Persistent File-Based Workspace Store for Motion Data Assets & Studio Projects.
"""
from __future__ import annotations

import json
import os
import threading
import time
import uuid
from typing import Any, Dict, List, Optional


class WorkspaceStore:
    def __init__(self, storage_dir: str) -> None:
        self.storage_dir = storage_dir
        self._lock = threading.Lock()
        os.makedirs(self.storage_dir, exist_ok=True)
        self.projects_file = os.path.join(self.storage_dir, "projects.json")
        self.characters_file = os.path.join(self.storage_dir, "custom_characters.json")
        self.pose_cache_file = os.path.join(self.storage_dir, "pose_cache.json")
        for fpath, default_val in (
            (self.projects_file, []),
            (self.characters_file, []),
            (self.pose_cache_file, {}),
        ):
            if not os.path.exists(fpath):
                with open(fpath, "w", encoding="utf-8") as f:
                    json.dump(default_val, f)

    def list_projects(self) -> List[Dict[str, Any]]:
        with self._lock:
            return self._read_unlocked(self.projects_file)

    def save_project(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        with self._lock:
            projects = self._read_unlocked(self.projects_file)
            project_id = str(payload.get("id") or f"proj_{uuid.uuid4().hex[:8]}")
            record = {
                "id": project_id,
                "name": str(payload.get("name") or "Untitled Choreography"),
                "character_id": str(payload.get("character_id") or "he_ran_mandarin"),
                "dance_id": str(payload.get("dance_id") or "custom"),
                "source_type": str(payload.get("source_type") or "preset"),
                "video_url": payload.get("video_url"),
                "pose_cache_key": payload.get("pose_cache_key"),
                "aspect_ratio": float(payload.get("aspect_ratio") or 1.0),
                "source_duration": float(payload.get("source_duration") or 0.0),
                "frame_count": int(payload.get("frame_count") or len((payload.get("motion_data") or {}).get("frames", []))),
                "updated_at": int(time.time()),
                "settings": payload.get("settings", {}),
                "motion_data": payload.get("motion_data"),
                "vlm_analysis": payload.get("vlm_analysis"),
            }
            existing_idx = next(
                (idx for idx, p in enumerate(projects) if p.get("id") == project_id), None
            )
            if existing_idx is not None:
                projects[existing_idx] = record
            else:
                projects.insert(0, record)

            with open(self.projects_file, "w", encoding="utf-8") as f:
                json.dump(projects[:30], f, ensure_ascii=False, indent=2)
            return record

    def delete_project(self, project_id: str) -> bool:
        with self._lock:
            projects = self._read_unlocked(self.projects_file)
            filtered = [p for p in projects if p.get("id") != project_id]
            if len(filtered) == len(projects):
                return False
            with open(self.projects_file, "w", encoding="utf-8") as f:
                json.dump(filtered, f, ensure_ascii=False, indent=2)
            return True

    def get_pose_cache(self, cache_key: str) -> Optional[Dict[str, Any]]:
        with self._lock:
            cache = self._read_dict_unlocked(self.pose_cache_file)
            return cache.get(cache_key)

    def save_pose_cache(self, cache_key: str, payload: Dict[str, Any]) -> Dict[str, Any]:
        with self._lock:
            cache = self._read_dict_unlocked(self.pose_cache_file)
            entry = {
                "key": cache_key,
                "duration": float(payload.get("duration") or 0.0),
                "fps": int(payload.get("fps") or 24),
                "aspect_ratio": float(payload.get("aspect_ratio") or 1.0),
                "capture_hands": bool(payload.get("capture_hands", False)),
                "video_url": payload.get("video_url"),
                "raw_frames": payload.get("raw_frames", []),
                "keyframe_images": payload.get("keyframe_images", []),
                "updated_at": int(time.time()),
            }
            cache[cache_key] = entry
            # Keep most recent 24 parsed video caches to cap disk size
            if len(cache) > 24:
                ordered = sorted(
                    cache.items(),
                    key=lambda kv: kv[1].get("updated_at", 0),
                    reverse=True,
                )[:24]
                cache = dict(ordered)
            with open(self.pose_cache_file, "w", encoding="utf-8") as f:
                json.dump(cache, f, ensure_ascii=False)
            return entry

    def list_characters(self) -> List[Dict[str, Any]]:
        with self._lock:
            return self._read_unlocked(self.characters_file)

    def save_character(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        with self._lock:
            chars = self._read_unlocked(self.characters_file)
            char_id = str(payload.get("id") or f"custom_{uuid.uuid4().hex[:8]}")
            record = dict(payload)
            record["id"] = char_id
            record["isCustom"] = True
            record["updated_at"] = int(time.time())
            existing_idx = next((i for i, c in enumerate(chars) if c.get("id") == char_id), None)
            if existing_idx is not None:
                chars[existing_idx] = record
            else:
                chars.insert(0, record)
            with open(self.characters_file, "w", encoding="utf-8") as f:
                json.dump(chars[:40], f, ensure_ascii=False, indent=2)
            return record

    def delete_character(self, char_id: str) -> bool:
        with self._lock:
            chars = self._read_unlocked(self.characters_file)
            filtered = [c for c in chars if c.get("id") != char_id]
            if len(filtered) == len(chars):
                return False
            with open(self.characters_file, "w", encoding="utf-8") as f:
                json.dump(filtered, f, ensure_ascii=False, indent=2)
            return True

    def _read_unlocked(self, file_path: str) -> List[Dict[str, Any]]:
        try:
            with open(file_path, "r", encoding="utf-8") as f:
                data = json.load(f)
                return data if isinstance(data, list) else []
        except (OSError, json.JSONDecodeError):
            return []

    def _read_dict_unlocked(self, file_path: str) -> Dict[str, Any]:
        try:
            with open(file_path, "r", encoding="utf-8") as f:
                data = json.load(f)
                return data if isinstance(data, dict) else {}
        except (OSError, json.JSONDecodeError):
            return {}

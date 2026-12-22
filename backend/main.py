"""
VectorDance AI — Python Backend HTTP Service.
Runs on 127.0.0.1:8001 and serves Motion Processing, Retargeting,
Project Persistence, and FFmpeg Rendering endpoints.
"""
from __future__ import annotations

import json
import os
import sys
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any, Dict
from urllib.parse import unquote

# Ensure workspace root is importable when invoked as python3 backend/main.py
ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)

from backend.schemas.character_rig import get_character_schema_spec, validate_character_rig
from backend.services.pose_processor import PoseProcessor
from backend.services.retargeting_engine import RetargetingEngine
from backend.services.video_renderer import VideoRenderer
from backend.services.workspace_store import WorkspaceStore

PORT = int(os.environ.get("PYTHON_BACKEND_PORT", "8001"))
STORAGE_DIR = os.path.join(ROOT_DIR, "backend", "storage")

pose_processor = PoseProcessor()
retargeting_engine = RetargetingEngine()
video_renderer = VideoRenderer()
workspace_store = WorkspaceStore(STORAGE_DIR)


class VectorDanceHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
        # Keep stdout concise
        sys.stderr.write(f"[py-backend] {format % args}\n")

    def _send_json(self, status: int, data: Any) -> None:
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _read_json(self) -> Dict[str, Any]:
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0:
            return {}
        raw = self.rfile.read(length)
        return json.loads(raw.decode("utf-8"))

    def do_GET(self) -> None:  # noqa: N802
        if self.path == "/health":
            self._send_json(
                HTTPStatus.OK,
                {
                    "status": "ok",
                    "runtime": f"python-{sys.version_info.major}.{sys.version_info.minor}",
                    "renderer": video_renderer.capabilities(),
                },
            )
            return

        if self.path == "/projects":
            self._send_json(HTTPStatus.OK, {"projects": workspace_store.list_projects()})
            return

        if self.path == "/characters":
            self._send_json(HTTPStatus.OK, {"characters": workspace_store.list_characters()})
            return

        if self.path == "/characters/schema":
            self._send_json(HTTPStatus.OK, get_character_schema_spec())
            return

        if self.path.startswith("/pose-cache/"):
            cache_key = unquote(self.path.split("/pose-cache/", 1)[1].strip("/"))
            entry = workspace_store.get_pose_cache(cache_key)
            if not entry:
                self._send_json(HTTPStatus.OK, {"found": False, "entry": None})
                return
            self._send_json(HTTPStatus.OK, {"found": True, "entry": entry})
            return

        self._send_json(HTTPStatus.NOT_FOUND, {"error": "Endpoint not found"})

    def do_POST(self) -> None:  # noqa: N802
        try:
            payload = self._read_json()

            if self.path == "/motion/process":
                raw_frames = payload.get("raw_frames", [])
                source_meta = payload.get("source_meta", {})
                smoothing = float(payload.get("smoothing", 0.35))
                preserve_peaks = bool(payload.get("preserve_peaks", True))
                vlm_context = payload.get("vlm_context")
                motion_data = pose_processor.process_raw_sequence(
                    raw_frames=raw_frames,
                    source_meta=source_meta,
                    smoothing_strength=smoothing,
                    preserve_peaks=preserve_peaks,
                    vlm_context=vlm_context,
                )
                self._send_json(HTTPStatus.OK, {"motion_data": motion_data.to_dict()})
                return

            if self.path == "/motion/retarget":
                motion_data = payload.get("motion_data")
                rig_spec = payload.get("rig_spec")
                exaggeration = float(payload.get("exaggeration", 1.0))
                if not motion_data or not rig_spec:
                    self._send_json(
                        HTTPStatus.BAD_REQUEST,
                        {"error": "Both motion_data and rig_spec are required"},
                    )
                    return
                result = retargeting_engine.retarget_sequence(
                    motion_data=motion_data,
                    rig_spec=rig_spec,
                    exaggeration=exaggeration,
                )
                self._send_json(HTTPStatus.OK, result)
                return

            if self.path == "/render/transcode":
                video_b64 = str(payload.get("video_base64") or "")
                if not video_b64:
                    self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Missing video_base64"})
                    return
                result = video_renderer.transcode_video(
                    video_base64=video_b64,
                    target_format=str(payload.get("format", "mp4")),
                    fps=int(payload.get("fps", 30)),
                    transparent=bool(payload.get("transparent", False)),
                )
                self._send_json(HTTPStatus.OK, result)
                return

            if self.path == "/projects":
                saved = workspace_store.save_project(payload)
                self._send_json(HTTPStatus.OK, {"project": saved})
                return

            if self.path == "/characters/validate":
                report = validate_character_rig(payload)
                self._send_json(HTTPStatus.OK, report)
                return

            if self.path == "/characters":
                report = validate_character_rig(payload)
                if not report["valid"]:
                    self._send_json(
                        HTTPStatus.BAD_REQUEST,
                        {"error": "Character rig failed schema validation", "validation": report},
                    )
                    return
                saved_char = workspace_store.save_character(payload)
                self._send_json(HTTPStatus.OK, {"character": saved_char, "validation": report})
                return

            if self.path.startswith("/pose-cache/"):
                cache_key = unquote(self.path.split("/pose-cache/", 1)[1].strip("/"))
                if not cache_key:
                    self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Missing cache_key"})
                    return
                saved_entry = workspace_store.save_pose_cache(cache_key, payload)
                self._send_json(HTTPStatus.OK, {"entry": saved_entry})
                return

            self._send_json(HTTPStatus.NOT_FOUND, {"error": "Endpoint not found"})
        except Exception as exc:  # noqa: BLE001
            self._send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {"error": str(exc)})

    def do_DELETE(self) -> None:  # noqa: N802
        if self.path.startswith("/projects/"):
            project_id = self.path.split("/projects/", 1)[1].strip("/")
            deleted = workspace_store.delete_project(project_id)
            if not deleted:
                self._send_json(HTTPStatus.NOT_FOUND, {"error": "Project not found"})
                return
            self._send_json(HTTPStatus.OK, {"deleted": True, "id": project_id})
            return
        if self.path.startswith("/characters/"):
            char_id = self.path.split("/characters/", 1)[1].strip("/")
            deleted = workspace_store.delete_character(char_id)
            if not deleted:
                self._send_json(HTTPStatus.NOT_FOUND, {"error": "Character not found"})
                return
            self._send_json(HTTPStatus.OK, {"deleted": True, "id": char_id})
            return
        self._send_json(HTTPStatus.NOT_FOUND, {"error": "Endpoint not found"})


def main() -> None:
    server = ThreadingHTTPServer(("127.0.0.1", PORT), VectorDanceHandler)
    sys.stderr.write(f"[py-backend] VectorDance Python engine listening on 127.0.0.1:{PORT}\n")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()

"""
FFmpeg Video Renderer Service.
Transcodes browser-rendered WebM / PNG frame buffers into crisp MP4 or WebM
video outputs with configurable FPS, resolution, and transparent background support.
"""
from __future__ import annotations

import base64
import os
import shutil
import subprocess
import tempfile
from typing import Dict, Optional


class VideoRenderer:
    def __init__(self) -> None:
        self.ffmpeg_bin = shutil.which("ffmpeg")

    def capabilities(self) -> Dict[str, object]:
        return {
            "ffmpeg_available": self.ffmpeg_bin is not None,
            "ffmpeg_path": self.ffmpeg_bin,
            "supported_formats": ["mp4", "webm"] if self.ffmpeg_bin else ["webm"],
        }

    def transcode_video(
        self,
        video_base64: str,
        target_format: str = "mp4",
        fps: int = 30,
        transparent: bool = False,
    ) -> Dict[str, object]:
        raw_bytes = base64.b64decode(video_base64)
        if not self.ffmpeg_bin:
            return {
                "format": "webm",
                "mime_type": "video/webm",
                "data_base64": video_base64,
                "transcoded_with_ffmpeg": False,
            }

        ext = "webm" if (transparent or target_format == "webm") else "mp4"
        with tempfile.TemporaryDirectory(prefix="vectordance_") as tmpdir:
            in_path = os.path.join(tmpdir, "input.webm")
            out_path = os.path.join(tmpdir, f"output.{ext}")
            with open(in_path, "wb") as f:
                f.write(raw_bytes)

            cmd = [
                self.ffmpeg_bin,
                "-y",
                "-i",
                in_path,
                "-r",
                str(max(12, min(60, int(fps)))),
            ]
            if ext == "mp4":
                cmd.extend(
                    [
                        "-c:v",
                        "libx264",
                        "-pix_fmt",
                        "yuv420p",
                        "-preset",
                        "fast",
                        "-movflags",
                        "+faststart",
                    ]
                )
            else:
                cmd.extend(["-c:v", "libvpx-vp9", "-b:v", "2M"])

            cmd.append(out_path)

            proc = subprocess.run(
                cmd,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                timeout=60,
                check=False,
            )
            if proc.returncode != 0 or not os.path.exists(out_path):
                # Return original WebM cleanly if specific codec isn't built in this container
                return {
                    "format": "webm",
                    "mime_type": "video/webm",
                    "data_base64": video_base64,
                    "transcoded_with_ffmpeg": False,
                    "note": proc.stderr.decode("utf-8", errors="ignore")[-240:],
                }

            with open(out_path, "rb") as out_f:
                encoded = base64.b64encode(out_f.read()).decode("ascii")

            return {
                "format": ext,
                "mime_type": f"video/{ext}",
                "data_base64": encoded,
                "transcoded_with_ffmpeg": True,
            }

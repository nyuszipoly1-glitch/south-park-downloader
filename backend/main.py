from __future__ import annotations

import ipaddress
import os
import shutil
import socket
import tempfile
from pathlib import Path
from urllib.parse import urlparse

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from starlette.background import BackgroundTask
from yt_dlp import YoutubeDL
from yt_dlp.utils import DownloadError

app = FastAPI(title="South Park Downloader API", version="1.0.0")

origins = [item.strip() for item in os.getenv("ALLOWED_ORIGINS", "*").split(",") if item.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins if origins != ["*"] else ["*"],
    allow_methods=["GET"],
    allow_headers=["*"],
)

def validate_url(value: str) -> str:
    parsed = urlparse(value)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise HTTPException(400, "Enter a valid http or https video page URL.")
    if parsed.username or parsed.password:
        raise HTTPException(400, "URLs containing usernames or passwords are not accepted.")
    host = parsed.hostname.lower()
    if host in {"localhost", "localhost.localdomain"} or host.endswith(".localhost") or host.endswith(".local"):
        raise HTTPException(400, "Local network addresses are not supported.")
    try:
        addresses = socket.getaddrinfo(host, None)
        for address in addresses:
            ip = ipaddress.ip_address(address[4][0])
            if not ip.is_global:
                raise HTTPException(400, "Private and local network addresses are not supported.")
    except socket.gaierror:
        raise HTTPException(400, "The website hostname could not be resolved.")
    # South Park's German legacy URL can redirect to the site root.
    # Route its episode path to the canonical South Park Studios URL instead.
    if host in {"south-park.de", "www.south-park.de", "southpark.de", "www.southpark.de"}:
        path = parsed.path
        if path.startswith("/en/"):
            path = path[3:]
        return parsed._replace(netloc="www.southparkstudios.com", path=path).geturl()
    return value

def ydl_options():
    # Do not impose a format selector during metadata extraction. Some extractors
    # expose formats that differ from the generic MP4-only preference.
    return {
        "quiet": True,
        "no_warnings": True,
        "noplaylist": True,
        "extract_flat": False,
        "socket_timeout": 30,
        "retries": 3,
        "fragment_retries": 3,
        "ignoreerrors": False,
        "nocheckcertificate": False,
    }

@app.get("/api/health")
def health():
    return {"ok": True, "service": "South Park Downloader API"}

@app.get("/api/info")
def info(url: str = Query(..., min_length=8, max_length=2048)):
    safe_url = validate_url(url)
    try:
        with YoutubeDL({**ydl_options(), "skip_download": True}) as ydl:
            data = ydl.extract_info(safe_url, download=False)
        if not data:
            raise HTTPException(422, "No downloadable video was found at this address.")
        formats = data.get("formats") or []
        return {
            "title": data.get("title") or "Untitled video",
            "duration": data.get("duration"),
            "thumbnail": data.get("thumbnail"),
            "extractor": data.get("extractor_key") or data.get("extractor"),
            "formats": len(formats),
            "downloadable": any(item.get("url") for item in formats) or bool(data.get("url")),
        }
    except HTTPException:
        raise
    except DownloadError as exc:
        raise HTTPException(422, f"Could not read this video page: {str(exc)[:350]}")
    except Exception:
        raise HTTPException(500, "The video could not be processed. Please try another public video page.")

@app.get("/api/download")
def download(url: str = Query(..., min_length=8, max_length=2048)):
    safe_url = validate_url(url)
    temp_dir = tempfile.mkdtemp(prefix="spdl-")
    output = str(Path(temp_dir) / "%(title).120B-%(id)s.%(ext)s")
    try:
        options = {
            **ydl_options(),
            "outtmpl": output,
            # Prefer a combined video+audio download, then fall back to any
            # single-file format the extractor actually makes available.
            "format": "bv*+ba/b",
            "merge_output_format": "mp4",
        }
        with YoutubeDL(options) as ydl:
            info_data = ydl.extract_info(safe_url, download=True)
            filename = Path(ydl.prepare_filename(info_data))
            if not filename.exists():
                candidates = [item for item in Path(temp_dir).glob("*") if item.is_file()]
                if not candidates:
                    raise HTTPException(422, "The video download did not produce a file.")
                filename = max(candidates, key=lambda item: item.stat().st_size)
        media_type = "video/mp4" if filename.suffix.lower() == ".mp4" else "application/octet-stream"
        return FileResponse(
            filename,
            media_type=media_type,
            filename=filename.name,
            background=BackgroundTask(shutil.rmtree, temp_dir, ignore_errors=True),
        )
    except HTTPException:
        shutil.rmtree(temp_dir, ignore_errors=True)
        raise
    except DownloadError as exc:
        shutil.rmtree(temp_dir, ignore_errors=True)
        raise HTTPException(422, f"Download failed: {str(exc)[:350]}")
    except Exception:
        shutil.rmtree(temp_dir, ignore_errors=True)
        raise HTTPException(500, "The download failed. Try a different format or video.")

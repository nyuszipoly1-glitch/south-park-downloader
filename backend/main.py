from __future__ import annotations

import ipaddress
import os
import shutil
import socket
import tempfile
import threading
import time
import uuid
from pathlib import Path
from urllib.parse import urlparse

from fastapi import FastAPI, HTTPException, Query, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel
from starlette.background import BackgroundTask
from yt_dlp import YoutubeDL
from yt_dlp.utils import DownloadError

app = FastAPI(title="South Park Downloader API", version="1.1.0")
origins = [item.strip() for item in os.getenv("ALLOWED_ORIGINS", "*").split(",") if item.strip()]
app.add_middleware(CORSMiddleware, allow_origins=origins if origins != ["*"] else ["*"], allow_methods=["GET", "POST"], allow_headers=["*"])

jobs: dict[str, dict] = {}
jobs_lock = threading.Lock()
JOB_TTL_SECONDS = 2 * 60 * 60

class DownloadRequest(BaseModel):
    url: str

def update_job(job_id: str, **values):
    with jobs_lock:
        if job_id in jobs:
            jobs[job_id].update(values)
            jobs[job_id]["updated_at"] = time.time()

def cleanup_old_jobs():
    cutoff = time.time() - JOB_TTL_SECONDS
    with jobs_lock:
        expired = [(key, value) for key, value in jobs.items() if value.get("updated_at", 0) < cutoff]
        for key, value in expired:
            jobs.pop(key, None)
            folder = value.get("temp_dir")
            if folder:
                shutil.rmtree(folder, ignore_errors=True)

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
        for address in socket.getaddrinfo(host, None):
            if not ipaddress.ip_address(address[4][0]).is_global:
                raise HTTPException(400, "Private and local network addresses are not supported.")
    except socket.gaierror:
        raise HTTPException(400, "The website hostname could not be resolved.")
    if host in {"south-park.de", "www.south-park.de", "southpark.de", "www.southpark.de"}:
        path = parsed.path[3:] if parsed.path.startswith("/en/") else parsed.path
        return parsed._replace(netloc="www.southparkstudios.com", path=path).geturl()
    return value

def ydl_options():
    return {"quiet": True, "no_warnings": True, "noplaylist": True, "extract_flat": False, "socket_timeout": 30, "retries": 3, "fragment_retries": 3, "ignoreerrors": False, "nocheckcertificate": False}

@app.get("/api/health")
def health():
    return {"ok": True, "service": "South Park Downloader API", "version": "1.1.0"}

@app.get("/api/info")
def info(url: str = Query(..., min_length=8, max_length=2048)):
    safe_url = validate_url(url)
    try:
        with YoutubeDL({**ydl_options(), "skip_download": True}) as ydl:
            data = ydl.extract_info(safe_url, download=False)
        if not data:
            raise HTTPException(422, "No downloadable video was found at this address.")
        formats = data.get("formats") or []
        return {"title": data.get("title") or "Untitled video", "duration": data.get("duration"), "thumbnail": data.get("thumbnail"), "extractor": data.get("extractor_key") or data.get("extractor"), "formats": len(formats), "downloadable": any(item.get("url") for item in formats) or bool(data.get("url"))}
    except HTTPException:
        raise
    except DownloadError as exc:
        raise HTTPException(422, f"Could not read this video page: {str(exc)[:350]}")
    except Exception:
        raise HTTPException(500, "The video could not be processed. Please try another public video page.")

def run_download(job_id: str, safe_url: str):
    temp_dir = jobs[job_id]["temp_dir"]
    output = str(Path(temp_dir) / "%(title).120B-%(id)s.%(ext)s")
    def progress_hook(data):
        state = data.get("status")
        if state == "downloading":
            total = data.get("total_bytes") or data.get("total_bytes_estimate") or 0
            downloaded = data.get("downloaded_bytes") or 0
            percent = round(downloaded * 100 / total, 1) if total else None
            update_job(job_id, status="downloading", phase="Downloading video", percent=percent, downloaded_bytes=downloaded, total_bytes=total, speed=data.get("speed"), eta=data.get("eta"))
        elif state == "finished":
            update_job(job_id, status="processing", phase="Finalizing video", percent=99, speed=None, eta=None)
    def postprocessor_hook(data):
        update_job(job_id, status="processing", phase="Combining audio and video", percent=99, speed=None, eta=None)
    try:
        update_job(job_id, status="starting", phase="Connecting to video source", percent=0)
        options = {**ydl_options(), "outtmpl": output, "format": "bv*+ba/b", "merge_output_format": "mp4", "progress_hooks": [progress_hook], "postprocessor_hooks": [postprocessor_hook]}
        with YoutubeDL(options) as ydl:
            info_data = ydl.extract_info(safe_url, download=True)
            filename = Path(ydl.prepare_filename(info_data))
            if not filename.exists():
                mp4_name = filename.with_suffix(".mp4")
                candidates = [item for item in Path(temp_dir).glob("*") if item.is_file()]
                if mp4_name.exists():
                    filename = mp4_name
                elif candidates:
                    filename = max(candidates, key=lambda item: item.stat().st_size)
                else:
                    raise RuntimeError("The download finished without producing a video file.")
        update_job(job_id, status="completed", phase="Download ready", percent=100, filename=filename.name, file_path=str(filename), file_size=filename.stat().st_size, speed=None, eta=None, error=None)
    except HTTPException as exc:
        update_job(job_id, status="error", phase="Download failed", error=str(exc.detail))
        shutil.rmtree(temp_dir, ignore_errors=True)
    except DownloadError as exc:
        update_job(job_id, status="error", phase="Download failed", error=f"Download failed: {str(exc)[:350]}")
        shutil.rmtree(temp_dir, ignore_errors=True)
    except Exception:
        update_job(job_id, status="error", phase="Download failed", error="The download failed. Try again or choose another public video.")
        shutil.rmtree(temp_dir, ignore_errors=True)

@app.post("/api/download-jobs", status_code=202)
def create_download_job(payload: DownloadRequest, background_tasks: BackgroundTasks):
    cleanup_old_jobs()
    safe_url = validate_url(payload.url)
    job_id = uuid.uuid4().hex
    temp_dir = tempfile.mkdtemp(prefix="spdl-")
    with jobs_lock:
        jobs[job_id] = {"id": job_id, "status": "queued", "phase": "Queued", "percent": 0, "downloaded_bytes": 0, "total_bytes": 0, "speed": None, "eta": None, "filename": None, "file_path": None, "file_size": None, "error": None, "temp_dir": temp_dir, "created_at": time.time(), "updated_at": time.time()}
    background_tasks.add_task(run_download, job_id, safe_url)
    return {"id": job_id, "status": "queued", "phase": "Queued"}

@app.get("/api/download-jobs/{job_id}")
def download_job_status(job_id: str):
    cleanup_old_jobs()
    with jobs_lock:
        job = jobs.get(job_id)
        if not job:
            raise HTTPException(404, "This download job expired or could not be found. Start it again.")
        return {key: job.get(key) for key in ("id", "status", "phase", "percent", "downloaded_bytes", "total_bytes", "speed", "eta", "filename", "file_size", "error")}

@app.get("/api/download-jobs/{job_id}/file")
def download_job_file(job_id: str):
    with jobs_lock:
        job = jobs.get(job_id)
        if not job:
            raise HTTPException(404, "This download job expired or could not be found.")
        if job.get("status") != "completed" or not job.get("file_path"):
            raise HTTPException(409, "The video is not ready yet.")
        path = Path(job["file_path"])
        temp_dir = job["temp_dir"]
        filename = job["filename"]
    if not path.exists():
        raise HTTPException(404, "The prepared video file is no longer available. Start the download again.")
    def finish():
        shutil.rmtree(temp_dir, ignore_errors=True)
        with jobs_lock:
            jobs.pop(job_id, None)
    media_type = "video/mp4" if path.suffix.lower() == ".mp4" else "application/octet-stream"
    return FileResponse(path, media_type=media_type, filename=filename, background=BackgroundTask(finish))

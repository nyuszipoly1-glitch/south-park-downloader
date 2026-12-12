const form = document.querySelector("#download-form");
const input = document.querySelector("#video-url");
const result = document.querySelector("#download-result");
const API_BASE = String(window.DOWNLOADER_API_BASE || "").replace(/\/$/, "");
const allowedExtensions = new Set(["mp4", "webm", "mov", "m4v", "ogv"]);
let activeDownload = false;

function clearResult() { if (activeDownload) return; result.replaceChildren(); result.hidden = true; result.className = "result-box"; }
function showMessage(message, type = "") { result.replaceChildren(document.createTextNode(message)); result.hidden = false; result.className = "result-box " + type; }
function makeAction(label, href) { const link = document.createElement("a"); link.className = "outline-button"; link.href = href; link.textContent = label; return link; }
function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "—";
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes, unit = 0;
  while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit++; }
  return value.toFixed(unit ? 1 : 0) + " " + units[unit];
}
function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return "calculating…";
  const s = Math.ceil(seconds), m = Math.floor(s / 60), h = Math.floor(m / 60);
  return h ? h + "h " + (m % 60) + "m left" : m ? m + "m " + (s % 60) + "s left" : s + "s left";
}
function makeProgressUI() {
  const panel = document.createElement("div");
  panel.className = "download-progress";
  panel.setAttribute("aria-live", "polite");
  const heading = document.createElement("div");
  heading.className = "progress-heading";
  const phase = document.createElement("strong");
  phase.textContent = "Starting download…";
  const percent = document.createElement("span");
  percent.textContent = "0%";
  heading.append(phase, percent);
  const track = document.createElement("div");
  track.className = "progress-track";
  track.setAttribute("role", "progressbar");
  track.setAttribute("aria-label", "Download progress");
  track.setAttribute("aria-valuemin", "0");
  track.setAttribute("aria-valuemax", "100");
  track.setAttribute("aria-valuenow", "0");
  const fill = document.createElement("div");
  fill.className = "progress-fill";
  track.append(fill);
  const meta = document.createElement("p");
  meta.className = "progress-meta";
  meta.textContent = "Connecting to the video source…";
  const sub = document.createElement("p");
  sub.className = "progress-sub";
  sub.textContent = "This can take a little while for larger videos.";
  panel.append(heading, track, meta, sub);
  return { panel, phase, percent, track, fill, meta, sub };
}
function updateProgress(ui, job) {
  const labels = {
    queued: "Waiting to start",
    starting: "Connecting to video source",
    downloading: "Downloading video",
    processing: "Finalizing video",
    completed: "Download ready",
    error: "Download failed"
  };
  ui.phase.textContent = job.phase || labels[job.status] || "Preparing video";
  const hasPercent = Number.isFinite(job.percent);
  const p = hasPercent ? Math.max(0, Math.min(100, job.percent)) : 0;
  ui.percent.textContent = hasPercent ? Math.round(p) + "%" : "…";
  ui.fill.style.width = hasPercent ? p + "%" : "28%";
  ui.fill.classList.toggle("indeterminate", !hasPercent);
  ui.track.setAttribute("aria-valuenow", String(Math.round(p)));
  if (job.status === "downloading") {
    const size = job.total_bytes ? formatBytes(job.downloaded_bytes) + " of " + formatBytes(job.total_bytes) : formatBytes(job.downloaded_bytes) + " downloaded";
    const speed = job.speed ? " · " + formatBytes(job.speed) + "/s" : "";
    const eta = job.eta != null ? " · " + formatTime(job.eta) : "";
    ui.meta.textContent = size + speed + eta;
    ui.sub.textContent = "The video is being received by the server.";
  } else if (job.status === "processing") {
    ui.meta.textContent = "Download received. Preparing the video file…";
    ui.sub.textContent = "Combining audio and video, if needed.";
  } else if (job.status === "completed") {
    ui.meta.textContent = formatBytes(job.file_size) + " · Ready to save";
    ui.sub.textContent = "Transferring the finished file to your device…";
  } else if (job.status === "starting" || job.status === "queued") {
    ui.meta.textContent = "Waiting for the video source to respond…";
    ui.sub.textContent = "If the source is slow, this step may take a little while.";
  }
}
async function readFileWithProgress(response, ui) {
  const total = Number(response.headers.get("Content-Length")) || 0;
  if (!response.body) return await response.blob();
  const reader = response.body.getReader();
  const chunks = [];
  let received = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.byteLength;
    const p = total ? Math.min(100, received * 100 / total) : null;
    ui.phase.textContent = "Saving to your device";
    ui.percent.textContent = p == null ? formatBytes(received) : Math.round(p) + "%";
    ui.fill.classList.toggle("indeterminate", p == null);
    ui.fill.style.width = p == null ? "28%" : p + "%";
    ui.meta.textContent = formatBytes(received) + (total ? " of " + formatBytes(total) : " received");
    ui.sub.textContent = "Keep this page open until the transfer finishes.";
  }
  return new Blob(chunks, { type: response.headers.get("Content-Type") || "application/octet-stream" });
}
async function startDownload(url, data, button, actions) {
  if (activeDownload) return;
  activeDownload = true;
  button.disabled = true;
  button.textContent = "Starting…";
  const ui = makeProgressUI();
  actions.after(ui.panel);
  let pollTimer;
  try {
    const start = await fetch(API_BASE + "/api/download-jobs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: url.href })
    });
    const startData = await start.json().catch(() => ({}));
    if (!start.ok) throw new Error(startData.detail || "Could not start download (HTTP " + start.status + ").");
    const jobId = startData.id;
    if (!jobId) throw new Error("The server did not return a download job ID.");
    let job;
    while (true) {
      const response = await fetch(API_BASE + "/api/download-jobs/" + encodeURIComponent(jobId), { cache: "no-store" });
      job = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(job.detail || "Could not read download progress.");
      updateProgress(ui, job);
      if (job.status === "completed") break;
      if (job.status === "error") throw new Error(job.error || "The download failed.");
      await new Promise(resolve => { pollTimer = setTimeout(resolve, 1100); });
    }
    const fileResponse = await fetch(API_BASE + "/api/download-jobs/" + encodeURIComponent(jobId) + "/file");
    if (!fileResponse.ok) {
      const errorData = await fileResponse.json().catch(() => ({}));
      throw new Error(errorData.detail || "The prepared file could not be retrieved.");
    }
    const blob = await readFileWithProgress(fileResponse, ui);
    const objectUrl = URL.createObjectURL(blob);
    const disposition = fileResponse.headers.get("Content-Disposition") || "";
    const match = disposition.match(/filename\*=UTF-8''([^;]+)|filename="?([^";]+)"?/i);
    let filename = (data.title || "video") + ".mp4";
    if (match) {
      try { filename = decodeURIComponent(match[1] || match[2]); } catch { filename = match[2] || filename; }
    }
    // Avoid a synthetic click after the asynchronous transfer: iOS browsers
    // can discard it once the original user activation has expired.
    const saveLink = document.createElement("a");
    saveLink.className = "outline-button";
    saveLink.href = objectUrl;
    saveLink.download = filename;
    saveLink.textContent = /iPad|iPhone|iPod/.test(navigator.userAgent)
      ? "Open video to save ↗"
      : "Save video to device ↓";
    saveLink.setAttribute("aria-label", "Save " + filename);
    actions.append(saveLink);
    ui.phase.textContent = "Your video is ready";
    ui.percent.textContent = "100%";
    ui.fill.classList.remove("indeterminate");
    ui.fill.style.width = "100%";
    ui.meta.textContent = formatBytes(blob.size) + " · Transfer complete";
    ui.sub.textContent = /iPad|iPhone|iPod/.test(navigator.userAgent)
      ? "Tap “Open video to save”, then use Share → Save to Files."
      : "Tap “Save video to device” to save the finished file.";
    button.textContent = "Download again ↓";
    // Keep the object URL alive while the user opens the share/save sheet.
    setTimeout(() => URL.revokeObjectURL(objectUrl), 10 * 60 * 1000);
  } catch (error) {
    ui.phase.textContent = "Download stopped";
    ui.percent.textContent = "!";
    ui.fill.classList.remove("indeterminate");
    ui.meta.textContent = error.message;
    ui.sub.textContent = "Check the link and try again. The server may also be waking up.";
    ui.panel.classList.add("progress-error");
    button.textContent = "Try download again ↓";
  } finally {
    clearTimeout(pollTimer);
    button.disabled = false;
    activeDownload = false;
  }
}
function showFetched(data, url) {
  result.replaceChildren();
  const title = document.createElement("strong");
  title.textContent = data.title || "Video found";
  result.append(title);
  const details = document.createElement("p");
  const duration = Number.isFinite(data.duration) ? " · " + Math.floor(data.duration / 60) + ":" + String(data.duration % 60).padStart(2, "0") : "";
  details.textContent = (data.extractor || url.hostname) + duration + " · Download available";
  details.style.marginTop = "5px";
  result.append(details);
  const actions = document.createElement("div");
  actions.className = "result-actions";
  const downloadButton = document.createElement("button");
  downloadButton.className = "outline-button";
  downloadButton.type = "button";
  downloadButton.textContent = "Download video ↓";
  downloadButton.addEventListener("click", () => startDownload(url, data, downloadButton, actions));
  actions.append(downloadButton, makeAction("Open source ↗", url.href));
  result.append(actions);
  const note = document.createElement("p");
  note.className = "result-note";
  note.textContent = "Only save videos you own or have permission to download. Some sites may restrict downloads; DRM and paywall bypassing are not supported.";
  result.append(note);
  result.hidden = false;
  result.className = "result-box";
}
function isDirectFile(url) {
  const filename = url.pathname.split("/").pop() || "";
  const extension = filename.includes(".") ? filename.split(".").pop().toLowerCase() : "";
  return allowedExtensions.has(extension);
}
async function fetchVideo(url) {
  const response = await fetch(API_BASE + "/api/info?url=" + encodeURIComponent(url.href));
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.detail || "The video could not be fetched.");
  showFetched(data, url);
}
form.addEventListener("submit", async event => {
  event.preventDefault();
  let url;
  try { url = new URL(input.value.trim()); } catch { showMessage("Please enter a valid video URL.", "error"); return; }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    showMessage("Only public HTTP and HTTPS URLs without embedded credentials are accepted.", "error"); return;
  }
  showMessage("Checking the video page…");
  const button = form.querySelector('button[type="submit"]');
  button.disabled = true; button.textContent = "Fetching…";
  try { await fetchVideo(url); }
  catch (error) {
    if (isDirectFile(url)) {
      result.replaceChildren();
      const p = document.createElement("p");
      p.textContent = "The fetch service is not responding. You can still open this direct media file.";
      result.append(p, makeAction("Open video file ↗", url.href));
      result.hidden = false; result.className = "result-box";
    } else showMessage(error.message + " If this is the first request, the Cloudflare container may be starting up; wait a moment and retry.", "error");
  } finally { button.disabled = false; button.innerHTML = 'Fetch video <span>↗</span>'; }
});
input.addEventListener("input", clearResult);

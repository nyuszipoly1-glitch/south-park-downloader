const form = document.querySelector("#download-form");
const input = document.querySelector("#video-url");
const result = document.querySelector("#download-result");
const API_BASE = String(window.DOWNLOADER_API_BASE || "").replace(/\/$/, "");
const allowedExtensions = new Set(["mp4", "webm", "mov", "m4v", "ogv"]);
function clearResult() { result.replaceChildren(); result.hidden = true; result.className = "result-box"; }
function showMessage(message, type = "") { result.replaceChildren(document.createTextNode(message)); result.hidden = false; result.className = "result-box " + type; }
function makeAction(label, href) { const link = document.createElement("a"); link.className = "outline-button"; link.href = href; link.textContent = label; return link; }
function showFetched(data, url) {
  result.replaceChildren();
  const title = document.createElement("strong");
  title.textContent = data.title || "Video found";
  result.append(title);

  const details = document.createElement("p");
  const duration = Number.isFinite(data.duration)
    ? " · " + Math.floor(data.duration / 60) + ":" + String(data.duration % 60).padStart(2, "0")
    : "";
  details.textContent = (data.extractor || url.hostname) + duration + " · Download available";
  details.style.marginTop = "5px";
  result.append(details);

  const actions = document.createElement("div");
  actions.className = "result-actions";

  const downloadButton = document.createElement("button");
  downloadButton.className = "outline-button";
  downloadButton.type = "button";
  downloadButton.textContent = "Download video ↓";
  downloadButton.addEventListener("click", async () => {
    if (downloadButton.disabled) return;
    downloadButton.disabled = true;
    downloadButton.textContent = "Preparing download…";
    const status = document.createElement("p");
    status.className = "result-note";
    status.setAttribute("role", "status");
    status.textContent = "Preparing your video. Larger files may take a little while…";
    actions.after(status);
    try {
      const response = await fetch(API_BASE + "/api/download?url=" + encodeURIComponent(url.href));
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.detail || "Download failed (HTTP " + response.status + ").");
      }
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const disposition = response.headers.get("Content-Disposition") || "";
      const match = disposition.match(/filename\*=UTF-8''([^;]+)|filename="?([^";]+)"?/i);
      const filename = match ? decodeURIComponent(match[1] || match[2]) : (data.title || "south-park-video") + ".mp4";
      const saveLink = document.createElement("a");
      saveLink.href = objectUrl;
      saveLink.download = filename;
      saveLink.style.display = "none";
      document.body.append(saveLink);
      saveLink.click();
      saveLink.remove();
      status.textContent = "Your video is ready. If your browser opens a preview instead, use Share → Save to Files.";
      downloadButton.textContent = "Download again ↓";
      setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);
    } catch (error) {
      status.textContent = error.message;
      status.classList.add("error");
      downloadButton.textContent = "Try download again ↓";
    } finally {
      downloadButton.disabled = false;
    }
  });

  actions.append(downloadButton);
  actions.append(makeAction("Open source ↗", url.href));
  result.append(actions);

  const note = document.createElement("p");
  note.className = "result-note";
  note.textContent = "Only save videos you own or have permission to download. Some sites may restrict downloads; DRM and paywall bypassing are not supported.";
  result.append(note);
  result.hidden = false;
  result.className = "result-box";
}
function isDirectFile(url) { const filename = url.pathname.split("/").pop() || ""; const extension = filename.includes(".") ? filename.split(".").pop().toLowerCase() : ""; return allowedExtensions.has(extension); }
async function fetchVideo(url) {
  const response = await fetch(API_BASE + "/api/info?url=" + encodeURIComponent(url.href));
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.detail || "The video could not be fetched.");
  showFetched(data, url);
}
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  let url;
  try { url = new URL(input.value.trim()); } catch { showMessage("Please enter a valid video URL.", "error"); return; }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) { showMessage("Only public HTTP and HTTPS URLs without embedded credentials are accepted.", "error"); return; }
  showMessage("Checking the video page…");
  const button = form.querySelector('button[type="submit"]'); button.disabled = true; button.textContent = "Fetching…";
  try { await fetchVideo(url); }
  catch (error) {
    if (isDirectFile(url)) { result.replaceChildren(); const p = document.createElement("p"); p.textContent = "The fetch service is not responding. You can still open this direct media file."; result.append(p, makeAction("Open video file ↗", url.href)); result.hidden = false; result.className = "result-box"; }
    else showMessage(error.message + " If this is the first request, the Cloudflare container may be starting up; wait a moment and retry.", "error");
  } finally { button.disabled = false; button.innerHTML = 'Fetch video <span>↗</span>'; }
});
input.addEventListener("input", clearResult);
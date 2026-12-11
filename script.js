const form = document.querySelector("#download-form");
const input = document.querySelector("#video-url");
const result = document.querySelector("#download-result");
const API_BASE = String(window.DOWNLOADER_API_BASE || "").replace(/\/$/, "");
const allowedExtensions = new Set(["mp4", "webm", "mov", "m4v", "ogv"]);

function clearResult() {
  result.replaceChildren();
  result.hidden = true;
  result.className = "result-box";
}
function showMessage(message, type = "") {
  result.replaceChildren(document.createTextNode(message));
  result.hidden = false;
  result.className = "result-box " + type;
}
function makeAction(label, href) {
  const link = document.createElement("a");
  link.className = "outline-button";
  link.href = href;
  link.textContent = label;
  return link;
}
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
  actions.append(makeAction("Download video ↓", API_BASE + "/api/download?url=" + encodeURIComponent(url.href)));
  actions.append(makeAction("Open source ↗", url.href));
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
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  let url;
  try { url = new URL(input.value.trim()); }
  catch { showMessage("Please enter a valid video URL.", "error"); return; }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    showMessage("Only public HTTP and HTTPS URLs without embedded credentials are accepted.", "error");
    return;
  }
  showMessage("Checking the video page…");
  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  button.textContent = "Fetching…";
  try {
    await fetchVideo(url);
  } catch (error) {
    if (isDirectFile(url)) {
      result.replaceChildren();
      const p = document.createElement("p");
      p.textContent = "The fetch service is not responding. You can still open this direct media file.";
      result.append(p, makeAction("Open video file ↗", url.href));
      result.hidden = false;
      result.className = "result-box";
    } else {
      showMessage(error.message + " If this is the first request, the Cloudflare container may be starting up; wait a moment and retry.", "error");
    }
  } finally {
    button.disabled = false;
    button.innerHTML = 'Fetch video <span>↗</span>';
  }
});
input.addEventListener("input", clearResult);

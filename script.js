const form = document.querySelector("#download-form");
const input = document.querySelector("#video-url");
const result = document.querySelector("#download-result");
const allowedExtensions = new Set(["mp4", "webm", "mov", "m4v", "ogv"]);

function clearResult() {
  result.replaceChildren();
  result.hidden = true;
  result.className = "result-box";
}

function showError(message) {
  result.replaceChildren(document.createTextNode(message));
  result.hidden = false;
  result.className = "result-box error";
}

function showReady(url) {
  result.replaceChildren();
  const message = document.createElement("p");
  message.textContent = "Direct video link detected on " + url.hostname + ". The file host controls whether your browser can download or play it.";
  result.append(message);
  const actions = document.createElement("div");
  actions.className = "result-actions";
  const openLink = document.createElement("a");
  openLink.className = "outline-button";
  openLink.href = url.href;
  openLink.target = "_blank";
  openLink.rel = "noopener noreferrer";
  openLink.textContent = "Open video file ↗";
  actions.append(openLink);
  const copyButton = document.createElement("button");
  copyButton.className = "copy-button";
  copyButton.type = "button";
  copyButton.textContent = "Copy link";
  copyButton.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(url.href);
      copyButton.textContent = "Copied!";
    } catch {
      copyButton.textContent = "Copy unavailable";
    }
  });
  actions.append(copyButton);
  result.append(actions);
  const note = document.createElement("p");
  note.className = "result-note";
  note.textContent = "If the video opens in a player instead of downloading, use your browser’s Share or Save/Download option. Some hosts block downloads from other websites.";
  result.append(note);
  result.hidden = false;
  result.className = "result-box";
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  let url;
  try { url = new URL(input.value.trim()); }
  catch { showError("Please enter a valid video-file URL."); return; }
  if (!["http:", "https:"].includes(url.protocol)) {
    showError("Only HTTP and HTTPS video links are supported."); return;
  }
  if (url.username || url.password) {
    showError("For your security, links containing a username or password are not accepted."); return;
  }
  const filename = url.pathname.split("/").pop() || "";
  const extension = filename.includes(".") ? filename.split(".").pop().toLowerCase() : "";
  if (!allowedExtensions.has(extension)) {
    showError("This does not look like a direct video-file link. The URL must end in MP4, WEBM, MOV, M4V or OGV (a query string is okay)."); return;
  }
  showReady(url);
});

input.addEventListener("input", clearResult);
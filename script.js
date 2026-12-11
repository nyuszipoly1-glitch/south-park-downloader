const form = document.querySelector("#download-form");
const input = document.querySelector("#video-url");
const result = document.querySelector("#download-result");

const allowedExtensions = new Set(["mp4", "webm", "mov", "m4v", "ogv"]);

function showMessage(message, type = "") {
  result.hidden = false;
  result.className = type ? `result-box ${type}` : "result-box";
  result.textContent = message;
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const raw = input.value.trim();

  let url;
  try {
    url = new URL(raw);
  } catch {
    showMessage("Please enter a valid video-file URL.", "error");
    return;
  }

  if (!["http:", "https:"].includes(url.protocol)) {
    showMessage("Only secure web links (HTTPS) and HTTP links are supported.", "error");
    return;
  }

  const extension = url.pathname.split(".").pop().toLowerCase();
  if (!allowedExtensions.has(extension)) {
    showMessage("This does not look like a direct video-file link. Use a URL ending in MP4, WEBM, MOV, M4V or OGV.", "error");
    return;
  }

  showMessage("Opening your direct video file. Your browser or the file host will handle the download. If it opens in a player instead, use the browser's Save/Download option.");
  const link = document.createElement("a");
  link.href = url.href;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.download = "";
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  link.remove();
});

input.addEventListener("input", () => {
  if (!result.hidden) result.hidden = true;
});

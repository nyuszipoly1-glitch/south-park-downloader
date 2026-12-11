# South Park Downloader

A responsive website for discovering supported public video pages and downloading videos you are authorized to save.

## Live website

https://south-park-downloader-api.nyuszipoly1.workers.dev/

The frontend files in `public/` and the API are served from the same Cloudflare Worker. The previous `south-park-downloader.pages.dev` Direct Upload project is not the active deployment.

## Video fetcher API

The API runs on Cloudflare Workers + Containers. A Worker routes API requests to a container running the FastAPI + yt-dlp backend. The container image installs FFmpeg and the Python dependencies from `backend/requirements.txt`.

Health checks:

- https://south-park-downloader-api.nyuszipoly1.workers.dev/healthz
- https://south-park-downloader-api.nyuszipoly1.workers.dev/api/health

## Cloudflare deployment

The Worker is named `south-park-downloader-api` and configured in `wrangler.jsonc`.

Cloudflare Workers Builds is connected to this repository's `main` branch. Changes to `public/`, `worker/`, `backend/`, `wrangler.jsonc`, or the Node package manifests trigger a deployment using:

- Build: `npm install --include=dev`
- Deploy: `npm run deploy`

Workers Builds builds `backend/Dockerfile`, publishes the image to Cloudflare's managed registry, and deploys the Worker and Container.

The API container uses the `basic` instance size (1 GiB memory, 4 GB disk), allows outbound internet access for yt-dlp, and becomes inactive after 10 minutes without activity. The Worker also applies a per-client approximate rate limit of 12 units per minute; video downloads consume four units and metadata lookups consume one. Cloudflare Workers Paid includes a limited monthly Container allowance; additional active memory, CPU, disk, Worker, Durable Object, logging, and egress usage may be billed separately. Monitor usage in the Cloudflare dashboard.

## Local API development

```bash
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

For local frontend testing, set `window.DOWNLOADER_API_BASE` in `public/api-config.js` to `http://localhost:8000`.

## Supported use and limitations

- The API can inspect and download videos from public pages supported by yt-dlp, as well as direct video URLs.
- It does not host a catalogue of South Park episodes.
- Use it only for videos you own or have permission to save.
- It does not bypass DRM, paywalls, login requirements, or other access controls. Some websites prohibit downloading or may change their delivery systems.
- The service processes the supplied URL on its server. Do not submit private links or links containing access tokens.

## Disclaimer

South Park and its characters are the property of their respective rights holders. This independent project is not affiliated with or endorsed by them.

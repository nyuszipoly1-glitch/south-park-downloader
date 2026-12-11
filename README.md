# South Park Downloader

A responsive website for discovering supported public video pages and downloading videos you are authorized to save.

## Website

The static frontend is published with Cloudflare Pages:
https://south-park-downloader.pages.dev

## Video fetcher API

The API runs on Cloudflare Workers + Containers. A Worker routes API requests to a container running the existing FastAPI + yt-dlp backend. The container image installs FFmpeg and the Python dependencies from `backend/requirements.txt`.

### Cloudflare deployment

The Worker is configured in `wrangler.jsonc` and is named `south-park-downloader-api`.

1. In the Cloudflare dashboard, open **Workers & Pages** and create a Worker connected to this GitHub repository.
2. Select the `main` branch and set the repository root directory to `/`.
3. Set the build command to `npm install --include=dev` and the deploy command to `npm run deploy`.
4. Keep the Worker name as `south-park-downloader-api` (it must match `wrangler.jsonc`).
5. Save and deploy. Workers Builds will build `backend/Dockerfile`, publish the image to Cloudflare's managed registry, and deploy the Worker and Container.
6. Wait for the first Container to finish provisioning, then check:
   - `https://south-park-downloader-api.nyuszipoly1.workers.dev/healthz`
   - `https://south-park-downloader-api.nyuszipoly1.workers.dev/api/health`

The API container uses the `basic` instance size (1 GiB memory, 4 GB disk), allows outbound internet access for yt-dlp, and is configured to become inactive after 10 minutes without activity. Cloudflare Workers Paid includes a limited monthly Container allowance; additional active memory, CPU, disk, Worker, Durable Object, logging, and egress usage may be billed separately. Monitor usage in the Cloudflare dashboard.

### Local API development

```bash
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

Set `window.DOWNLOADER_API_BASE` in `api-config.js` to `http://localhost:8000` for local frontend testing.

## Supported use and limitations

- The API can inspect and download videos from public pages supported by yt-dlp, as well as direct video URLs.
- It does not host a catalogue of South Park episodes.
- Use it only for videos you own or have permission to save.
- It does not bypass DRM, paywalls, login requirements, or other access controls. Some websites prohibit downloading or may change their delivery systems.
- The service processes the supplied URL on its server. Do not submit private links or links containing access tokens.

## Disclaimer

South Park and its characters are the property of their respective rights holders. This independent project is not affiliated with or endorsed by them.

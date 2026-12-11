# South Park Downloader

A responsive website for discovering supported public video pages and downloading videos you are authorized to save.

## Website

The static frontend is published with Cloudflare Pages:
https://south-park-downloader.pages.dev

## Video fetcher API

The frontend uses a separate FastAPI service powered by yt-dlp. Static hosting cannot run Python or video extraction software, so the API runs as a separate Docker web service.

### Deploy the API

1. Open https://dashboard.render.com/blueprints and connect this GitHub repository.
2. Select the repository and deploy the Blueprint from `render.yaml`. The service is configured with `plan: free`; keep the compute plan set to **Free ($0/month)**.
3. Wait until the service reports healthy at `/api/health`.
4. If Render assigns a hostname other than `https://south-park-downloader-api.onrender.com`, update `api-config.js` with the actual service URL and commit the change.
5. If you changed `api-config.js`, publish the updated frontend to the existing Cloudflare Pages project.

The free Render instance may sleep after 15 minutes without traffic, so the first request can take about a minute to start. Render's documented Free web-service plan does not require a payment card. If the dashboard asks you to add a card or shows a $1 authorization, stop and check that you have selected the **Free** compute plan rather than a paid instance. Do not add a card just to continue.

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

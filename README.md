# South Park Downloader

A responsive website for discovering supported public video pages and downloading videos you are authorized to save.

## Website

The static frontend is published with GitHub Pages:
https://nyuszipoly1-glitch.github.io/south-park-downloader/

## Video fetcher API

The frontend uses a separate FastAPI service powered by yt-dlp. GitHub Pages cannot run Python or video extraction software, so the API runs as a Docker web service.

### Deploy the API

1. Open https://dashboard.render.com/blueprints and connect this GitHub repository.
2. Select the repository and deploy the Blueprint from `render.yaml`.
3. Wait until the service reports healthy at `/api/health`.
4. If Render assigns a hostname other than `https://south-park-downloader-api.onrender.com`, update `api-config.js` with the actual service URL and commit the change.
5. The GitHub Pages workflow automatically republishes the frontend after the commit.

The free Render instance may sleep when idle, so the first request can take a little while to start.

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

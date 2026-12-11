import { DurableObject } from "cloudflare:workers";

const PORT = 8000;
const INACTIVITY_TIMEOUT_MS = 10 * 60 * 1000;
const FRONTEND_ORIGIN = "https://south-park-downloader-api.nyuszipoly1.workers.dev,https://south-park-downloader.pages.dev";

export class DownloaderContainer extends DurableObject {
  starting;
  monitoring;

  constructor(ctx, env) {
    super(ctx, env);
    if (ctx.container?.running) {
      void ctx.blockConcurrencyWhile(() => ctx.container.setInactivityTimeout(INACTIVITY_TIMEOUT_MS));
      this.observeExit();
    }
  }

  async fetch(request) {
    this.starting ??= this.startAndWaitForPort().finally(() => { this.starting = undefined; });
    await this.starting;
    const url = new URL(request.url);
    url.protocol = "http:";
    url.host = "container";
    const forwarded = new Request(url, request);
    forwarded.headers.delete("host");
    return this.ctx.container.getTcpPort(PORT).fetch(forwarded);
  }

  async startAndWaitForPort() {
    const container = this.ctx.container;
    if (!container) throw new Error("Cloudflare Container binding is unavailable.");

    // Durable Object-scheduled containers do not roll forward automatically.
    // Replace a running instance when this deployment points at a new image.
    const configuredImage = container.images.backend;
    const runningInfo = container.running ? await container.inspect() : null;
    if (runningInfo?.image && runningInfo.image !== configuredImage) {
      await container.destroy("Replacing outdated downloader image");
    }

    if (!container.running) {
      container.start({
        image: configuredImage,
        instance: "basic",
        enableInternet: true,
        env: { ALLOWED_ORIGINS: FRONTEND_ORIGIN, PORT: String(PORT) },
      });
    }
    this.observeExit();
    await container.setInactivityTimeout(INACTIVITY_TIMEOUT_MS);
    const port = container.getTcpPort(PORT);
    for (let attempt = 0; attempt < 100; attempt++) {
      try {
        const response = await port.fetch("http://container/api/health", { signal: AbortSignal.timeout(1000) });
        await response.body?.cancel();
        if (response.ok) return;
      } catch {
        // The API process may still be starting.
      }
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    throw new Error("The video fetcher did not become ready on port 8000.");
  }

  observeExit() {
    if (this.monitoring) return;
    this.monitoring = this.ctx.container.monitor()
      .then(() => console.log("Downloader container exited."))
      .catch((error) => console.error("Downloader container failed:", error))
      .finally(() => { this.monitoring = undefined; });
    this.ctx.waitUntil(this.monitoring);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // Serve the static site from the Worker Assets binding.
    if (!url.pathname.startsWith("/api/") && url.pathname !== "/healthz") {
      return env.ASSETS.fetch(request);
    }

    if (url.pathname === "/healthz") {
      return Response.json({ ok: true, service: "South Park Downloader API gateway" });
    }

    if (!["GET", "OPTIONS"].includes(request.method)) {
      return Response.json({ detail: "Method not allowed" }, {
        status: 405,
        headers: { Allow: "GET, OPTIONS" },
      });
    }

    if (request.method === "OPTIONS") {
      const origin = request.headers.get("Origin") || "";
      const allowed = origin === "https://south-park-downloader-api.nyuszipoly1.workers.dev" ||
        origin === "https://south-park-downloader.pages.dev";
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": allowed ? origin : "null",
          "Access-Control-Allow-Methods": "GET, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type",
          "Access-Control-Max-Age": "86400",
          "Vary": "Origin",
        },
      });
    }

    // Apply a per-client usage guard before starting billable container work.
    const clientKey = request.headers.get("CF-Connecting-IP") || "unknown";
    const weight = url.pathname === "/api/download" ? 2 : 1;
    const rate = await env.API_LIMITER.limit({ key: clientKey, delta: weight });
    if (!rate.success) {
      return Response.json(
        { detail: "Too many requests. Please wait a minute before trying again." },
        { status: 429, headers: { "Retry-After": "60" } },
      );
    }

    const backend = env.DOWNLOADER.getByName("primary");
    try {
      return await backend.fetch(request);
    } catch (error) {
      console.error("Downloader request failed:", error);
      return Response.json(
        { detail: "The video service is starting or temporarily unavailable. Please retry shortly." },
        { status: 503 },
      );
    }
  },
};
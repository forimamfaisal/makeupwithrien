import { env } from "cloudflare:workers";
import { httpServerHandler } from "cloudflare:node";
import { createServer } from "node:http";
import { createApp } from "./api.js";

const api = httpServerHandler(createServer(createApp({
  database: env.DB,
  pushPreviewPublicKey: env.STUDIO_PUSH_PREVIEW_PUBLIC_KEY,
  edge: {
    setupKey: env.RIEN_OWNER_SETUP_KEY,
    passwordPepper: env.STUDIO_PASSWORD_PEPPER,
    rateLimiter: env.RATE_LIMITER,
  },
})));

export default {
  fetch(request, env, ctx) {
    const url = new URL(request.url);
    const headers = new Headers(request.headers);
    headers.set("Host", url.host);
    headers.set("X-Forwarded-Proto", url.protocol.slice(0, -1));
    return api.fetch(new Request(request, { headers }), env, ctx);
  },
};

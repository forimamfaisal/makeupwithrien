import { env } from "cloudflare:workers";
import { httpServerHandler } from "cloudflare:node";
import { createServer } from "node:http";
import { createApp } from "./api.js";

const app = createApp({
  database: env.DB,
  google: {
    clientId: env.GOOGLE_CLIENT_ID,
    clientSecret: env.GOOGLE_CLIENT_SECRET,
    tokenKey: env.GOOGLE_TOKEN_KEY,
  },
  edge: {
    setupKey: env.RIEN_OWNER_SETUP_KEY,
    passwordPepper: env.STUDIO_PASSWORD_PEPPER,
    rateLimiter: env.RATE_LIMITER,
  },
});
const api = httpServerHandler(createServer(app));

export default {
  scheduled(event, _env, ctx) {
    switch (event.cron) {
      case "*/15 * * * *":
        ctx.waitUntil(Promise.resolve(app.locals.syncGoogle()));
        break;
      case "0 19 * * *":
        ctx.waitUntil(app.locals.copyToGoogleSheets());
        break;
    }
  },
  fetch(request, env, ctx) {
    const url = new URL(request.url);
    const headers = new Headers(request.headers);
    headers.set("Host", url.host);
    headers.set("X-Forwarded-Proto", url.protocol.slice(0, -1));
    return api.fetch(new Request(request, { headers }), env, ctx);
  },
};

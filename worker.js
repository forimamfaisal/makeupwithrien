import { env } from "cloudflare:workers";
import { httpServerHandler } from "cloudflare:node";
import { createServer } from "node:http";
import { createApp } from "./api.js";
import { studioPush } from "./studio-web-push.js";
import { sendDailyReminders } from "./studio-reminders.js";

const api = httpServerHandler(createServer(createApp({
  database: env.DB,
  push: studioPush(env),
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
  async scheduled(controller, env) {
    const push = studioPush(env);
    if (!push) return;
    await sendDailyReminders(env.DB, (device, message) => push.send(env.DB, device, message), controller.scheduledTime);
  },
};

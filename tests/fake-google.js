import { createServer } from "node:http";

export const refreshToken = "fake-test-refresh-token";

export function createFakeGoogle() {
  const calls = [];
  const events = new Map();
  const fake = { calls, events, busy: [], fail: "", revoked: false };
  fake.server = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const body = raw && (req.headers["content-type"]?.startsWith("application/json")
      ? JSON.parse(raw) : Object.fromEntries(new URLSearchParams(raw)));
    const { url, method } = req;
    calls.push({ method, url, body });
    const reply = (status, value) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(value === undefined ? undefined : JSON.stringify(value));
    };
    if (fake.fail && url.includes(fake.fail)) return reply(503, { error: "fake upstream failure" });
    if (url === "/token" && method === "POST") {
      if (body.grant_type === "authorization_code" && body.code === "studio-code")
        return reply(200, { access_token: "fake-access-token", refresh_token: refreshToken });
      if (body.grant_type === "refresh_token" && body.refresh_token === refreshToken)
        return reply(200, { access_token: "fake-access-token" });
      return reply(400, { error: "invalid_grant" });
    }
    if (url === "/revoke" && method === "POST") {
      fake.revoked = body.token === refreshToken;
      return reply(200, {});
    }
    if (req.headers.authorization !== "Bearer fake-access-token") return reply(401, {});
    if (url === "/calendars" && method === "POST") return reply(200, { id: "test-calendar" });
    if (url === "/freeBusy" && method === "POST")
      return reply(200, { calendars: { primary: { busy: fake.busy }, ignored: { busy: [] } } });
    const path = "/calendars/test-calendar/events";
    if (url === path && method === "POST") {
      if (events.has(body.id)) return reply(409, {});
      events.set(body.id, body);
      return reply(200, body);
    }
    if (url.startsWith(path + "/")) {
      const id = url.slice(path.length + 1);
      if (!events.has(id)) return reply(404, {});
      if (method === "PATCH") {
        const event = { ...events.get(id), ...body };
        events.set(id, event);
        return reply(200, event);
      }
      if (method === "DELETE") {
        events.delete(id);
        return reply(204);
      }
    }
    reply(404, {});
  });
  fake.config = (base) => ({
    clientId: "fake-client-id", clientSecret: "fake-client-secret",
    tokenKey: Buffer.alloc(32, 5).toString("base64"), apiBase: base, oauthBase: base,
  });
  return fake;
}

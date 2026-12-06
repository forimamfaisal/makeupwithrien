import { randomBytes } from "node:crypto";

export const googleScopes = [];
export const googleConnectionKey = "auth_google_connection";
export const googleConnectionMatches = "EXISTS (SELECT 1 FROM settings WHERE key='auth_google_connection' AND value=?)";
const stateKey = "auth_google_oauth_state";
const unavailable = "Google could not authorize the connection. Try again.";

export function googleOAuth(db, config = {}, { isolateRequests = false } = {}) {
  const { clientId, clientSecret, tokenKey, fetch: request = (...args) => globalThis.fetch(...args),
    oauthBase = "https://oauth2.googleapis.com", apiBase = "https://www.googleapis.com/calendar/v3" } = config;
  const keyBytes = tokenKey && /^[A-Za-z0-9+/]{43}=$/.test(tokenKey) ? Buffer.from(tokenKey, "base64") : null;
  const configured = Boolean(clientId && clientSecret && keyBytes?.length === 32);
  const get = async (key) => (await db.prepare("SELECT value FROM settings WHERE key=?").get(key))?.value;
  const save = (key, value) => db.prepare(`INSERT INTO settings VALUES (?,?)
    ON CONFLICT(key) DO UPDATE SET value=excluded.value`).run(key, value);
  const connection = () => configured ? get(googleConnectionKey) : null;
  const cryptoKey = () => crypto.subtle.importKey("raw", keyBytes, "AES-GCM", false, ["encrypt", "decrypt"]);

  async function encrypt(token) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await cryptoKey(), Buffer.from(token));
    return Buffer.concat([iv, Buffer.from(cipher)]).toString("base64");
  }
  async function decrypt(token) {
    const bytes = Buffer.from(token, "base64");
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: bytes.subarray(0, 12) }, await cryptoKey(), bytes.subarray(12),
    );
    return Buffer.from(plain).toString();
  }
  async function googleRequest(url, options, message, signal, accept = []) {
    try {
      const deadline = AbortSignal.timeout(10000);
      const response = await request(url, {
        ...options, redirect: "error", signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
      });
      if (accept.includes(response.status)) return { status: response.status };
      if (!response.ok) throw new Error();
      return response.status === 204 ? {} : await response.json();
    } catch {
      throw new Error(message);
    }
  }
  const form = (values) => ({
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(values),
  });
  const token = (values, signal) => googleRequest(oauthBase + "/token", form({
    client_id: clientId, client_secret: clientSecret, ...values,
  }), unavailable, signal);

  async function googleAccessToken(raw, signal) {
    const refreshToken = await decrypt(JSON.parse(raw).refreshToken).catch(() => { throw new Error(unavailable); });
    const data = await token({ grant_type: "refresh_token", refresh_token: refreshToken }, signal);
    if (!data.access_token) throw new Error(unavailable);
    return data.access_token;
  }
  const hooks = [];
  let queue = Promise.resolve();
  const serialized = (operation) => {
    if (isolateRequests) return operation();
    const next = queue.then(operation);
    queue = next.catch(() => {});
    return next;
  };
  function mount(app, auth, redirectUri) {
    function owner(req, res, next) {
      if (res.locals.studioSession.is_tester)
        return res.status(403).json({ error: "Only the studio owner can manage Google." });
      if (!configured) return res.status(503).json({ error: "Google is not configured." });
      next();
    }
    app.get("/api/google/connect", auth, owner, async (req, res) => {
      if (await connection()) return res.status(409).json({ error: "Disconnect Google before connecting again." });
      const state = randomBytes(32).toString("hex");
      const session = res.locals.studioSession.hash;
      const redirect = redirectUri(req);
      await save(stateKey, JSON.stringify({ state, session, redirect, expires: Date.now() + 600000 }));
      const url = new URL(oauthBase === "https://oauth2.googleapis.com"
        ? "https://accounts.google.com/o/oauth2/v2/auth" : oauthBase + "/authorize");
      url.search = new URLSearchParams({
        client_id: clientId, redirect_uri: redirect, response_type: "code", scope: [...new Set(googleScopes)].join(" "),
        access_type: "offline", prompt: "consent", include_granted_scopes: "true", state,
      });
      res.redirect(url.href);
    });
    app.get("/api/google/callback", auth, owner, async (req, res) => {
      const connected = await serialized(async () => {
        const raw = await get(stateKey);
        if (!raw || typeof req.query.state !== "string") return false;
        const pending = JSON.parse(raw);
        const redirect = redirectUri(req);
        if (pending.state !== req.query.state || pending.expires <= Date.now() ||
            pending.session !== res.locals.studioSession.hash || pending.redirect !== redirect) return false;
        const used = await db.prepare("DELETE FROM settings WHERE key=? AND value=?").run(stateKey, raw);
        const { code } = req.query;
        if (!used.meta.changes || typeof code !== "string" || !code || await connection()) return false;
        try {
          const data = await token({ grant_type: "authorization_code", code, redirect_uri: redirect });
          if (!data.refresh_token || !data.access_token) return false;
          const link = JSON.stringify({
            refreshToken: await encrypt(data.refresh_token),
            scopes: (data.scope || googleScopes.join(" ")).split(/\s+/).filter(Boolean),
          });
          const stored = await db.prepare("INSERT INTO settings VALUES (?,?) ON CONFLICT(key) DO NOTHING")
            .run(googleConnectionKey, link);
          if (!stored.meta.changes) return false;
          const results = await Promise.all(hooks.map((hook) => hook.onConnect?.(link, data.access_token)));
          return results.every((result) => result !== false);
        } catch {
          return false;
        }
      });
      res.redirect(`/studio?section=settings&google=${connected ? "connected" : "error"}`);
    });
    app.post("/api/google/disconnect", auth, owner, async (req, res) => {
      await serialized(async () => {
        const raw = await connection();
        await db.batch([
          db.prepare("DELETE FROM settings WHERE key IN (?,?)").bind(googleConnectionKey, stateKey),
          ...hooks.flatMap((hook) => hook.disconnectStatements?.() ?? []),
        ]);
        if (raw) {
          try {
            const refreshToken = await decrypt(JSON.parse(raw).refreshToken);
            await googleRequest(oauthBase + "/revoke", form({ token: refreshToken }), unavailable, undefined, [200]);
          } catch {}
        }
      });
      res.json({ ok: true });
    });
    return owner;
  }
  return {
    apiBase, configured, connection, get, googleAccessToken, googleRequest, mount, serialized, isolateRequests,
    register: (hook) => hooks.push(hook),
  };
}

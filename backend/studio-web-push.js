const encode = (value) => new TextEncoder().encode(value);
const decodeKey = (value) => Uint8Array.from(atob(value.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const base64url = (value) => btoa(String.fromCharCode(...value)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const concat = (...parts) => {
  const result = new Uint8Array(parts.reduce((n, part) => n + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
};

export const isPushKey = (value) => typeof value === "string" && /^B[A-Za-z0-9_-]{86}$/.test(value) &&
  decodeKey(value)[0] === 4;

export function allowedPushEndpoint(value) {
  const url = URL.parse(value);
  if (!url || url.protocol !== "https:" || url.port || url.username || url.password || url.hash) return false;
  return (
    (url.hostname === "web.push.apple.com" && url.pathname.startsWith("/")) ||
    (url.hostname === "fcm.googleapis.com" && url.pathname.startsWith("/fcm/send/")) ||
    (url.hostname === "updates.push.services.mozilla.com" && url.pathname.startsWith("/wpush/")) ||
    (url.hostname.endsWith(".notify.windows.com") && url.pathname.startsWith("/"))
  );
}

const hkdf = async (key, salt, info, length) => {
  const material = await crypto.subtle.importKey("raw", key, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, material, length * 8));
};

export async function encryptPush(subscription, plaintext, {
  salt = crypto.getRandomValues(new Uint8Array(16)),
  sender,
} = {}) {
  const recipient = decodeKey(subscription.p256dh);
  const auth = decodeKey(subscription.auth);
  sender ??= await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const senderRaw = new Uint8Array(await crypto.subtle.exportKey("raw", sender.publicKey));
  const receiver = await crypto.subtle.importKey("raw", recipient, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const secret = await crypto.subtle.deriveBits({ name: "ECDH", public: receiver }, sender.privateKey, 256);
  const ikm = await hkdf(secret, auth, concat(encode("WebPush: info\0"), recipient, senderRaw), 32);
  const key = await hkdf(ikm, salt, encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(ikm, salt, encode("Content-Encoding: nonce\0"), 12);
  const aes = await crypto.subtle.importKey("raw", key, "AES-GCM", false, ["encrypt"]);
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aes, concat(plaintext, Uint8Array.of(2)));
  return concat(salt, Uint8Array.of(0, 0, 16, 0, senderRaw.length), senderRaw, new Uint8Array(ciphertext));
}

export async function vapidToken({ subject, publicKey, privateKey }, audience, now) {
  const key = decodeKey(publicKey);
  const signer = await crypto.subtle.importKey("jwk", {
    kty: "EC", crv: "P-256", x: base64url(key.slice(1, 33)), y: base64url(key.slice(33)),
    d: privateKey,
  }, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const jwt = [JSON.stringify({ typ: "JWT", alg: "ES256" }), JSON.stringify({
    aud: audience, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject,
  })].map((part) => base64url(encode(part))).join(".");
  const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, signer, encode(jwt));
  return jwt + "." + base64url(new Uint8Array(signature));
}

export function studioPush(env, { fetcher = fetch, now = Date.now } = {}) {
  const publicKey = env.STUDIO_PUSH_PUBLIC_KEY;
  const privateKey = env.STUDIO_PUSH_PRIVATE_KEY;
  const subject = env.STUDIO_PUSH_SUBJECT;
  if (!isPushKey(publicKey) || !/^[A-Za-z0-9_-]{43}$/.test(privateKey) ||
    !/^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/.test(subject)) return null;
  return {
    publicKey,
    async send(db, device, payload) {
      if (!allowedPushEndpoint(device.endpoint)) {
        await forgetDevice(db, device);
        return "expired";
      }
      const plain = encode(JSON.stringify(payload));
      if (plain.length > 3993) throw new Error("Studio notification is too large.");
      const [token, body] = await Promise.all([
        vapidToken({ subject, publicKey, privateKey }, new URL(device.endpoint).origin, now()),
        encryptPush(device, plain),
      ]);
      const response = await fetcher(device.endpoint, {
        method: "POST", redirect: "manual", signal: AbortSignal.timeout(8000), body,
        headers: {
          Authorization: `vapid t=${token}, k=${publicKey}`,
          "Content-Encoding": "aes128gcm",
          "Content-Type": "application/octet-stream",
          TTL: payload.tag === "studio-test" ? "60" : "43200",
        },
      });
      await response.body?.cancel();
      if (response.status === 404 || response.status === 410) {
        await forgetDevice(db, device);
        return "expired";
      }
      return response.ok ? "accepted" : "failed";
    },
  };
}

function forgetDevice(db, { endpoint, p256dh, auth }) {
  return db.prepare("DELETE FROM studio_push_subscriptions WHERE endpoint=? AND p256dh=? AND auth=?")
    .bind(endpoint, p256dh, auth).run();
}

import React, { useEffect, useState } from "react";
import { BellRing, Smartphone } from "lucide-react";
import { api, Button } from "./ui-shared.jsx";
import { clearStudioInstallPrompt, isStudioStandalone, standaloneDisplay, studioInstallPrompt } from "./studio-install.js";
import { reminderSendTime } from "../shared/studio-reminder-schedule.js";

const path = "/studio/push";
const nativeInstall = typeof navigator.install === "function";

function applicationKey(key) {
  return Uint8Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/")), (char) => char.charCodeAt(0));
}

async function waitForActiveWorker(registration) {
  const worker = registration.active || registration.installing || registration.waiting;
  const unavailable = "Couldn't activate Studio notifications. Try again.";
  if (!worker) throw new Error(unavailable);
  await new Promise((resolve, reject) => {
    const onStateChange = () => {
      if (worker.state !== "activated" && worker.state !== "redundant") return;
      worker.removeEventListener("statechange", onStateChange);
      if (worker.state === "activated") resolve();
      else reject(new Error(unavailable));
    };
    worker.addEventListener("statechange", onStateChange);
    onStateChange();
  });
}

export default function StudioAppSettings() {
  const [installed, setInstalled] = useState(isStudioStandalone);
  const [canPrompt, setCanPrompt] = useState(() => Boolean(studioInstallPrompt()));
  const [installStatus, setInstallStatus] = useState("");
  const [registration, setRegistration] = useState(null);
  const [config, setConfig] = useState(null);
  const [subscription, setSubscription] = useState(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const canRegister = "serviceWorker" in navigator;
  const supported = canRegister && "PushManager" in window && "Notification" in window;

  useEffect(() => {
    const update = () => {
      setCanPrompt(Boolean(studioInstallPrompt()));
      setInstalled(isStudioStandalone());
    };
    const onInstalled = () => setInstalled(true);
    window.addEventListener("studio-install-change", update);
    window.addEventListener("appinstalled", onInstalled);
    standaloneDisplay.addEventListener("change", update);
    return () => {
      window.removeEventListener("studio-install-change", update);
      window.removeEventListener("appinstalled", onInstalled);
      standaloneDisplay.removeEventListener("change", update);
    };
  }, []);

  useEffect(() => {
    if (!canRegister) return;
    let current = true;
    (async () => {
      const worker = await navigator.serviceWorker.register("/studio-sw.js", { scope: "/studio" });
      if (!supported || !current) return;
      const settings = await api(path);
      if (!current) return;
      setConfig(settings);
      if (!settings.publicKey) return;
      await waitForActiveWorker(worker);
      const device = await worker.pushManager.getSubscription();
      const state = device && await api(path + "/status", { endpoint: device.endpoint });
      if (!current) return;
      setRegistration(worker);
      setSubscription(device);
      setSaved(Boolean(state?.saved));
    })().catch((cause) => {
      if (current) setError(cause.message || "Couldn't load notifications.");
    });
    return () => { current = false; };
  }, [canRegister, supported, attempt]);

  async function install() {
    const prompt = studioInstallPrompt();
    if (!nativeInstall && !prompt) return;
    clearStudioInstallPrompt();
    setCanPrompt(false);
    try {
      const choice = nativeInstall ? await navigator.install() : await prompt.prompt();
      if (nativeInstall || choice.outcome === "accepted") {
        setInstalled(true);
        setInstallStatus("Studio was installed or opened.");
      }
    } catch (cause) {
      if (cause.name !== "AbortError") setInstallStatus("Use the browser menu to install Studio instead.");
    }
  }

  async function enable() {
    setBusy("enable");
    setError("");
    setStatus("");
    try {
      const key = applicationKey(config.publicKey);
      const currentKey = subscription?.options?.applicationServerKey;
      const matches = !currentKey || new Uint8Array(currentKey).every((byte, index) => byte === key[index]);
      if (subscription && !matches) await subscription.unsubscribe();
      const device = (matches && subscription) || await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: key,
      });
      setSubscription(device);
      await api(path, device.toJSON(), "PUT");
      setSaved(true);
      setStatus("Notifications are on for this device.");
    } catch (cause) {
      setError(Notification.permission === "denied"
        ? "Notifications are blocked. Allow them in your device or browser settings, then try again."
        : cause.message || "Couldn't enable notifications. Try again.");
    } finally {
      setBusy("");
    }
  }

  async function disable() {
    setBusy("disable");
    setError("");
    setStatus("");
    try {
      await api(path, { endpoint: subscription.endpoint }, "DELETE");
      setSaved(false);
      await subscription.unsubscribe();
      setSubscription(null);
      setStatus("Notifications are off for this device.");
    } catch (cause) {
      setError(cause.message || "Couldn't turn off notifications. Try again.");
    } finally {
      setBusy("");
    }
  }

  async function testNotification() {
    setBusy("test");
    setError("");
    setStatus("");
    try {
      const result = await api(path + "/test", { endpoint: subscription.endpoint });
      if (!result.sent) {
        setSaved(false);
        await subscription.unsubscribe();
        setSubscription(null);
        setStatus("This device's subscription expired. Turn on notifications again.");
        return;
      }
      setStatus("Check your device for the test notification.");
    } catch (cause) {
      setError(cause.message || "Couldn't send the test notification. Try again.");
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="studio-app-settings">
      <section className="panel padded device-panel" aria-labelledby="studio-install-title">
        <div className="device-panel-heading">
          <Smartphone size={23} aria-hidden="true" />
          <div>
            <h2 id="studio-install-title">Install Studio</h2>
            <p>Open Studio directly from your home screen.</p>
          </div>
        </div>
        {installed ? (
          <p className="device-state">Installed on this device</p>
        ) : (
          <>
            {(nativeInstall || canPrompt) && <Button type="button" onClick={install}>Install Studio</Button>}
            <dl className="device-instructions">
              <div><dt>iPhone or iPad</dt><dd>In Safari, tap Share, then Add to Home Screen. Open the app to enable notifications (iOS or iPadOS 16.4+).</dd></div>
              {!nativeInstall && !canPrompt && <div><dt>Android or desktop</dt><dd>In the browser menu, choose Install app or Add to home screen if available.</dd></div>}
            </dl>
          </>
        )}
        {installStatus && <p role="status">{installStatus}</p>}
      </section>
      <section className="panel padded device-panel" aria-labelledby="studio-notifications-title">
        <div className="device-panel-heading">
          <BellRing size={23} aria-hidden="true" />
          <div>
            <h2 id="studio-notifications-title">Reminder notifications</h2>
            <p>Just for you, on this device. Nothing is sent to clients.</p>
          </div>
        </div>
        <p className="device-preview">Once a day at <strong>{reminderSendTime}</strong>, Studio sends one reminder if there are jobs tomorrow, unpaid deposits, or balances due at H-7.</p>
        {!supported ? (
          <p>{installed ? "This device doesn't support Studio notifications." : "Notifications aren't available in this browser window. On iPhone or iPad, open the installed app first."}</p>
        ) : config && !config.publicKey ? (
          <p>{config.allowed ? "Studio notifications aren't configured." : "Only the Studio owner can turn on reminder notifications."}</p>
        ) : registration ? (
          <>
            <p className="device-state">Notifications {saved ? "on" : "off"} for this device</p>
            <div className="device-actions">
              {saved ? (
                <Button type="button" disabled={Boolean(busy)} onClick={testNotification}>
                  {busy === "test" ? "Sending…" : "Send test notification"}
                </Button>
              ) : (
                <Button type="button" disabled={Boolean(busy)} onClick={enable}>
                  {busy === "enable" ? "Turning on…" : "Enable notifications"}
                </Button>
              )}
              {subscription && (
                <Button type="button" secondary disabled={Boolean(busy)} onClick={disable}>
                  {busy === "disable" ? "Turning off…" : "Turn off"}
                </Button>
              )}
            </div>
          </>
        ) : !error ? <p role="status">Checking notification support…</p> : (
          <Button type="button" secondary onClick={() => { setError(""); setAttempt(attempt + 1); }}>Try again</Button>
        )}
        {status && <p role="status">{status}</p>}
        {error && <p className="device-error" role="alert">{error}</p>}
      </section>
    </div>
  );
}

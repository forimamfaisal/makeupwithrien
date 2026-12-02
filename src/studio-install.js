import { getStored, setStored } from "./storage.js";

const manifest = document.querySelector('link[rel="manifest"]');
const publicManifest = manifest.getAttribute("href");
const theme = document.querySelector('meta[name="theme-color"]');
const publicTheme = theme.content;
let installPrompt;
const isStudio = (path) => path === "/studio" || path === "/studio/";
const launchKey = "rien-studio-app-launch";
export const standaloneDisplay = window.matchMedia("(display-mode: standalone)");
const inStandaloneWindow = () => standaloneDisplay.matches || navigator.standalone === true;
const launchedStudio = inStandaloneWindow() && isStudio(location.pathname) &&
  new URLSearchParams(location.search).get("app") === "studio";
if (launchedStudio) setStored("sessionStorage", launchKey, "1");
const studioWindow = launchedStudio || getStored("sessionStorage", launchKey, "") === "1";
export const isStudioStandalone = () => studioWindow && inStandaloneWindow();

export function setStudioManifest(path) {
  const studio = isStudio(path);
  const href = studio ? "/studio.webmanifest" : publicManifest;
  if (manifest.getAttribute("href") === href) return;
  manifest.setAttribute("href", href);
  theme.content = studio ? "#F3F1EA" : publicTheme;
  installPrompt = undefined;
}

setStudioManifest(location.pathname);
window.addEventListener("beforeinstallprompt", (event) => {
  if (!isStudio(location.pathname)) return;
  event.preventDefault();
  installPrompt = event;
  window.dispatchEvent(new Event("studio-install-change"));
});
window.addEventListener("appinstalled", () => {
  installPrompt = undefined;
  window.dispatchEvent(new Event("studio-install-change"));
});

export const studioInstallPrompt = () => installPrompt;
export function clearStudioInstallPrompt() {
  installPrompt = undefined;
}

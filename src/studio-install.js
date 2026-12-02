const manifest = document.querySelector('link[rel="manifest"]');
const publicManifest = manifest.getAttribute("href");
const theme = document.querySelector('meta[name="theme-color"]');
const publicTheme = theme.content;
let installPrompt;
const isStudio = (path) => path === "/studio" || path === "/studio/";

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

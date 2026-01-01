export function getStored(kind, key, fallback) {
  try {
    return globalThis[kind].getItem(key) || fallback;
  } catch {
    return fallback;
  }
}
export function setStored(kind, key, value) {
  try {
    globalThis[kind].setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

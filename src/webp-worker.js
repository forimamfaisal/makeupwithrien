import encode from "@jsquash/webp/encode.js";

self.onmessage = async ({ data }) => {
  try {
    const bytes = await encode(data, { quality:88 });
    self.postMessage(new Blob([bytes], { type:"image/webp" }));
  } catch {
    self.postMessage(null);
  }
};

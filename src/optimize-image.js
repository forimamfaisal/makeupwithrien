function encodeWebP(worker, pixels) {
  return new Promise((resolve, reject) => {
    worker.onmessage = ({ data }) => resolve(data);
    worker.onerror = () => reject(new Error("Could not convert the image. Try another photo."));
    worker.postMessage(pixels, [pixels.data.buffer]);
  });
}

export async function optimize(file) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 20000000)
    throw new Error("Choose a JPEG, PNG or WebP under 20 MB.");
  const bitmap = await createImageBitmap(file);
  let worker;
  try {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { alpha:false });
    // WebKit can decode WebP but returns PNG when asked to encode it.
    canvas.width = canvas.height = 1;
    if (!canvas.toDataURL("image/webp").startsWith("data:image/webp;"))
      worker = new Worker(new URL("./webp-worker.js", import.meta.url), { type:"module" });
    for (const size of [2048, 1600, 1200, 900]) {
      const scale = Math.min(1, size / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      context.fillStyle = "white";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = worker
        ? await encodeWebP(worker, context.getImageData(0,0,canvas.width,canvas.height))
        : await new Promise(resolve => canvas.toBlob(resolve, "image/webp", .88));
      if (blob?.type === "image/webp" && blob.size < 900 * 1024) return blob;
    }
    throw new Error("Could not compress this image enough. Try a smaller photo.");
  } finally {
    worker?.terminate();
    bitmap.close();
  }
}

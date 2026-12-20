export function onRequest({ request, env }) {
  if (!env.STUDIO_API) return new Response("Studio API unavailable", { status: 503 });
  // Keep the Pages URL so the Worker can validate the browser's Origin.
  return env.STUDIO_API.fetch(request);
}

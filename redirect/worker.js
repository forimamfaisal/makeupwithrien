export default {
  fetch(request, env = {}) {
    const url = new URL(request.url);
    url.protocol = "https:";
    url.hostname = env.REDIRECT_HOST ?? "byriendiaa.forimamfaisal.workers.dev";
    url.port = "";

    return new Response(null, {
      status: 301,
      headers: {
        Location: url.href,
        "Cache-Control": "no-store",
      },
    });
  },
};

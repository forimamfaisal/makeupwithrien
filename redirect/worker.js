export default {
  fetch(request) {
    const url = new URL(request.url);
    url.protocol = "https:";
    url.hostname = "byriendiaa.forimamfaisal.workers.dev";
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

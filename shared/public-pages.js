export const siteOrigin = "https://byriendiaa.pages.dev";

export const publicPages = {
  "/": {
    image: "/looks/the-bride-portrait-1365.webp",
    id: {
      title: "MUA Jakarta Selatan & Pusat untuk Pengantin dan Wisuda",
      description: "Riendia Salma melayani makeup pengantin, lamaran, wisuda, dan pesta di studio atau di lokasi Anda di Jakarta Selatan dan Jakarta Pusat. Lihat paket dan cek jadwal.",
    },
    en: {
      title: "Makeup artist in South & Central Jakarta",
      description: "Explore Riendia Salma's bridal, engagement, graduation and party makeup packages. Check dates for studio or on-location appointments in South and Central Jakarta.",
    },
  },
  "/pricelists/bride": {
    image: "/pricelists/bride-cover.jpg",
    id: {
      title: "Makeup Pengantin Jakarta dan Paket Lamaran",
      description: "Lihat paket makeup pengantin, lamaran, dan keluarga di Jakarta Selatan dan Jakarta Pusat. Bandingkan pilihan retouch dan cek jadwal Riendia Salma.",
    },
    en: {
      title: "Bridal and engagement makeup in Jakarta",
      description: "Compare bridal, engagement and family makeup packages in South and Central Jakarta, including retouch options and preparation tips.",
    },
  },
  "/pricelists/graduation": {
    image: "/pricelists/graduation-cover.jpg",
    id: {
      title: "Makeup Wisuda Jakarta untuk Wisudawan dan Pendamping",
      description: "Bandingkan paket makeup wisuda untuk wisudawan dan pendamping di Jakarta Selatan dan Jakarta Pusat. Cek jadwal Rien sesuai jam Anda harus siap.",
    },
    en: {
      title: "Graduation makeup in Jakarta",
      description: "Compare makeup packages for graduates and companions in South and Central Jakarta. Check dates and plan around the time you need to be ready.",
    },
  },
  "/pricelists/guest": {
    image: "/pricelists/guest-cover.jpg",
    id: {
      title: "Makeup Pesta dan Tamu Pernikahan di Jakarta",
      description: "Paket makeup untuk bridesmaid, tamu pernikahan, prom, dan pesta di Jakarta Selatan dan Jakarta Pusat. Lihat pilihan riasan dan panduan persiapan.",
    },
    en: {
      title: "Party and wedding guest makeup in Jakarta",
      description: "Explore makeup options for bridesmaids, wedding guests, prom and parties in South and Central Jakarta. See how to prepare for your appointment.",
    },
  },
  "/pricelists/moment": {
    image: "/pricelists/moment-cover.jpg",
    id: {
      title: "Makeup Prewedding, Siraman dan Pemotretan di Jakarta",
      description: "Lihat paket makeup untuk prewedding, siraman, pengajian, dan pemotretan di Jakarta Selatan dan Jakarta Pusat. Cek jadwal di studio atau di lokasi Anda.",
    },
    en: {
      title: "Pre-wedding and photoshoot makeup in Jakarta",
      description: "Plan your makeup for a pre-wedding shoot, siraman or family occasion in South and Central Jakarta. Check dates in the studio or at your location.",
    },
  },
};

export function pageMetadata(path, lang = "id") {
  if (!Object.hasOwn(publicPages, path)) return null;
  const page = publicPages[path];
  const { title, description } = page[lang];
  const url = siteOrigin + path;
  const image = siteOrigin + page.image;
  const artist = {
    "@type": "Person", "@id": siteOrigin + "/#artist", name: "Riendia Salma",
    alternateName: "byriendiaa", jobTitle: "Makeup Artist", url: siteOrigin + "/",
    sameAs: ["https://www.instagram.com/byriendiaa/", "https://www.tiktok.com/@byriendiaa"],
  };
  return {
    title: `${title} | byriendiaa`, description, url, image,
    locale: lang === "en" ? "en_GB" : "id_ID",
    schema: {
      "@context": "https://schema.org",
      "@type": "Service", name: title, description, url, image, provider: artist,
      areaServed: ["Jakarta Selatan", "Jakarta Pusat"],
    },
  };
}

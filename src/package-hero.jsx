import React, { useEffect, useMemo, useRef, useState } from "react";
import { Portrait } from "./portfolio.jsx";
import { t } from "./i18n.jsx";

export const packageLooks = [
  { category: "The Bride", photo: "the-bride-portrait", guide: "bride", alt: "Bridal makeup with a lace veil, jasmine flowers and a white beaded kebaya" },
  { category: "The Graduate", photo: "the-graduation-portrait", guide: "graduation", alt: "Luminous makeup with an ivory hijab and beaded outfit" },
  { category: "The Guest", photo: "the-guest-portrait", guide: "guest", alt: "Rose-toned makeup, a pearl hairpiece and black satin" },
  { category: "The Moments", photo: "softly-sculpted", guide: "moment", alt: "Smoky eyes, glossy nude lips and a gold beaded kebaya", width: 853 },
];

function desktopImage({ photo, width = 1920 }) {
  const src = `/looks/${photo}-${width}.webp`;
  const srcSet = width === 1920 ? `${src} 1920w, /looks/${photo}-2560.webp 2560w` : undefined;
  return { src, srcSet, width, height: Math.round(width * 1.5) };
}

export function usePackageHero(services, visible, cover) {
  const slides = useMemo(() => {
    const available = packageLooks.map((photograph) => ({
      ...photograph,
      service: services.filter((service) => service.category === photograph.category)
        .reduce((lowest, service) => !lowest || service.price < lowest.price ? service : lowest, null),
    })).filter((slide) => slide.service || slide.category === "The Bride");
    if (cover) {
      const service = services.find(s => s.id === cover.service);
      available.unshift({ photo:cover.id, cover:true, alt:cover.alt, category:service?.name ?? "byriendiaa", service });
    }
    return available.length ? available : [packageLooks[0]];
  }, [services, cover]);
  const [eligible, setEligible] = useState(false);
  const [paused, setPaused] = useState(false);
  const [active, setActive] = useState(0);
  const [prepared, setPrepared] = useState(new Set());
  const [documentVisible, setDocumentVisible] = useState(!document.hidden);
  const decoded = useRef(new Set());
  useEffect(() => {
    const media = matchMedia("(min-width: 1024px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)");
    const update = () => setEligible(media.matches && !navigator.connection?.saveData);
    const visibility = () => setDocumentVisible(!document.hidden);
    update();
    media.addEventListener("change", update);
    navigator.connection?.addEventListener("change", update);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      media.removeEventListener("change", update);
      navigator.connection?.removeEventListener("change", update);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, []);
  useEffect(() => { setActive(0); }, [slides, eligible]);
  useEffect(() => {
    if (!eligible || paused || !visible || !documentVisible || slides.length < 2) return;
    const next = (active + 1) % slides.length;
    const slide = slides[next];
    let cancelled = false;
    let timer;
    const delay = new Promise((resolve) => { timer = setTimeout(resolve, 5000); });
    async function prepare() {
      // Wait for the priority bride before fetching just the next photograph.
      await document.querySelector(".hero-image")?.decode().catch(() => {});
      if (cancelled) return;
      const { src: source, srcSet } = desktopImage(slide);
      if (next > 0 && !decoded.current.has(source)) {
        const image = new Image();
        image.decoding = "async";
        image.fetchPriority = "low";
        image.sizes = "100vw";
        if (srcSet) image.srcset = srcSet;
        image.src = source;
        await image.decode();
        decoded.current.add(source);
      }
      if (cancelled) return;
      setPrepared((current) => new Set(current).add(slide.photo));
      await delay;
      if (!cancelled) setActive(next);
    }
    // A failed next image leaves the current photograph and booking action intact.
    prepare().catch(() => {});
    return () => { cancelled = true; clearTimeout(timer); };
  }, [active, documentVisible, eligible, paused, slides, visible]);
  const current = eligible ? active : 0;
  return { slides, slide: slides[current] || slides[0], current, prepared, eligible, paused, setPaused };
}

export default function HeroPhotographs({ hero }) {
  const photo = useRef(null);
  const previous = useRef(hero.current);
  useEffect(() => {
    const old = previous.current;
    previous.current = hero.current;
    if (old === hero.current || !hero.eligible || document.documentElement.dataset.input === "keyboard") return;
    const slides = photo.current.querySelectorAll(".hero-slide");
    const outgoing = slides[old];
    const incoming = slides[hero.current];
    if (!outgoing || !incoming) return;
    let disposed = false;
    let animations = [];
    const stop = () => {
      disposed = true;
      animations.forEach((animation) => animation.cancel());
      outgoing.style.removeProperty("opacity");
      incoming.style.removeProperty("opacity");
    };
    import("motion/mini").then(({ animate }) => {
      if (disposed) return;
      const transition = { duration: 0.6, ease: [0.16, 1, 0.3, 1] };
      animations = [
        animate(outgoing, { opacity: [1, 0] }, { ...transition, onComplete: () => outgoing.style.removeProperty("opacity") }),
        animate(incoming, { opacity: [0, 1] }, { ...transition, onComplete: () => incoming.style.removeProperty("opacity") }),
      ];
    }).catch(() => {});
    document.addEventListener("keydown", stop, { once: true });
    return () => { stop(); document.removeEventListener("keydown", stop); };
  }, [hero.current, hero.eligible]);
  return <div className="bridal-hero-photo" ref={photo}>
    {hero.slides.map((slide, index) => {
      if (index > 0 && (!hero.eligible || !hero.prepared.has(slide.photo))) return null;
      return <div className="hero-slide" data-photo={slide.photo} data-cover={slide.cover} data-active={index === hero.current} aria-hidden={index !== hero.current} key={slide.photo}>
        {slide.cover ? <img className="hero-image" src={`/api/portfolio/${slide.photo}`} alt={slide.alt} width="1600" height="2000" fetchPriority="high" /> :
        index === 0 ? <Portrait name="the-bride-portrait" hero
          alt="Bridal makeup with a lace veil, jasmine flowers and a white beaded kebaya"
          size="(max-width: 680px) max(100vw, 67svh, 26rem), 100vw" /> :
          <img sizes="100vw" {...desktopImage(slide)} alt={t(slide.alt)} decoding="async" />}
      </div>;
    })}
  </div>;
}

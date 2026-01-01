import { useEffect, useRef } from "react";

const ease = [0.23, 1, 0.32, 1];
const allowed = () => !navigator.connection?.saveData && document.documentElement.dataset.input !== "keyboard";

export default function useCampaignMotion(catalog, category) {
  const root = useRef(null);
  const seen = useRef(new WeakSet());

  useEffect(() => {
    const hero = root.current.querySelector(".bridal-hero");
    const media = matchMedia("(prefers-reduced-motion: no-preference)");
    let disposed = false;
    const animations = [];
    const cancel = () => { for (const animation of animations) animation.cancel(); };
    const update = () => { if (!media.matches || !allowed()) cancel(); };
    if (!media.matches || !allowed()) return;
    import("motion/mini").then(({ animate }) => {
      if (disposed || !media.matches || !allowed() || hero.getBoundingClientRect().bottom <= 0) return;
      const intro = hero.querySelector(".gallery-intro");
      if (matchMedia("(min-width: 1024px)").matches) {
        animations.push(animate(intro, { opacity: [0.75, 1], transform: ["translateY(14px)", "none"] }, { duration: 0.7, ease }));
        animations.push(animate(hero.querySelector(".hero-image"), { transform: ["scale(1.035)", "none"] }, { duration: 1.2, ease }));
      } else {
        animations.push(animate(intro, { opacity: [0.88, 1] }, { duration: 0.18, ease }));
      }
    }).catch(() => {});
    media.addEventListener("change", update);
    navigator.connection?.addEventListener("change", update);
    document.addEventListener("keydown", cancel);
    return () => {
      disposed = true;
      cancel();
      media.removeEventListener("change", update);
      navigator.connection?.removeEventListener("change", update);
      document.removeEventListener("keydown", cancel);
    };
  }, []);

  useEffect(() => {
    const media = matchMedia("(min-width: 1024px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)");
    const photo = root.current.querySelector(".bridal-hero-photo");
    const hero = photo.closest(".bridal-hero");
    const running = new Set();
    let observer;
    let stopScroll;
    let generation = 0;
    const clear = () => {
      for (const animation of running) animation.cancel();
      running.clear();
      photo.style.transform = "";
    };
    const stop = () => {
      generation++;
      observer?.disconnect();
      stopScroll?.();
      clear();
    };
    const update = async () => {
      stop();
      if (!media.matches || navigator.connection?.saveData) return;
      const current = generation;
      const [{ scroll }, { animate }] = await Promise.all([import("motion"), import("motion/mini")]);
      if (current !== generation) return;
      observer = new IntersectionObserver((entries) => {
        entries.filter(({ isIntersecting }) => isIntersecting).forEach(({ target }, index) => {
          observer.unobserve(target);
          if (seen.current.has(target)) return;
          seen.current.add(target);
          if (!allowed()) return;
          const animation = animate(target, {
            opacity: [0.75, 1], transform: ["translateY(16px)", "none"],
          }, { duration: 0.56, delay: Math.min(index * 0.05, 0.15), ease });
          running.add(animation);
          animation.then(() => running.delete(animation), () => running.delete(animation));
        });
      }, { threshold: 0.08 });
      root.current.querySelectorAll(".gallery-look, .service-card, .pricelist-card, .silk-intro p").forEach((node) => observer.observe(node));
      stopScroll = scroll((progress) => {
        photo.style.transform = allowed() && progress > 0 && progress < 1 ? `translate3d(0, ${progress * 12}%, 0)` : "";
      }, { target: hero, offset: ["start start", "end start"] });
    };
    const refresh = () => { update().catch(stop); };
    refresh();
    media.addEventListener("change", refresh);
    navigator.connection?.addEventListener("change", refresh);
    document.addEventListener("keydown", clear);
    return () => {
      stop();
      media.removeEventListener("change", refresh);
      navigator.connection?.removeEventListener("change", refresh);
      document.removeEventListener("keydown", clear);
    };
  }, [catalog, category]);
  return root;
}

import { useEffect, useRef } from "react";

const ease = [0.23, 1, 0.32, 1];
const allowed = () => !navigator.connection?.saveData && document.documentElement.dataset.input !== "keyboard";

export default function useCampaignMotion(catalog, category) {
  const root = useRef(null);
  const seen = useRef(new WeakSet());

  useEffect(() => {
    const hero = root.current.querySelector(".bridal-hero");
    if (!hero.querySelector(".bridal-hero-photo")) return;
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
    const media = matchMedia("(prefers-reduced-motion: no-preference)");
    const desktop = matchMedia("(min-width: 1024px) and (hover: hover) and (pointer: fine)");
    const connection = navigator.connection;
    let generation = 0;
    let cleanup;
    let starting = false;
    function stop() {
      generation++;
      cleanup?.();
      cleanup = undefined;
      starting = false;
    }
    async function start() {
      if (starting || cleanup || !window.scrollY || !media.matches || !allowed()) return;
      starting = true;
      const current = generation;
      try {
        const { mountCampaignDepth } = await import("./campaign-depth.js");
        if (current === generation && media.matches && allowed()) {
          cleanup = mountCampaignDepth(root.current, seen.current, desktop.matches);
        }
      } catch {
        // The campaign is visible without animation.
      } finally {
        if (current === generation) starting = false;
      }
    }
    function refresh() {
      stop();
      start();
    }
    start();
    window.addEventListener("scroll", start, { passive: true });
    media.addEventListener("change", refresh);
    desktop.addEventListener("change", refresh);
    connection?.addEventListener("change", refresh);
    document.addEventListener("keydown", stop);
    return () => {
      stop();
      window.removeEventListener("scroll", start);
      media.removeEventListener("change", refresh);
      desktop.removeEventListener("change", refresh);
      connection?.removeEventListener("change", refresh);
      document.removeEventListener("keydown", stop);
    };
  }, [catalog, category]);
  return root;
}

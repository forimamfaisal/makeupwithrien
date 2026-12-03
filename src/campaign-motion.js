import { useEffect, useRef } from "react";

// Marketing motion only. Studio tasks and keyboard navigation stay immediate.
export default function useCampaignMotion(catalog, category) {
  const root = useRef(null);
  const seen = useRef(new WeakSet());
  useEffect(() => {
    const eligible = matchMedia("(min-width: 1024px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)");
    const photo = root.current.querySelector(".bridal-hero-photo");
    const hero = photo.closest(".bridal-hero");
    const running = new Set();
    let observer;
    let frame;
    const cancel = () => {
      for (const animation of running) animation.cancel();
      running.clear();
      photo.style.transform = "";
    };
    const move = () => {
      frame = null;
      if (!eligible.matches || document.documentElement.dataset.input === "keyboard") {
        photo.style.transform = "";
        return;
      }
      const rect = hero.getBoundingClientRect();
      // The photograph moves slower only after its top has left the viewport.
      const distance = Math.min(rect.height, Math.max(0, -rect.top)) * 0.12;
      photo.style.transform = `translate3d(0, ${distance}px, 0)`;
    };
    const schedule = () => { if (frame == null) frame = requestAnimationFrame(move); };
    const update = () => {
      observer?.disconnect();
      cancel();
      if (!eligible.matches) return;
      observer = new IntersectionObserver((entries) => {
        entries.filter((entry) => entry.isIntersecting).forEach(({ target }, index) => {
          observer.unobserve(target);
          if (seen.current.has(target)) return;
          seen.current.add(target);
          if (document.documentElement.dataset.input === "keyboard") return;
          const animation = target.animate([
            { opacity: 0.75, transform: "translateY(16px)" },
            { opacity: 1, transform: "none" },
          ], { duration: 560, delay: Math.min(index * 50, 150), easing: "cubic-bezier(0.23, 1, 0.32, 1)" });
          running.add(animation);
          animation.onfinish = () => running.delete(animation);
        });
      }, { threshold: 0.08 });
      root.current.querySelectorAll(".gallery-look, .service-card, .pricelist-card, .silk-intro p").forEach((node) => observer.observe(node));
      schedule();
    };
    update();
    eligible.addEventListener("change", update);
    window.addEventListener("scroll", schedule, { passive: true });
    document.addEventListener("keydown", cancel);
    return () => {
      observer?.disconnect();
      cancelAnimationFrame(frame);
      cancel();
      eligible.removeEventListener("change", update);
      window.removeEventListener("scroll", schedule);
      document.removeEventListener("keydown", cancel);
    };
  }, [catalog, category]);
  return root;
}

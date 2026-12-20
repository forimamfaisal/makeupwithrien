import { gsap } from "gsap";

const beats = [
  [".silk-intro p", 22, 0.86, 0.62],
  [".gallery-look:nth-child(-n+3)", 18, 0.92, 0.54],
  [".services-section .section-heading h2, .pricelist-section .section-heading h2", 14, 0.88, 0.5],
  [".service-card:nth-child(-n+3), .pricelist-card:nth-child(-n+3) > div", 10, 0.94, 0.44],
  [".portfolio-section .section-heading h2", 18, 0.88, 0.54],
  [".portfolio-section .section-heading p, .portfolio-toolbar > p", 7, 0.92, 0.42],
  [".experience-intro h2, .contact-band h2", 12, 0.9, 0.48],
  [".steps .step", 6, 0.94, 0.38],
  [".contact-band > .button", 0, 0.9, 0.38],
];
const phoneBeats = new Set([0, 1, 4, 6, 7, 8]);

export function mountCampaignDepth(root, seen, desktop) {
  const roseGold = root.classList.contains("rose-gold");
  const targets = new Map();
  const running = new Set();
  let disposed = false;
  let parallax;
  const observer = new IntersectionObserver((entries) => {
    const timeline = gsap.timeline({ paused: true });
    let index = 0;
    for (const { isIntersecting, target } of entries) {
      if (!isIntersecting) continue;
      observer.unobserve(target);
      seen.add(target);
      if (target.contains(document.activeElement)) continue;
      const [, distance, opacity, duration, scale] = targets.get(target);
      const offset = desktop ? distance : Math.min(distance, 6);
      const transform = scale ? { scale: desktop ? scale : 1.035 } : offset ? { y: offset } : {};
      timeline.fromTo(target, { ...transform, opacity }, {
        ...(scale ? { scale: 1 } : offset ? { y: 0 } : {}), opacity: 1, duration: desktop ? duration : 0.28,
        ease: "power3.out", clearProps: scale || offset ? "transform,opacity" : "opacity",
      }, desktop ? [0, 0.075, 0.125, 0.16][Math.min(index, 3)] : 0);
      index++;
    }
    if (!index) {
      timeline.kill();
      return;
    }
    running.add(timeline);
    timeline.eventCallback("onComplete", () => running.delete(timeline));
    timeline.play();
  }, { rootMargin: "0px 0px -8% 0px" });

  beats.forEach((beat, index) => {
    if (!desktop && !phoneBeats.has(index)) return;
    if (roseGold && index === 1) beat = [".gallery-photo img", 0, 0.82, 0.62, 1.09];
    root.querySelectorAll(beat[0]).forEach((target) => {
      if (seen.has(target)) return;
      targets.set(target, beat);
      observer.observe(target);
    });
  });

  const stopReveals = () => {
    for (const timeline of running) timeline.revert();
    running.clear();
  };
  root.addEventListener("focusin", stopReveals);
  if (desktop) {
    import("gsap/ScrollTrigger").then(({ ScrollTrigger }) => {
      if (disposed) return;
      gsap.registerPlugin(ScrollTrigger);
      const photo = root.querySelector(".bridal-hero-photo");
      parallax = gsap.context(() => {
        const ribbon = root.querySelector(".orbit-scene");
        const hero = gsap.timeline({
          defaults: { duration: 1, ease: "none" },
          scrollTrigger: {
            trigger: photo.parentElement, start: "top top", end: "bottom top",
            scrub: true, invalidateOnRefresh: true,
          },
        });
        hero.fromTo(photo, { yPercent: 0 }, { yPercent: 9, force3D: true }, 0);
        if (ribbon) hero.to(ribbon, {
          x: () => -photo.clientWidth * 0.12,
          y: () => photo.clientHeight * 0.16,
          opacity: 0,
          duration: 0.8,
        }, 0);
      }, root);
    }).catch(() => {});
  }
  return () => {
    disposed = true;
    observer.disconnect();
    root.removeEventListener("focusin", stopReveals);
    stopReveals();
    parallax?.revert();
  };
}

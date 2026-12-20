import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import EditorialHeading from "./editorial-heading.jsx";
import { ArrowLeft, ArrowRight, Fullscreen, X } from "./icons.jsx";
import { t } from "./i18n.jsx";
import usePortraitDrag from "./portrait-drag.js";

const portraits = [
  { key: "the-bride", title: "The Bride", alt: "Bridal makeup with a lace veil, jasmine flowers and a white beaded kebaya" },
  { key: "soft-definition", title: "Soft definition", alt: "Defined eyes and rose lips, with a black satin outfit" },
  { key: "luminous-finish", title: "A luminous finish", alt: "Luminous makeup with an ivory hijab and beaded outfit" },
  { key: "softly-sculpted", title: "Softly sculpted", alt: "Softly sculpted makeup, glossy nude lips and a gold outfit" },
  { key: "quiet-confidence", title: "Quiet confidence", alt: "Rose-toned makeup, a pearl hairpiece and black satin" },
  { key: "pearl-detail", title: "Light in the details", alt: "Shimmering eye makeup and rose lips with an ivory hijab" },
  { key: "warm-radiance", title: "Warm radiance", alt: "Warm radiant makeup with a gold beaded outfit" },
  { key: "final-touch", title: "The final touch", alt: "A brush applying the finishing touches to luminous makeup" },
];

export function Portrait({ name, alt, hero = false, eager = false, size, draggable }) {
  const bridal = hero || name === "the-bride";
  const image = <img
    className={hero ? "hero-image" : "portrait-image"}
    sizes={size ?? (hero ? "(max-width: 680px) calc(100vw - 44px), (max-width: 1120px) calc(50vw - 60px), 540px" : "(max-width: 680px) 78vw, (max-width: 960px) 43vw, 350px")}
    src={`/looks/${name}-${hero ? 1920 : bridal ? 1365 : 853}.webp`}
    srcSet={`/looks/${name}-480.webp 480w, /looks/${name}-853.webp 853w${bridal ? `, /looks/${name}-1365.webp 1365w` : ""}${hero ? `, /looks/${name}-1920.webp 1920w, /looks/${name}-2560.webp 2560w` : ""}`}
    alt={t(alt)}
    draggable={draggable}
    width={hero ? 1920 : bridal ? 2774 : 853}
    height={hero ? 2880 : bridal ? 4160 : 1280}
    loading={hero || eager ? "eager" : "lazy"}
    fetchPriority={hero ? "high" : "auto"}
    decoding="async"
  />;
  return hero ? (
    <picture>
      <source type="image/avif" media="(max-width: 680px)"
        sizes={size ?? "calc(100vw - 44px)"}
        srcSet={`/looks/${name}-1365.avif 1365w`} />
      {image}
    </picture>
  ) : image;
}

function usePortraitSwipe(index, count, setIndex) {
  const track = useRef(null);
  const drag = useRef(null);
  const release = useRef(null);
  const offset = useRef(0);
  const [preview, setPreview] = useState(false);

  function translate(x) {
    offset.current = x;
    if (track.current) track.current.style.transform = x ? `translateX(${x}px)` : "";
  }

  function reset() {
    release.current?.stop();
    release.current = null;
    drag.current = null;
    translate(0);
    setPreview(false);
  }

  useEffect(() => {
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    motion.addEventListener("change", reset);
    window.addEventListener("resize", reset);
    window.addEventListener("blur", reset);
    return () => {
      motion.removeEventListener("change", reset);
      window.removeEventListener("resize", reset);
      window.removeEventListener("blur", reset);
      release.current?.stop();
    };
  }, []);

  function move(delta) {
    reset();
    setIndex(i => Math.min(count - 1, Math.max(0, i + delta)));
  }

  function start(event) {
    if (event.touches.length !== 1 || window.visualViewport?.scale > 1) return reset();
    release.current?.stop();
    const { clientX, clientY } = event.touches[0];
    const gesture = {
      x: clientX, y: clientY, origin: offset.current, width: track.current.clientWidth,
      reduced: matchMedia("(prefers-reduced-motion: reduce)").matches || navigator.connection?.saveData,
      lastX: clientX, time: event.timeStamp, velocity: 0,
    };
    drag.current = gesture;
    if (!gesture.reduced) {
      import("motion").then(({ animate }) => { gesture.animate = animate; }).catch(() => {});
    }
  }

  function follow(event) {
    const gesture = drag.current;
    if (!gesture) return;
    if (event.touches.length !== 1 || window.visualViewport?.scale > 1) return reset();
    const { clientX, clientY } = event.touches[0];
    const dx = clientX - gesture.x;
    if (!gesture.horizontal) {
      const dy = clientY - gesture.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 10) return;
      if (Math.abs(dy) >= Math.abs(dx)) return reset();
      gesture.horizontal = true;
      if (!gesture.reduced) setPreview(true);
    }
    const elapsed = event.timeStamp - gesture.time;
    if (elapsed > 0) gesture.velocity = (clientX - gesture.lastX) * 1000 / elapsed;
    gesture.time = event.timeStamp;
    gesture.lastX = clientX;
    if (gesture.reduced) return;
    const x = gesture.origin + dx;
    const edge = x > 0 ? index === 0 : index === count - 1;
    translate(edge ? x / 4 : Math.max(-gesture.width, Math.min(gesture.width, x)));
  }

  function finish(event) {
    const gesture = drag.current;
    if (!gesture?.horizontal || window.visualViewport?.scale > 1) return reset();
    drag.current = null;
    const dx = event.changedTouches[0].clientX - gesture.x;
    const dy = event.changedTouches[0].clientY - gesture.y;
    const delta = Math.abs(dx) > Math.max(45, Math.abs(dy)) ? -Math.sign(dx) : 0;
    const step = index + delta < 0 || index + delta >= count ? 0 : delta;
    if (!gesture.animate || gesture.reduced) return move(step);
    const velocity = event.timeStamp - gesture.time < 100 ? gesture.velocity : 0;
    if (step) {
      // Rebase before the next paint so another swipe starts on the selected photo.
      flushSync(() => setIndex(index + step));
      translate(offset.current + step * gesture.width);
    }
    release.current = gesture.animate(offset.current, 0, {
      type: "spring", stiffness: 320, damping: 42, restDelta: .5,
      velocity: Math.max(-2400, Math.min(2400, velocity)),
      onUpdate: translate,
      onComplete: reset,
    });
  }

  return { move, preview, handlers: {
    ref: track, onTouchStart: start, onTouchMove: follow, onTouchEnd: finish, onTouchCancel: reset,
  } };
}

function PortraitViewer({ photos, start, onClose }) {
  const dialog = useRef(null);
  const [index, setIndex] = useState(start);
  const photo = photos[index];
  const { move, preview, handlers } = usePortraitSwipe(index, photos.length, setIndex);
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);
  return createPortal(<dialog ref={dialog} className="photo-viewer" aria-label={t("Full screen")}
    onClose={() => onClose(index)}
    onKeyDown={(event) => {
      // Portal events would otherwise scroll the underlying keyboard-controlled rail.
      event.stopPropagation();
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
        event.preventDefault();
        move(event.key === "ArrowRight" ? 1 : -1);
      }
    }}>
    <header>
      <output>{index + 1} / {photos.length}</output>
      <button type="button" aria-label={t("Close dialog")} onClick={() => dialog.current.close()}><X size={22} /></button>
    </header>
    <figure {...handlers}>
      {(preview ? [-1, 0, 1] : [0]).map(delta => {
        const item = photos[index + delta];
        return item && <span key={item.key} data-slide={delta} aria-hidden={delta !== 0}>
          <Portrait name={item.key} alt={item.alt} eager size="100vw" draggable={false} />
        </span>;
      })}
    </figure>
    <footer>
      <button type="button" aria-disabled={!index} aria-label={t("Previous portrait")} onClick={() => move(-1)}><ArrowLeft size={22} /></button>
      <strong>{t(photo.title)}</strong>
      <button type="button" aria-disabled={index === photos.length - 1} aria-label={t("Next portrait")} onClick={() => move(1)}><ArrowRight size={22} /></button>
    </footer>
  </dialog>, document.body);
}

export function PortraitButton({ photos, index, rail, children }) {
  const [open, setOpen] = useState(false);
  function restorePortrait(current) {
    setOpen(false);
    const list = rail.current;
    const card = list.children[current];
    const trigger = card.querySelector(".portrait-open");
    if (current !== index) {
      if (list.scrollWidth > list.clientWidth) {
        list.scrollTo({ left: card.offsetLeft - list.firstElementChild.offsetLeft, behavior: "instant" });
      } else if (card.offsetTop !== list.children[index].offsetTop) {
        trigger.scrollIntoView({ block: "center", behavior: "instant" });
      }
    }
    trigger.focus({ preventScroll: true });
  }
  return <>
    <button type="button" className="portrait-open" aria-haspopup="dialog"
      aria-label={t("Full screen") + ": " + t(photos[index].title)} onClick={() => setOpen(true)}>
      {children}
      <Fullscreen size={18} />
    </button>
    {open && <PortraitViewer photos={photos} start={index} onClose={restorePortrait} />}
  </>;
}

export default function Portfolio() {
  const rail = useRef(null);
  usePortraitDrag(rail);
  const [edges, setEdges] = useState({ start: true, end: false });
  const [ready, setReady] = useState(false);
  const [Arc, setArc] = useState(null);
  const arcFailed = useRef(false);
  const disableArc = useCallback(() => {
    arcFailed.current = true;
    setArc(null);
  }, []);

  useEffect(() => {
    const media = matchMedia("(prefers-reduced-motion: no-preference)");
    const connection = navigator.connection;
    const phone = matchMedia("(width < 768px)");
    let observer;
    let generation = 0;
    function update() {
      const current = ++generation;
      observer?.disconnect();
      const lowPowerPhone = phone.matches && (navigator.deviceMemory <= 2 || navigator.hardwareConcurrency <= 4);
      if (!media.matches || !window.WebGL2RenderingContext || connection?.saveData || lowPowerPhone || arcFailed.current) {
        setArc(null);
        return;
      }
      observer = new IntersectionObserver(([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        import("./components/ui/arc-gallery.tsx").then(({ default: Gallery }) => {
          if (current === generation) setArc(() => Gallery);
        }).catch(() => { if (current === generation) disableArc(); });
      }, { rootMargin: "160px 0px" });
      observer.observe(rail.current);
    }
    update();
    phone.addEventListener("change", update);
    media.addEventListener("change", update);
    connection?.addEventListener("change", update);
    return () => {
      generation++;
      observer?.disconnect();
      phone.removeEventListener("change", update);
      media.removeEventListener("change", update);
      connection?.removeEventListener("change", update);
    };
  }, [disableArc]);

  useEffect(() => {
    const list = rail.current;
    // Native scrolling owns momentum and interruption; observe only the ends.
    const observer = new IntersectionObserver((entries) => {
      setEdges((previous) => {
        const next = { ...previous };
        for (const entry of entries) {
          if (entry.target === list.firstElementChild) next.start = entry.intersectionRatio >= 0.98;
          if (entry.target === list.lastElementChild) next.end = entry.intersectionRatio >= 0.98;
        }
        return next;
      });
    }, { root: list, threshold: 0.98 });
    observer.observe(list.firstElementChild);
    observer.observe(list.lastElementChild);
    // Prepare the whole horizontal strip before it reaches the viewport.
    const preload = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setReady(true);
        preload.disconnect();
      }
    }, { rootMargin: "900px 0px" });
    preload.observe(list);
    return () => {
      observer.disconnect();
      preload.disconnect();
    };
  }, []);

  function browse(direction, immediate) {
    const list = rail.current;
    if (!list || list.children.length < 2) return;
    const step = list.children[1].offsetLeft - list.children[0].offsetLeft;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    list.scrollBy({ left: direction * step, behavior: reduced || navigator.connection?.saveData || immediate ? "instant" : "smooth" });
  }

  function browseWithKeys(event) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      rail.current?.scrollTo({ left: event.key === "Home" ? 0 : rail.current.scrollWidth, behavior: "instant" });
      return;
    }
    const direction = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!direction) return;
    event.preventDefault();
    browse(direction, true);
  }

  return <section className="portfolio-section" id="the-looks" aria-labelledby="portfolio-title">
    <div className="container">
      <div className="section-heading">
        <div>
          <h2 id="portfolio-title" tabIndex={-1}><EditorialHeading text="Rien’s makeup portfolio" /></h2>
        </div>
      </div>
      <div className="portfolio-toolbar">
        <p id="portfolio-hint">{t("Select a photo to see the makeup up close.")}</p>
        <div className="portfolio-controls">
          <button type="button" className="icon-button" aria-label={t("Previous portrait")} aria-controls="portrait-rail" disabled={edges.start} onClick={(event) => browse(-1, event.detail === 0)}><ArrowLeft size={20} aria-hidden="true" /></button>
          <button type="button" className="icon-button" aria-label={t("Next portrait")} aria-controls="portrait-rail" disabled={edges.end} onClick={(event) => browse(1, event.detail === 0)}><ArrowRight size={20} aria-hidden="true" /></button>
        </div>
      </div>
      <div className="portfolio-gallery">
        <ul className="portrait-rail" id="portrait-rail" ref={rail} tabIndex={0} aria-label={t("Rien’s makeup portfolio")} aria-describedby="portfolio-hint" onKeyDown={browseWithKeys}>
          {portraits.map((portrait, index) => <li key={portrait.key}>
            <figure>
              <PortraitButton photos={portraits} index={index} rail={rail}>
                <Portrait name={portrait.key} alt={portrait.alt} eager={ready} draggable={false} />
              </PortraitButton>
              <figcaption><span aria-hidden="true">{String(index + 1).padStart(2, "0")}</span><p>{t(portrait.title)}</p></figcaption>
            </figure>
          </li>)}
        </ul>
        {Arc && <Arc rail={rail} onFailure={disableArc} />}
      </div>
      <p className="portfolio-footnote"><span>byriendiaa</span><span>{t("Swipe or use the arrows to explore")}</span></p>
    </div>
  </section>;
}

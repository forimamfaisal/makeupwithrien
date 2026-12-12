import React, { useLayoutEffect, useRef, useState } from "react";
import { ArrowRight } from "./icons.jsx";
import { clientLanguage } from "./i18n.jsx";
import { Portrait } from "./portfolio.jsx";
import styles from "./compact-hero.css?inline";

function Engraving({ powder = false }) {
  const motif = powder ? "powder" : "enamel";
  return (
    <svg viewBox="-200 -200 400 400" fill="none" stroke="currentColor" aria-hidden="true">
      <defs>
        <path id={`${motif}-filigree`} d="M0 -191 C50 -158 16 -128 0 -153 C-16 -128 -50 -158 0 -191Z" />
        <path id={`${motif}-jasmine`} d="M0 0 Q-31 -34 0 -63 Q31 -34 0 0 M0 -8 V-47" />
      </defs>
      {Array.from({ length: 64 }, (_, i) =>
        <use key={i} href={`#${motif}-filigree`} transform={`rotate(${i * 360 / 64})`} strokeWidth=".65" />)}
      <circle r="193" strokeWidth="2" />
      <circle r="147" />
      <circle r="141" strokeDasharray="1 4" strokeLinecap="round" />
      <g transform={powder ? "scale(1.95)" : "translate(0 -57) scale(.54)"} strokeWidth="2">
        {Array.from({ length: 6 }, (_, i) =>
          <use key={i} href={`#${motif}-jasmine`} transform={`rotate(${i * 60})`} />)}
      </g>
      {!powder && <path d="M-42 69 Q-12 69 0 60 Q12 69 42 69 Q12 69 0 78 Q-12 69 -42 69Z" />}
    </svg>
  );
}

function Compact() {
  return (
    <span className="compact-case">
      <span className="compact-base">
        <span className="compact-pan">
          <span className="compact-powder"><Engraving powder /></span>
        </span>
        <span className="compact-latch" />
      </span>
      <span className="compact-hinge" />
      <span className="compact-lid">
        <span className="compact-cover" aria-hidden="true">
          <span className="compact-enamel"><Engraving />byriendiaa</span>
        </span>
        <span className="compact-mirror">
          <Portrait name="the-bride-portrait" hero draggable={false}
            alt="Bridal makeup with a lace veil, jasmine flowers and a white beaded kebaya"
            size="(max-width: 680px) max(100vw, 67svh, 26rem), 100vw" />
        </span>
      </span>
    </span>
  );
}

export default function CompactHero({ children, ...props }) {
  const track = useRef(null);
  const stage = useRef(null);
  const [open, setOpen] = useState(false);
  const indonesian = clientLanguage === "id";
  const hint = open
    ? (indonesian ? "Tutup kembali" : "Close compact")
    : (indonesian ? "Gulir untuk membuka" : "Scroll to open");

  useLayoutEffect(() => {
    const root = track.current;
    const viewport = stage.current;
    let previous;
    function scrub() {
      const travel = root.offsetHeight - viewport.offsetHeight;
      // Reserve the last stretch of the sticky track for the finished portrait.
      const progress = travel ? Math.max(0, Math.min(1, -root.getBoundingClientRect().top / (travel * 0.78))) : 1;
      if (progress === previous) return;
      if ((previous === 1) !== (progress === 1)) setOpen(progress === 1);
      previous = progress;
      viewport.style.setProperty("--open", progress);
    }
    const resize = new ResizeObserver(scrub);
    resize.observe(root);
    resize.observe(viewport);
    window.addEventListener("scroll", scrub, { passive: true });
    scrub();
    return () => {
      resize.disconnect();
      window.removeEventListener("scroll", scrub);
    };
  }, []);

  function toggle() {
    const travel = track.current.offsetHeight - stage.current.offsetHeight;
    const top = track.current.getBoundingClientRect().top + (open ? 0 : travel * 0.8);
    window.scrollBy({ top, behavior: "smooth" });
  }

  return (
    <section {...props} ref={track} data-compact="">
      <style>{styles}</style>
      <div className="compact-stage" ref={stage}>
        <div className="compact-layout container">
          {children}
          <div className="compact-display">
            <div className="compact-scene" id="bridal-compact" aria-hidden={!open}><Compact /></div>
            <button type="button" className="compact-toggle" onClick={toggle}
              aria-expanded={open} aria-controls="bridal-compact">
              <span className="compact-hint"><ArrowRight size={20} />{hint}</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

import React, { useEffect, useId, useRef, useState, type ComponentPropsWithoutRef } from "react";
import "./orbit-cards-hero.css";

export interface OrbitHeroProps extends ComponentPropsWithoutRef<"section"> {
  brand?: string;
  titleLine1?: string;
  titleLine2?: string;
  subtitle?: string;
  primaryCta?: string;
  secondaryCta?: string;
  primaryHref?: string;
  secondaryHref?: string;
  portraitSrc?: string;
  portraitAlt?: string;
  ringSeconds?: number;
  labels?: readonly string[];
  detailPhotos?: readonly string[];
  playing?: boolean;
  staticRing?: boolean;
}

const defaultLabels = ["The Bride", "The Graduate", "The Guest", "The Moments"];
const defaultDetails = ["/looks/orbit-pearl-detail.webp", "/looks/orbit-final-touch.webp"];
const swatches = ["#8e5a74", "#e79ba7", "#704059", "#fbc9ac"];
const radius = 339;
const radians = Math.PI / 180;
const em = (units: number) => `${units / 16}em`;

function CardRing({ labels, details, id, staticRing }: { labels: readonly string[]; details: readonly string[]; id: string; staticRing: boolean }) {
  if (!labels.length) return null;
  const pitch = 360 / Math.max(4, labels.length);
  const arc = Math.min(42, pitch * 0.65);
  const width = radius * arc * radians;
  const height = 70;
  const slices = Math.ceil(arc / 6);
  const step = arc / slices;
  const chord = 2 * radius * Math.sin(step * radians / 2);
  const panels = labels.flatMap((label, i) => {
    const front = { label, photo: "", angle: -23 + pitch * i, y: -18 };
    return details.length ? [front, { label: "", photo: details[i % details.length], angle: front.angle + pitch / 2, y: 49 }] : [front];
  });
  return (
    <figure className="orbit-scene" aria-hidden="true">
      <svg width="0" height="0" className="orbit-defs" aria-hidden="true">
        <defs>
          <linearGradient id={`${id}-glass`} x2="0.85" y2="1">
            <stop stopColor="white" stopOpacity=".96" />
            <stop offset=".52" stopColor="#fff4e8" stopOpacity=".88" />
            <stop offset="1" stopColor="#fbc9ac" stopOpacity=".78" />
          </linearGradient>
          <clipPath id={`${id}-crop`}><rect x="1" y="1" width={width - 2} height={height - 2} rx="13" /></clipPath>
          {panels.map(({ label, photo }, i) => (
            <g id={`${id}-card-${i}`} key={`${i}-${label}`}>
              <rect x="1" y="1" width={width - 2} height={height - 2} rx="13"
                fill={`url(#${id}-glass)`} stroke="white" strokeOpacity=".9" />
              {photo ? <image x="2" y="2" width={width - 4} height={height - 4} href={photo}
                preserveAspectRatio="xMidYMid slice" clipPath={`url(#${id}-crop)`} /> : <>
                <circle cx="25" cy="22" r="5.5" fill={swatches[labels.indexOf(label) % swatches.length]} />
                <text x="39" y="26" className="orbit-number">{String(labels.indexOf(label) + 1).padStart(2, "0")}</text>
                <text x="19" y="55" className="orbit-letter">{label}</text>
              </>}
            </g>
          ))}
        </defs>
      </svg>
      <i className="orbit-tilt">
        <i className="orbit-track" />
        <i className="orbit-spin">
          {panels.flatMap((panel, i) => Array.from({ length: slices }, (_, n) => {
            // Each narrow SVG shows one window onto the same card, tangent to the cylinder.
            const angle = panel.angle - arc / 2 + step * (n + 0.5);
            // WebKit can paint mirrored SVG backs even with backface-visibility: hidden.
            if (staticRing && Math.cos(angle * radians) <= 0) return null;
            const sliceWidth = width / slices;
            return <svg key={`${i}-${n}`} className="orbit-slice"
              viewBox={`${n * sliceWidth - 0.35} 0 ${sliceWidth + 0.7} ${height}`} preserveAspectRatio="none"
              style={{ width: em(chord + 0.7), height: em(height), left: em(-(chord + 0.7) / 2),
                top: em(panel.y - height / 2), transform: `rotateY(${angle}deg) translateZ(${em(radius * Math.cos(step * radians / 2))})` }}>
              <use href={`#${id}-card-${i}`} />
            </svg>;
          }))}
        </i>
      </i>
    </figure>
  );
}

export function OrbitHero({ children, brand = "byriendiaa", titleLine1 = "Makeup", titleLine2 = "oleh Rien.",
  subtitle, primaryCta = "Cek jadwal", secondaryCta = "Hasil riasan", primaryHref = "#services",
  secondaryHref = "#the-looks", portraitSrc = "/looks/the-bride-portrait-853.webp",
  portraitAlt = "Riasan pengantin oleh Rien", labels = defaultLabels, detailPhotos = defaultDetails, playing,
  ringSeconds = 46, staticRing = false, className = "", style, ...section }: OrbitHeroProps) {
  const id = useId();
  const root = useRef<HTMLElement>(null);
  const [visible, setVisible] = useState(false);
  const [paused, setPaused] = useState(false);
  const enabled = !staticRing && (playing ?? !paused);
  useEffect(() => {
    const el = root.current;
    if (!enabled || !el) return;
    let inView = false;
    const sync = () => setVisible(inView && !document.hidden);
    const observer = new IntersectionObserver(([entry]) => { inView = entry.isIntersecting; sync(); });
    observer.observe(el);
    document.addEventListener("visibilitychange", sync);
    return () => { observer.disconnect(); document.removeEventListener("visibilitychange", sync); };
  }, [enabled]);
  return (
    <section {...section} ref={root} className={`orbit-hero ${className}`} data-running={enabled && visible}
      style={{ ...style, "--orbit-duration": `${Number.isFinite(ringSeconds) && ringSeconds > 0 ? ringSeconds : 46}s` } as React.CSSProperties}>
      {children ?? <>
        <img className="orbit-demo-photo" src={portraitSrc} alt={portraitAlt} />
        <article className="orbit-demo-copy">
          <p>{brand}</p>
          <h1>{titleLine1} <em>{titleLine2}</em></h1>
          {subtitle && <p>{subtitle}</p>}
          <nav><a href={primaryHref}>{primaryCta}</a><a href={secondaryHref}>{secondaryCta}</a></nav>
        </article>
      </>}
      {!staticRing && playing === undefined && <button type="button" className="orbit-demo-pause" onClick={() => setPaused(!paused)}>
        {paused ? "Putar animasi" : "Jeda animasi"}
      </button>}
      <CardRing labels={labels} details={detailPhotos} id={id} staticRing={staticRing} />
    </section>
  );
}

export default OrbitHero;

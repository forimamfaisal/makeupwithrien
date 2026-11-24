import React, { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { t } from "./i18n.jsx";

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

export function Portrait({ name, alt, hero = false }) {
  const bridal = name === "the-bride";
  const image = <img
    className={hero ? "hero-image" : "portrait-image"}
    src={`/looks/${name}-${bridal ? 1365 : 853}.webp`}
    srcSet={`/looks/${name}-480.webp 480w, /looks/${name}-853.webp 853w${bridal ? `, /looks/${name}-1365.webp 1365w` : ""}`}
    sizes={hero ? "(max-width: 680px) min(550px, 100vw - 44px), (max-width: 1200px) calc((100vw - 100px) / 2), 550px" : "(max-width: 680px) 78vw, (max-width: 960px) 43vw, 350px"}
    alt={t(alt)}
    width={bridal ? 2774 : 853}
    height={bridal ? 4160 : 1280}
    loading={hero ? "eager" : "lazy"}
    fetchPriority={hero ? "high" : "auto"}
    decoding="async"
  />;
  return hero ? (
    <picture>
      <source type="image/avif" media="(max-width: 680px)"
        srcSet="/looks/the-bride-480.avif 480w, /looks/the-bride-853.avif 853w, /looks/the-bride-1365.avif 1365w"
        sizes="min(550px, 100vw - 44px)" />
      {image}
    </picture>
  ) : image;
}

export default function Portfolio() {
  const rail = useRef(null);
  const [edges, setEdges] = useState({ start: true, end: false });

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
    return () => observer.disconnect();
  }, []);

  function browse(direction, immediate) {
    const list = rail.current;
    const step = list.children[1].offsetLeft - list.children[0].offsetLeft;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    list.scrollBy({ left: direction * step, behavior: reduced || immediate ? "instant" : "smooth" });
  }

  function browseWithKeys(event) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const direction = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!direction) return;
    event.preventDefault();
    browse(direction, true);
  }

  return <section className="portfolio-section" id="the-looks" aria-labelledby="portfolio-title">
    <div className="container">
      <div className="section-heading">
        <div>
          <span className="eyebrow">{t("SELECTED WORK / BY RIEN")}</span>
          <h2 id="portfolio-title" tabIndex={-1}>{t("Different looks.")} <span className="head-turn">{t("Always you.")}</span></h2>
        </div>
        <p>{t("A closer look at Rien’s artistry, from soft definition to the final touch.")}</p>
      </div>
      <div className="portfolio-toolbar">
        <p id="portfolio-hint">{t("Eight portraits. Every detail, considered.")}</p>
        <div className="portfolio-controls">
          <button type="button" className="icon-button" aria-label={t("Previous portrait")} aria-controls="portrait-rail" disabled={edges.start} onClick={(event) => browse(-1, event.detail === 0)}><ArrowLeft size={20} aria-hidden="true" /></button>
          <button type="button" className="icon-button" aria-label={t("Next portrait")} aria-controls="portrait-rail" disabled={edges.end} onClick={(event) => browse(1, event.detail === 0)}><ArrowRight size={20} aria-hidden="true" /></button>
        </div>
      </div>
      <ul className="portrait-rail" id="portrait-rail" ref={rail} tabIndex={0} aria-label={t("Rien’s makeup portfolio")} aria-describedby="portfolio-hint" onKeyDown={browseWithKeys}>
        {portraits.map((portrait, index) => <li key={portrait.key}>
          <figure>
            <Portrait name={portrait.key} alt={portrait.alt} />
            <figcaption><span aria-hidden="true">{String(index + 1).padStart(2, "0")}</span><p>{t(portrait.title)}</p></figcaption>
          </figure>
        </li>)}
      </ul>
      <p className="portfolio-footnote"><span>Makeup with Rien</span><span>{t("Swipe or use the arrows to explore")}</span></p>
    </div>
  </section>;
}

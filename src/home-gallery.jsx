import React, { useEffect, useRef, useState } from "react";
import { ArrowRight } from "./icons.jsx";
import { Portrait, PortraitButton } from "./portfolio.jsx";
import { packageLooks as looks } from "./package-hero.jsx";
import { t } from "./i18n.jsx";
import { money } from "./ui-shared.jsx";

const photos = looks.map(({ photo, category, alt }) => ({ key: photo, title: category, alt }));

export default function HomeGallery({ groups, currency, onChoose, languageQuery }) {
  const [current, setCurrent] = useState(0);
  const rail = useRef(null);
  function updatePosition() {
    const list = rail.current;
    const max = list.scrollWidth - list.clientWidth;
    const distance = (card) => Math.abs(Math.min(max, card.offsetLeft - list.firstElementChild.offsetLeft) - list.scrollLeft);
    setCurrent([...list.children].reduce((best, card, i) => distance(card) < distance(list.children[best]) ? i : best, 0));
  }
  useEffect(() => {
    const observer = new ResizeObserver(updatePosition);
    observer.observe(rail.current);
    return () => observer.disconnect();
  }, []);
  function showLook(index) {
    const list = rail.current;
    list.scrollTo({ left: list.children[index].offsetLeft - list.firstElementChild.offsetLeft, behavior: "instant" });
  }
  function lookCard(look, index) {
    const variants = groups.get(look.category) || [];
    const lowest = variants.reduce((current, item) => !current || item.price < current.price ? item : current, null);
    return <article className="gallery-look" key={look.category}>
      <div className="gallery-photo">
        <PortraitButton photos={photos} index={index} rail={rail}>
          <Portrait name={look.photo} alt={look.alt}
            size="(max-width: 680px) 78vw, (max-width: 1024px) 45vw, 25vw" />
        </PortraitButton>
      </div>
      <div className="gallery-caption">
        <h2>{look.category}</h2>
        {lowest && <p className="gallery-price"><span>{t("From")} </span>{money(lowest.price, currency)}</p>}
        {lowest ? <button type="button" className="gallery-book" onClick={(event) => onChoose(lowest, event)}
          aria-label={`${t("Check dates")}: ${look.category}`}>
          {t("Check dates")} <ArrowRight size={18} aria-hidden="true" />
        </button> : <a className="gallery-book" href={`/pricelists/${look.guide}${languageQuery}`}
          aria-label={`${t("Read pricelist")}: ${look.category}`}>
          {t("Read pricelist")} <ArrowRight size={18} aria-hidden="true" />
        </a>}
      </div>
    </article>;
  }
  return <>
    <div className="package-gallery" ref={rail} onScroll={updatePosition}>
      {looks.map(lookCard)}
    </div>
    <nav className="look-position" aria-label={t("The looks")}>
      <output>{current + 1} / {looks.length}</output>
      {looks.map((look, index) => <button key={look.photo} type="button" aria-label={`${t("Show photo")}: ${look.category}`}
        aria-current={index === current ? "true" : undefined}
        onClick={() => showLook(index)} />)}
    </nav>
  </>;
}

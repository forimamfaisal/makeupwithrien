import React from "react";
import { ArrowRight } from "lucide-react";
import { Portrait } from "./portfolio.jsx";
import { t } from "./i18n.jsx";
import { money } from "./ui-shared.jsx";

// Optimized copies of The Bride.jpg, The Graduation.jpg, The Guest.jpg
// and The Moment.JPG respectively; retain their filename-to-package mapping.
const looks = [
  { category: "The Bride", name: "the-bride-portrait", guide: "bride", alt: "Bridal makeup with a lace veil, jasmine flowers and a white beaded kebaya" },
  { category: "The Graduate", name: "the-graduation-portrait", guide: "graduation", alt: "Luminous makeup with an ivory hijab and beaded outfit" },
  { category: "The Guest", name: "the-guest-portrait", guide: "guest", alt: "Rose-toned makeup, a pearl hairpiece and black satin" },
  { category: "The Moments", name: "the-moment-portrait", guide: "moment", alt: "A brush applying the finishing touches to luminous makeup" },
];

export default function HomeGallery({ groups, currency, onChoose, languageQuery }) {
  function lookCard(look, index) {
    const variants = groups.get(look.category) || [];
    const lowest = variants.reduce((current, item) => !current || item.price < current.price ? item : current, null);
    const bridal = index === 0;
    return <article className={`gallery-look${bridal ? " gallery-look-bride" : ""}`} key={look.category}>
      <div className="gallery-photo">
        <Portrait name={look.name} alt={look.alt} hero={bridal} eager
          size={bridal
            ? "(max-width: 680px) calc(100vw - 44px), (max-width: 1100px) calc((100vw - 68px) / 2.6), 480px"
            : "(max-width: 680px) calc(100vw - 44px), (max-width: 1100px) calc((100vw - 68px) / 4.875), (max-width: 1360px) calc((100vw - 596px) / 3), 255px"} />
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
  return <div className="package-gallery">
    {lookCard(looks[0], 0)}
    <div className="package-gallery-secondary">{looks.slice(1).map((look, index) => lookCard(look, index + 1))}</div>
  </div>;
}

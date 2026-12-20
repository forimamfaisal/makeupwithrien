import React, { useState } from "react";
import { clientLanguage, t } from "./i18n.jsx";
import "./lookbook.css";

function Look({ item, service, preview, choose }) {
  const [before, setBefore] = useState(false);
  const id = before && item.before ? item.before : item.id;
  const label = clientLanguage === "id" ? (before ? "Sesudah" : "Sebelum") : (before ? "After" : "Before");
  return <figure>
    <img alt={before ? `${clientLanguage === "id" ? "Sebelum makeup" : "Before makeup"}: ${item.alt}` : item.alt}
      src={`/api/${preview ? "studio/photos" : "portfolio"}/${id}`} width="800" height="1000" loading="lazy" />
    <figcaption>
      {service && <strong>{t(service.name)}</strong>}
      {item.before && <button type="button" className="text-button" onClick={() => setBefore(!before)}>{label}</button>}
      {service && !preview && <button type="button" className="text-button" onClick={e => choose(service,e)}>{t("Check dates")}</button>}
    </figcaption>
  </figure>;
}

export function Lookbook({ items, services, preview = false, choose }) {
  return <section className="studio-looks">
    <h2>{clientLanguage === "id" ? "Riasan terbaru" : "Recent looks"}</h2>
    <section>{items.map(item => <Look key={item.id} item={item} preview={preview}
      service={services.find(s => s.id === item.service && s.active)} choose={choose} />)}</section>
  </section>;
}

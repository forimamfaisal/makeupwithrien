import React, { useId, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { engagementCategory } from "../shared/catalog.js";
import { VitraCard, VitraGrid } from "@/components/ui/vitra-glass-pricing";
import { bookingMessage, clientGuideDescription, t } from "./i18n.jsx";
import { durationLabel, fromTrigger, money, variantLabel } from "./ui-shared.jsx";

function ServiceCard({ category, variants, currency, quotes, onChoose }) {
  const group = useId();
  const [choice, setChoice] = useState(null);
  const service = variants.find(item => item.id === choice) ??
    variants.reduce((lowest, item) => item.price < lowest.price ? item : lowest);
  const name = t(category === engagementCategory ? "Engagement & family" : category);
  const label = t("Check dates");
  return (
    <VitraCard name={name} amount={money(service.price, currency)} meta={durationLabel(service.duration)}
      ctaLabel={label} ctaName={`${label}: ${name}, ${t(variantLabel(service))}`}
      onSelect={fromTrigger(() => onChoose(service))}>
      <fieldset className="vt-options">
        <legend className="sr-only">{name}</legend>
        {variants.map(item => (
          <label key={item.id}>
            <input type="radio" name={group} value={item.id} checked={item.id === service.id}
              onChange={() => setChoice(item.id)} />
            <Check size={14} aria-hidden="true" />
            {t(variantLabel(item))}
            <small>{money(item.price, currency)}</small>
          </label>
        ))}
      </fieldset>
      <details className="vt-details">
        <summary>{t("Package details")} <ChevronDown size={16} aria-hidden="true" /></summary>
        {service.description && <p>{clientGuideDescription(service.description)}</p>}
        {quotes && <p>{bookingMessage("quote")}: {quotes.map(item => t(item)).join(", ")}.</p>}
      </details>
    </VitraCard>
  );
}

export default function VitraCatalog({ groups, category, currency, guideQuotes, onChoose }) {
  return <>
    <picture className="vt-photo" aria-hidden="true">
      <source media="(max-width: 50rem)" srcSet="/jaksel-mobile.webp" />
      <img src="/jaksel-desktop.webp" alt="" loading="lazy" width="2400" height="1500" />
    </picture>
    <VitraGrid label={t("Packages & prices")} key={category}>
      {[...groups].filter(([key]) => category === "All services" || category === key).map(([key, variants]) => (
        <ServiceCard key={key} category={key} variants={variants} currency={currency}
          quotes={Object.hasOwn(guideQuotes, key) ? guideQuotes[key] : null} onChoose={onChoose} />
      ))}
    </VitraGrid>
  </>;
}

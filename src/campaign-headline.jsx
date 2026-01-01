import React from "react";
import { t } from "./i18n.jsx";

// Keep the owner's custom tagline intact; only style the supplied bilingual one.
export default function CampaignHeadline({ text }) {
  const headline = t(text);
  const parts = headline === "Your moment, beautifully made."
    ? ["Your moment,", "beautifully made."]
    : headline === "Riasan sepenuh hati untuk momen Anda."
      ? ["Riasan sepenuh hati", "untuk momen Anda."]
      : null;
  return parts ? <>{parts[0]} <em>{parts[1]}</em></> : headline;
}

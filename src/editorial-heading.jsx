import React from "react";
import { t } from "./i18n.jsx";

// Emphasize an existing phrase without changing the owner's copy or its translation.
const emphasis = {
  "Makeup by Rien for brides, graduations and special occasions, in the studio or at your location in South & Central Jakarta.": "brides, graduations and special occasions",
  "Makeup oleh Rien untuk pengantin, wisuda, dan acara spesial, di studio atau ke lokasi Anda di Jakarta Selatan & Pusat.": "pengantin, wisuda, dan acara spesial",
  "Packages & prices": "& prices",
  "Paket & harga": "& harga",
  "Rien’s makeup portfolio": "makeup portfolio",
  "Portofolio riasan Rien": "riasan Rien",
  "Rien’s pricelists.": "pricelists.",
  "Pricelist Rien.": "Rien.",
  "How to book": "to book",
  "Cara memesan": "memesan",
  "Choose a date and time.": "and time.",
  "Pilih tanggal & jam.": "& jam.",
  "Add your details.": "your details.",
  "Lengkapi data Anda.": "data Anda.",
  "Request received, not confirmed yet.": "not confirmed yet.",
  "Pengajuan diterima, belum dikonfirmasi.": "belum dikonfirmasi.",
};

export default function EditorialHeading({ text }) {
  const localized = t(text);
  const phrase = emphasis[localized];
  if (!phrase) return localized;
  const start = localized.indexOf(phrase);
  return <>{localized.slice(0, start)}<em>{phrase}</em>{localized.slice(start + phrase.length)}</>;
}

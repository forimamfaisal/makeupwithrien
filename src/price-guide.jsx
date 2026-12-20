import React from "react";
import { ArrowLeft, Download } from "./icons.jsx";
import { clientBookingMessage, clientGuideDescription, clientLanguage, clientLanguageQuery, clientLocale, clientText, LanguagePicker, t } from "./i18n.jsx";
import { publicPages } from "../shared/public-pages.js";
import { bridalAddOns, engagementCategory, guidePrice, packageExclusions, standbyFees } from "../shared/catalog.js";
import { Button, money, variantLabel } from "./ui-shared.jsx";

const guides = {
  bride: { title: "the Bride", subtitle: "Engagement and The Family" },
  graduation: { title: "The Graduation", subtitle: "For The Graduate and The Companion" },
  guest: { title: "The Guest", subtitle: "For every moment beyond the spotlight" },
  moment: { title: "The Moments", subtitle: "For every special moment." },
};

const copy = (en, id) => clientLocale === "id-ID" ? id : en;
const localizedCategory = (category) => category === engagementCategory
  ? copy(category, "Lamaran / Ibu atau saudara pengantin")
  : category;

function DatesLink({ category }) {
  const query = new URLSearchParams(clientLanguageQuery);
  query.set("service", category);
  return <a className="button secondary small" href={`/?${query}#services`}>
    {copy("Check dates", "Cek jadwal")}: {localizedCategory(category)}
  </a>;
}

function PackageNote() {
  return (
    <>
      <h3>{copy("Small note", "Catatan")}</h3>
      <ul>
        <li>{copy("Prices are non-negotiable.", "Harga tidak dapat dinegosiasikan.")}</li>
        <li>{copy("Retouch is available for up to three hours after the initial makeup application is complete.", "Retouch tersedia hingga tiga jam setelah riasan awal selesai.")}</li>
        <li>{t(packageExclusions.standard)}</li>
        <li>{copy("Hairdo and hijabdo services are provided by a professional stylist.", "Hairdo dan hijabdo dikerjakan oleh penata profesional.")}</li>
        <li>{copy(`Overtime or standby costs ${guidePrice(standbyFees.standard)} per hour.`, `Biaya tambahan waktu atau standby: ${guidePrice(standbyFees.standard)} per jam.`)}</li>
      </ul>
    </>
  );
}

function Bride({ data }) {
  return (
    <>
      <section aria-labelledby="guide-bride">
        <h2 id="guide-bride">the Bride</h2>
        <PackageRates category="The Bride" data={data} showDescriptions />
      </section>
      <section aria-labelledby="guide-add-ons">
        <h2 id="guide-add-ons">{copy("Add-ons for The Bride", "Layanan tambahan untuk pengantin")}</h2>
        <dl className="guide-rates">
          {bridalAddOns.map(({ name, price, startsFrom }) => (
            <div key={name}><dt>{t(name)}</dt><dd>{startsFrom && copy("From ", "Mulai dari ")}{guidePrice(price)}</dd></div>
          ))}
        </dl>
      </section>
      <section aria-labelledby="guide-engagement">
        <h2 id="guide-engagement">{localizedCategory(engagementCategory)}</h2>
        <PackageRates category={engagementCategory} data={data} />
        <PackageNote />
      </section>
    </>
  );
}

function hasStandbyRate(description) {
  return description.split(/(?<!\bRp\.)(?<=[.!?])\s+|\r?\n/i).some((line) =>
    /\b(?:stand[ -]?by|over[ -]?time|tambahan waktu|waktu tambahan|lembur)\b/i.test(line) &&
    /\b(?:(?:Rp\.?|IDR)\s*\d|\d[\d.,]*\s*(?:ribu|k|rb)\b|\d[\d.,]*\s*(?:\/\s*|per\s+)(?:h|hr|hour|jam)\b)/i.test(line),
  );
}

function PackageRates({ category, data, showDescriptions = false }) {
  if (!data) return <DatesLink category={category} />;
  const services = data.services.filter((service) => service.category === category ||
    (category === engagementCategory && service.category === "Engagement & Family"));
  if (!services.length) return <p>{copy("No packages are currently listed for this category.", "Belum ada paket untuk kategori ini.")}</p>;
  return (
    <>
      <dl className="guide-rates">
        {services.map((service) => (
          <div key={service.id}>
            <dt>{t(variantLabel(service))}</dt>
            <dd>{money(service.price, data.settings.currency).replaceAll("\u00a0", " ")}</dd>
            {showDescriptions && service.description && <dd>{clientGuideDescription(service.description)}</dd>}
            {showDescriptions && !hasStandbyRate(service.description || "") && (
              <dd>{clientGuideDescription(`Overtime or standby costs ${guidePrice(standbyFees.bridal)} per hour.`)}</dd>
            )}
          </div>
        ))}
      </dl>
      <DatesLink category={category} />
    </>
  );
}

function Packages({ guide, data }) {
  if (guide === "bride") return <Bride data={data} />;
  if (guide === "graduation") return (
    <>
      <section aria-labelledby="guide-graduate">
        <h2 id="guide-graduate">The Graduate</h2>
        <PackageRates category="The Graduate" data={data} />
      </section>
      <section aria-labelledby="guide-companion">
        <h2 id="guide-companion">The Companion</h2>
        <PackageRates category="The Companion" data={data} />
        <PackageNote />
      </section>
    </>
  );
  return (
    <section aria-labelledby="guide-packages">
      <h2 id="guide-packages">{guides[guide].title}</h2>
      {guide === "guest" ? (
        <p>{copy("Bridesmaid, wedding guest, prom, party, event guest, MC or concert.", "Pendamping pengantin, tamu pernikahan, prom, pesta, tamu acara, MC, atau konser.")}</p>
      ) : (
        <p>{copy("Graduation, Quran recitation, siraman, aqiqah, mitoni, birthday, anniversary, prewedding, mother or sister of the bride, or photoshoot.", "Wisuda, pengajian, siraman, aqiqah, mitoni, ulang tahun, hari jadi, prewedding, ibu atau saudara perempuan pengantin, atau pemotretan.")}</p>
      )}
      <PackageRates category={guides[guide].title} data={data} />
      <PackageNote />
    </section>
  );
}

function Terms() {
  const lang = clientLocale === "en-GB" ? "en" : "id";
  const english = lang === "en";
  return (
    <section id="guide-terms" aria-labelledby="guide-terms-title">
      <h2 id="guide-terms-title">{copy("Terms & Condition", "Syarat dan ketentuan")}</h2>
      <h3>{copy("Booking", "Pemesanan")}</h3>
      <p lang={lang}>{clientBookingMessage("termsDeposit")}<br />{clientBookingMessage("termsPackage")}</p>
      <h3>{copy("Payment", "Pembayaran")}</h3>
      <p lang={lang}>{clientBookingMessage("termsPayment")}</p>
      <h3>{copy("Cancellation & rescheduling", "Pembatalan dan perubahan jadwal")}</h3>
      <p lang={lang}>{clientBookingMessage("termsCancellation")}</p>
      <h3>{copy("Makeup area", "Area rias")}</h3>
      <p lang={lang}>{english ? "Please provide:" : "Klien wajib menyediakan:"}</p>
      <ul lang={lang}>
        <li>{english ? "A large table about 75 cm high" : "Meja luas dan tinggi ±75 cm"}</li>
        <li>{english ? "One or two chairs" : "1–2 kursi"}</li>
        <li>{english ? "An easily accessible power outlet" : "Colokan listrik yang mudah dijangkau"}</li>
        <li>{english ? "An air-conditioned room" : "Ruangan ber-AC"}</li>
        <li>{english ? "No pets in the makeup area" : "Ruangan makeup tidak terdapat hewan peliharaan"}</li>
      </ul>
      <h3>{copy("Makeup time", "Waktu rias")}</h3>
      <p lang={lang}>{english
        ? "Allow about two hours per person for makeup. Please tell Rien when you need your makeup to be finished."
        : "Estimasi waktu makeup sekitar dua jam per orang. Beri tahu Rien jam berapa makeup harus selesai."}</p>
      <h3>{copy("Transportation", "Transportasi")}</h3>
      <p lang={lang}>{clientBookingMessage("termsTransport")}</p>
      <h3>{copy("Additional", "Tambahan")}</h3>
      <p lang={lang}>
        {english
          ? "Overtime, standby, special requests, or services outside the listed package are quoted separately by Rien."
          : "Overtime, standby, permintaan khusus, atau layanan di luar paket ditentukan terpisah oleh Rien."}
      </p>
      {english && <p lang="id">Overtime, standby, special request, atau layanan di luar</p>}
      <p>@byriendiaa</p>
    </section>
  );
}

function Preparation() {
  return (
    <section id="guide-appointment" aria-labelledby="guide-appointment-title" tabIndex={-1}>
      <h2 id="guide-appointment-title">{copy("the Before & the Day", "Persiapan sebelum dan pada hari rias")}</h2>
      <h3>{copy("Before appointment", "Sebelum jadwal rias")}</h3>
      <ul>
        <li>{clientText("We recommend using a hydrating sheet mask before your appointment.")}</li>
        <li>{clientText("Have any laser or injection treatments at least one month before your appointment.")}</li>
        <li>{clientText("Stop using creams prescribed by your doctor at least seven days before your appointment.")}</li>
        <li>{clientText("Avoid skincare with active ingredients for at least three days before your appointment.")}</li>
        <li>{clientText("Consider eyebrow threading for a cleaner, more defined makeup look.")}</li>
        <li>{clientText("If you’re getting your hair styled, we recommend washing it no later than the day before.")}</li>
        <li>{clientText("Prepare and iron your hijab and inner cap in advance.")}</li>
      </ul>
      <h3>{copy("On the day", "Pada hari rias")}</h3>
      <ul>
        <li>{clientText("Wash your face with a facial cleanser.")}</li>
        <li>{clientText("Make sure your hair is dry.")}</li>
        <li>{clientText("Make sure your hijab and inner cap are ironed.")}</li>
        <li>{clientText("We recommend wearing a button-front or loose top.")}</li>
      </ul>
      <h3>Retouch</h3>
      <ul>
        <li>{clientText("Retouch is available for the time included in your package.")}</li>
        <li>{clientText("Extra time or standby beyond the time included in your package costs extra.")}</li>
      </ul>
      <p>@byriendiaa</p>
    </section>
  );
}

function Products() {
  return (
    <section id="guide-products" aria-labelledby="guide-products-title">
      <h2 id="guide-products-title">{copy("Product Used", "Produk yang digunakan")}</h2>
      <ul className="guide-products-list">
        <li>Dior</li>
        <li>ARMANI<br />beauty</li>
        <li>NARS</li>
        <li>LAURA MERCIER<br />PARIS | NEW YORK</li>
        <li>ANASTASIA<br />BEVERLY HILLS</li>
        <li>M·A·C</li>
        <li>NATASHA DENONA</li>
        <li>Laboratoires<br />EMBRYOLISSE</li>
        <li>d'Alba<br />piedmont</li>
        <li>BROWIT</li>
      </ul>
      <p>{copy("and more premium & amazing local brands.", "Serta merek lokal pilihan lainnya.")}</p>
      <p>@byriendiaa</p>
    </section>
  );
}

export default function PriceGuide({ guide, data, status, retry }) {
  const detail = Object.hasOwn(guides, guide) ? guides[guide] : null;
  React.useEffect(() => {
    function followFragment() {
      const target = document.getElementById(location.hash.slice(1));
      target?.scrollIntoView();
      if (target?.id === "guide-appointment") target.focus({ preventScroll: true });
    }
    followFragment();
    window.addEventListener("hashchange", followFragment);
    return () => window.removeEventListener("hashchange", followFragment);
  }, [detail, data]);
  return (
    <main className="price-guide">
      <nav aria-label={t("Pricelists")} className="price-guide-nav">
        <a href={`/${clientLanguageQuery}#pricelists`}><ArrowLeft size={17} aria-hidden="true" /> {t("Back to pricelists")}</a>
        <div className="price-guide-nav-tools">
          {detail && <a href={`/pricelists/${guide}.pdf`} download><Download size={17} aria-hidden="true" /> {copy("Download PDF (original)", "Unduh PDF asli")}</a>}
          <LanguagePicker className="price-guide-language" />
        </div>
      </nav>
      {detail ? (
        <article>
          <header className="price-guide-header">
            <h1>{detail.title}</h1>
            <p className="guide-subtitle">{copy(detail.subtitle, { bride: "Lamaran dan keluarga", graduation: "Untuk wisudawan dan pendamping", guest: "Untuk tamu dan acara spesial", moment: "Untuk momen istimewa" }[guide])}</p>
            <p className="guide-summary">{publicPages[`/pricelists/${guide}`][clientLanguage].description}</p>
            <p className="guide-meta">{copy("Current package prices", "Harga paket terkini")} · @byriendiaa</p>
          </header>
          {!data && <section className="catalog-status" aria-label={copy("Package prices", "Harga paket")}>
            <p role={status === "error" ? "alert" : "status"} className={status === "error" ? "error" : undefined}>{status === "error"
              ? copy("Current prices could not load. The original PDF is for reference.", "Harga terkini belum dapat dimuat. PDF asli hanya untuk referensi.")
              : copy("Loading current package prices…", "Memuat harga paket terkini…")}</p>
            {status === "error" && <Button type="button" onClick={retry}>{t("Try again")}</Button>}
          </section>}
          <Packages guide={guide} data={data} />
          <Terms />
          <Preparation />
          <Products />
        </article>
      ) : (
        <section className="panel padded">
          <h1>{t("Pricelist not found")}</h1>
          <p>{copy("Choose one of Rien’s pricelists from the main page.", "Pilih salah satu pricelist Rien di halaman utama.")}</p>
          <a className="button secondary" href={`/${clientLanguageQuery}#pricelists`}>{t("Back to pricelists")}</a>
        </section>
      )}
    </main>
  );
}

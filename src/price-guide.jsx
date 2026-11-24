import React from "react";
import { ArrowLeft, Download } from "lucide-react";
import { clientBookingMessage, clientLanguageQuery, clientLocale, t } from "./i18n.jsx";
import { bridalAddOns, engagementCategory, guidePrice, rienCatalog, standbyFees } from "../shared/catalog.js";

const guides = {
  bride: { title: "the Bride", subtitle: "Engagement and The Family" },
  graduation: { title: "The Graduation", subtitle: "For The Graduate and The Companion" },
  guest: { title: "The Guest", subtitle: "For every moment beyond the spotlight" },
  moment: { title: "The Moments", subtitle: "For every special moment." },
};

function BridalNote() {
  return (
    <>
      <h3>Small Note</h3>
      <p>Retouch is available for up to three hours after the initial makeup application is complete.</p>
      <p>Accessories, bridal attire, melati and soft lenses are not included.</p>
    </>
  );
}

function PackageNote() {
  return (
    <>
      <h3>Small Note</h3>
      <ul>
        <li>Prices are non-negotiable.</li>
        <li>Retouch is available for up to three hours after the initial makeup application is complete.</li>
        <li>Accessories, attire, melati and soft lenses are not included.</li>
        <li>Hairdo and hijabdo services are provided by a professional stylist.</li>
        <li>Overtime or standby costs {guidePrice(standbyFees.standard)} per hour.</li>
      </ul>
    </>
  );
}

function Bride() {
  return (
    <>
      <section aria-labelledby="guide-bride">
        <h2 id="guide-bride">the Bride</h2>
        <PackageRates category="The Bride" />
        <p>Hairdo and hijabdo are not included in bridal makeup packages. Book them separately with a professional stylist.</p>
        <BridalNote />
      </section>
      <section aria-labelledby="guide-add-ons">
        <h2 id="guide-add-ons">Add-Ons For The Bride</h2>
        <dl className="guide-rates">
          {bridalAddOns.map(({ name, price, startsFrom }) => (
            <div key={name}><dt>{name}</dt><dd>{startsFrom && "From "}{guidePrice(price)}</dd></div>
          ))}
          <div><dt>Overtime or standby</dt><dd>{guidePrice(standbyFees.bridal)} per hour</dd></div>
        </dl>
        <BridalNote />
      </section>
      <section aria-labelledby="guide-engagement">
        <h2 id="guide-engagement">{engagementCategory}</h2>
        <PackageRates category={engagementCategory} />
        <PackageNote />
      </section>
    </>
  );
}

function PackageRates({ category }) {
  return (
    <dl className="guide-rates">
      {rienCatalog.filter((service) => service.category === category).map(({ name, price }) => (
        <div key={name}><dt>{name.slice(category.length + " — ".length)}</dt><dd>{guidePrice(price)}</dd></div>
      ))}
    </dl>
  );
}

function Packages({ guide }) {
  if (guide === "bride") return <Bride />;
  if (guide === "graduation") return (
    <section aria-labelledby="guide-graduate">
      <h2 id="guide-graduate">The Graduate</h2>
      <PackageRates category="The Graduate" />
      <h2>The Companion</h2>
      <PackageRates category="The Companion" />
      <PackageNote />
    </section>
  );
  return (
    <section aria-labelledby="guide-packages">
      <h2 id="guide-packages">{guides[guide].title}</h2>
      {guide === "guest" ? (
        <p>BRIDESMAID/ WEDDING GUEST/ PROM/ PARTY /EVENT GUEST/ MC/ CONCERT</p>
      ) : (
        <p>GRADUATION/ QURAN RECITATION/ SIRAMAN/ AQIQAH/ MITONI/ BIRTHDAY/ ANNIVERSARY/ PREWEDDING/ MOM OR SISTER OF BRIDE TO BE/ PHOTOSHOOT</p>
      )}
      <PackageRates category={guides[guide].title} />
      <PackageNote />
    </section>
  );
}

function Terms() {
  const lang = clientLocale === "en-GB" ? "en" : "id";
  const english = lang === "en";
  return (
    <section id="guide-terms" aria-labelledby="guide-terms-title">
      <h2 id="guide-terms-title">Terms &amp; Condition</h2>
      <h3>BOOKING</h3>
      <p lang={lang}>{clientBookingMessage("termsDeposit")}<br />{clientBookingMessage("termsPackage")}</p>
      <h3>PAYMENT</h3>
      <p lang={lang}>{clientBookingMessage("termsPayment")}</p>
      <h3>CANCELLATION &amp; RESCHEDULE</h3>
      <p lang={lang}>{clientBookingMessage("termsCancellation")}</p>
      <h3>MAKEUP AREA</h3>
      <p lang={lang}>{english ? "Please provide:" : "Klien wajib menyediakan:"}</p>
      <ul lang={lang}>
        <li>{english ? "A large table about 75 cm high" : "Meja luas dan tinggi ±75 cm"}</li>
        <li>{english ? "One or two chairs" : "1–2 kursi"}</li>
        <li>{english ? "An easily accessible power outlet" : "Colokan listrik yang mudah dijangkau"}</li>
        <li>{english ? "An air-conditioned room" : "Ruangan ber-AC"}</li>
        <li>{english ? "No pets in the makeup area" : "Ruangan makeup tidak terdapat hewan peliharaan"}</li>
      </ul>
      <h3>MAKEUP TIME</h3>
      <p lang={lang}>{english
        ? "Allow about two hours per person for makeup. Please tell Rien when you need your makeup to be finished."
        : "Estimasi waktu makeup sekitar dua jam per orang. Beri tahu Rien jam berapa makeup harus selesai."}</p>
      <h3>TRANSPORTATION</h3>
      <p lang={lang}>{clientBookingMessage("termsTransport")}</p>
      <h3>ADDITIONAL</h3>
      {english && <p>Overtime, standby, special requests, or services outside… (the original text ends here).</p>}
      <p lang="id">Overtime, standby, special request, atau layanan di luar</p>
      <p>@byriendiaa</p>
    </section>
  );
}

function Preparation() {
  return (
    <section id="guide-appointment" aria-labelledby="guide-appointment-title" tabIndex={-1}>
      <h2 id="guide-appointment-title">the Before &amp; the Day</h2>
      <h3>BEFORE APPOINTMENT</h3>
      <ul lang="id">
        <li>Disarankan menghidrasi kulit dengan sheet mask sebelum appointment.</li>
        <li>Treatment laser / injection maksimal dilakukan H-1 bulan sebelum appointment.</li>
        <li>Hentikan penggunaan krim dokter maksimal H-7 sebelum appointment.</li>
        <li>Hindari penggunaan skincare dengan bahan aktif maksimal H-3 sebelum appointment.</li>
        <li>Threading alis disarankan bagi yang menginginkan hasil makeup yang lebih maksimal dan rapi.</li>
        <li>Keramas disarankan maksimal H-1 untuk hairdo.</li>
        <li>Siapkan dan setrika hijab serta ciput terlebih dahulu.</li>
      </ul>
      <h3>ON THE DAY APPOINTMENT</h3>
      <ul lang="id">
        <li>Cuci wajah dengan sabun muka.</li>
        <li>Pastikan rambut sudah kering.</li>
        <li>Pastikan hijab dan ciput sudah disetrika.</li>
        <li>Disarankan menggunakan atasan berkancing atau atasan yang longgar.</li>
      </ul>
      <h3>RETOUCH</h3>
      <ul lang="id">
        <li>Retouch dilakukan sesuai dengan durasi yang termasuk dalam package.</li>
        <li>Tambahan waktu / standby di luar durasi package akan dikenakan biaya tambahan.</li>
      </ul>
      <p>@byriendiaa</p>
    </section>
  );
}

function Products() {
  return (
    <section id="guide-products" aria-labelledby="guide-products-title">
      <h2 id="guide-products-title">Product Used</h2>
      <ul>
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
      <p>and more premium &amp; amazing local brands.</p>
      <p>@byriendiaa</p>
    </section>
  );
}

export default function PriceGuide({ guide }) {
  const detail = Object.hasOwn(guides, guide) ? guides[guide] : null;
  React.useEffect(() => {
    document.title = `${detail?.title || t("Pricelists")} | Makeup with Rien`;
    function followFragment() {
      const target = document.getElementById(location.hash.slice(1));
      target?.scrollIntoView();
      if (target?.id === "guide-appointment") target.focus({ preventScroll: true });
    }
    followFragment();
    window.addEventListener("hashchange", followFragment);
    return () => window.removeEventListener("hashchange", followFragment);
  }, [detail]);
  return (
    <main className="price-guide">
      <nav aria-label={t("Pricelists")} className="price-guide-nav">
        <a href={`/${clientLanguageQuery}#pricelists`}><ArrowLeft size={17} aria-hidden="true" /> {t("Back to pricelists")}</a>
        {detail && <a href={`/pricelists/${guide}.pdf`} download><Download size={17} aria-hidden="true" /> {t("Download PDF")}</a>}
      </nav>
      {detail ? (
        <article lang="en">
          <header>
            <h1>{detail.title}</h1>
            <p>PRICE guide</p>
            <p>{detail.subtitle}</p>
            <p>@byriendiaa</p>
          </header>
          <Packages guide={guide} />
          <Terms />
          <Preparation />
          <Products />
        </article>
      ) : <h1>{t("Pricelist not found")}</h1>}
    </main>
  );
}

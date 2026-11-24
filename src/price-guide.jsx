import React from "react";
import { ArrowLeft, Download } from "lucide-react";
import { clientLanguageQuery, t } from "./i18n.jsx";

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
      <p>retouch service maximun 3 hours after the completion of the initial makeup application.</p>
      <p>Exclude accessories, bridal attire, melati and softlens.</p>
    </>
  );
}

function PackageNote() {
  return (
    <>
      <h3>Small Note</h3>
      <ul>
        <li>The price is non-negotiatiable.</li>
        <li>Retouch service maximun 3 hours after the completion of the initial makeup application.</li>
        <li>Exclude accessories, attire, melati and softlens.</li>
        <li>Hairdo and Hijabdo will be executed by professional stylist.</li>
        <li>For overtime or standby fee will be charge Rp. 100.000 per hour</li>
      </ul>
    </>
  );
}

function Bride() {
  return (
    <>
      <section aria-labelledby="guide-bride">
        <h2 id="guide-bride">the Bride</h2>
        <dl className="guide-rates">
          <div><dt>MAKEUP ONLY</dt><dd>Rp 1.600.000</dd></div>
          <div><dt>WITH RETOUCH</dt><dd>Rp 2.200.000<br />MAX 3 HOURS</dd></div>
        </dl>
        <BridalNote />
      </section>
      <section aria-labelledby="guide-add-ons">
        <h2 id="guide-add-ons">Add-Ons For The Bride</h2>
        <dl className="guide-rates">
          <div><dt>HAIRDO<br />with stylist</dt><dd>Start From Rp 350.000+</dd></div>
          <div><dt>HIJABDO<br />with stylist</dt><dd>Start From Rp 350.000+</dd></div>
          <div><dt>TRIAL WEDDING MAKEUP</dt><dd>Rp 650.000</dd></div>
          <div><dt>STANDBY FEE</dt><dd>Rp 150.000 per hour</dd></div>
        </dl>
        <BridalNote />
      </section>
      <section aria-labelledby="guide-engagement">
        <h2 id="guide-engagement">Engagement</h2>
        <p>Mom of Bride<br />Sister of Bride</p>
        <dl className="guide-rates">
          <div><dt>MAKEUP ONLY</dt><dd>Rp 700.000</dd><dd>with retouch<br />Rp1.050.000<br />MAX 3 HOURS</dd></div>
          <div><dt>MAKEUP with HAIRDO/HIJABDO</dt><dd>Rp1.000.000</dd><dd>with retouch<br />Rp1.650.000<br />MAX 3 HOURS</dd></div>
        </dl>
        <PackageNote />
      </section>
    </>
  );
}

function PackageRates({ makeup, makeupRetouch, styling, stylingRetouch }) {
  return (
    <dl className="guide-rates">
      <div>
        <dt>MAKEUP ONLY</dt><dd>{makeup}</dd>
        <dd>with retouch (MAX 3 HOURS)<br />{makeupRetouch}</dd>
      </div>
      <div>
        <dt>MAKEUP + HAIRDO / HIJABDO</dt><dd>{styling}</dd>
        <dd>with retouch (MAX 3 HOURS)<br />{stylingRetouch}</dd>
      </div>
    </dl>
  );
}

const graduateRates = { makeup: "Rp 600.000", makeupRetouch: "Rp 900.000", styling: "Rp 900.000", stylingRetouch: "Rp 1.500.000" };
const companionRates = { makeup: "Rp 500.000", makeupRetouch: "Rp 800.000", styling: "Rp 750.000", stylingRetouch: "Rp 1.300.000" };

function Packages({ guide }) {
  if (guide === "bride") return <Bride />;
  if (guide === "graduation") return (
    <section aria-labelledby="guide-graduate">
      <h2 id="guide-graduate">The Graduate</h2>
      <PackageRates {...graduateRates} />
      <h2>The Companion</h2>
      <PackageRates {...companionRates} />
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
      <PackageRates {...(guide === "guest" ? companionRates : graduateRates)} />
      <PackageNote />
    </section>
  );
}

function Terms() {
  return (
    <section id="guide-terms" aria-labelledby="guide-terms-title">
      <h2 id="guide-terms-title">Terms &amp; Condition</h2>
      <h3>BOOKING</h3>
      <p lang="id">DP 50% untuk mengamankan tanggal.<br />Slot <em>confirmed</em> setelah DP diterima.<br />Booking harus sesuai occasion/acara. Jika ditemukan tidak sesuai occasion, client wajib membayar sisa dari harga seharusnya.</p>
      <h3>PAYMENT</h3>
      <p lang="id">Pelunasan maksimal H-7.<br />Booking kurang dari H-7 -- &gt; full payment.</p>
      <h3>CANCELLATION &amp; RESCHEDULE</h3>
      <p>DP and full payment before H-7 non-refundable.<br /><span lang="id">Cancel dengan alasan apapun (sakit, opname, batal nikah, dll) DP hangus.</span><br />Reschedule subject to availability.</p>
      <h3>MAKEUP AREA</h3>
      <p lang="id">Client wajib menyediakan:</p>
      <ul lang="id">
        <li>Meja luas dan tinggi ±75 cm</li>
        <li>1-2 kursi</li>
        <li>Colokan listrik yang mudah dijangkau</li>
        <li>Ruangan ber-AC</li>
        <li>Ruangan makeup tidak terdapat hewan peliharaan</li>
      </ul>
      <h3>MAKEUP TIME</h3>
      <p lang="id">Estimasi waktu makeup per-pax/ orang adalah 2 jam.<br />Client dimohon infokan jam selesai makeup kepada MUA.</p>
      <h3>TRANSPORTATION</h3>
      <p lang="id">Transportasi fee belum termasuk harga makeup dan disesuaikan dengan lokasi.</p>
      <h3>ADDITIONAL</h3>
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
        <li>Keramas disarankan maksimal H-1 untuk hairdo</li>
        <li>Hijab dan ciput mohon untuk disiapkan dan di setrika terlebih dahulu.</li>
      </ul>
      <h3>ON THE DAY APPOINTMENT</h3>
      <ul lang="id">
        <li>Wajah bersih dan sudah mencuci wajah dengan sabun muka</li>
        <li>Rambut kering tidak basah dan lembab</li>
        <li>Hijab dan cipuit sudah di setrika</li>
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

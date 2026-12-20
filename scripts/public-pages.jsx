import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { publicPages, siteOrigin } from "../shared/public-pages.js";
import PageHead from "../src/page-head.jsx";

const paths = Object.keys(publicPages);
const guides = paths.filter(path => path !== "/");

function GuideStartup({ path }) {
  const { title, description } = publicPages[path].id;
  return <main className="price-guide">
    <nav className="price-guide-nav">
      <a href="/#pricelists">Kembali ke pricelist</a>
      <a href={`${path}.pdf`}>Lihat pricelist asli (PDF)</a>
    </nav>
    <article>
      <header>
        <h1>{title}</h1>
        <p className="guide-subtitle">{description}</p>
      </header>
      <section>
        <h2>Persiapan sebelum makeup</h2>
        <p>Siapkan waktu sekitar dua jam per orang. Beri tahu Rien kapan Anda harus siap agar jadwal rias bisa disesuaikan.</p>
        <p>Aktifkan JavaScript untuk melihat harga terkini dan mengecek jadwal.</p>
      </section>
    </article>
  </main>;
}

function renderPage(html, path) {
  const head = renderToStaticMarkup(<PageHead path={path} />);
  html = html.replace("<!--page-head-->", head);
  if (path === "/") {
    const links = guides.map(guide => <a key={guide} href={guide}>{publicPages[guide].id.title}</a>);
    return html.replace("<!--guide-links-->", renderToStaticMarkup(
      <section id="pricelists" className="startup-guides">
        <h2>Paket makeup Rien</h2>
        <p>{publicPages["/"].id.description}</p>
        <nav aria-label="Panduan paket">{links}</nav>
      </section>,
    ));
  }
  if (!guides.includes(path)) return html;
  return html.replace(/<!--route-start-->[\s\S]*?<!--route-end-->/, renderToStaticMarkup(<GuideStartup path={path} />));
}

export default function publicPageAssets() {
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${paths.map(path => `  <url><loc>${siteOrigin}${path}</loc></url>`).join("\n")}
</urlset>\n`;
  return {
    name: "public-page-assets",
    enforce: "post",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = req.url?.split("?")[0];
        if (path === "/sitemap.xml") {
          res.setHeader("Content-Type", "application/xml");
          return res.end(sitemap);
        }
        if (path === "/") req.url = "/home.html" + req.url.slice(1);
        next();
      });
    },
    transformIndexHtml(html, ctx) {
      if (!ctx.server) return html;
      const path = ctx.path === "/home.html" ? "/" : ctx.originalUrl?.split("?")[0];
      return renderPage(html, path);
    },
    generateBundle: {
      order: "post",
      handler(_, bundle) {
        // Reuse Vite's final script and stylesheet URLs for each extensionless Pages route.
        const shell = bundle["index.html"].source;
        for (const path of guides) {
          this.emitFile({ type: "asset", fileName: `${path.slice(1)}.html`, source: renderPage(shell, path) });
        }
        bundle["index.html"].source = renderPage(shell, null);
        bundle["home.html"].source = renderPage(bundle["home.html"].source, "/");
        this.emitFile({ type: "asset", fileName: "sitemap.xml", source: sitemap });
      },
    },
  };
}

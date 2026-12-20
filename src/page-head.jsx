import React from "react";
import { pageMetadata } from "../shared/public-pages.js";

export default function PageHead({ path, lang }) {
  const page = pageMetadata(path, lang);
  if (!page) return <>
    <title data-page-head="">byriendiaa</title>
    <meta data-page-head="" name="robots" content="noindex" />
  </>;
  return <>
    <title data-page-head="">{page.title}</title>
    <meta data-page-head="" name="description" content={page.description} />
    <link data-page-head="" rel="canonical" href={page.url} />
    <meta data-page-head="" property="og:type" content="website" />
    <meta data-page-head="" property="og:site_name" content="byriendiaa" />
    <meta data-page-head="" property="og:title" content={page.title} />
    <meta data-page-head="" property="og:description" content={page.description} />
    <meta data-page-head="" property="og:locale" content={page.locale} />
    <meta data-page-head="" property="og:url" content={page.url} />
    <meta data-page-head="" property="og:image" content={page.image} />
    <meta data-page-head="" name="twitter:card" content="summary_large_image" />
    <script data-page-head="" type="application/ld+json">{JSON.stringify(page.schema).replaceAll("<", "\\u003c")}</script>
  </>;
}

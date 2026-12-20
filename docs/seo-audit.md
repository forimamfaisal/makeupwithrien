# Public search audit: byriendiaa

Checked `https://byriendiaa.pages.dev` before the footer change (production
commit `e97c0ed`). Compared HTTP responses with the rendered pages in Chromium.
Only public routes and invented example paths were used. No Search Console
data was available. These checks show what a visitor can fetch, not what
Google has indexed. The findings below describe the pre-change deployment.

## Implementation and release checks

The build now generates a homepage and four guide documents from
`shared/public-pages.js`. Each document has a canonical on `byriendiaa.pages.dev`,
an Indonesian summary, an absolute share image and service data. Language and
package query parameters do not create additional sitemap entries. The English
interface updates metadata in the browser. Prices still come from Studio.

1. Release the same build to both Pages and Workers. Check `robots.txt` as
   text and `sitemap.xml` as XML, not just HTTP 200. Follow all five URLs.
2. Inspect raw HTML and rendered metadata on both hosts. Confirm the matching
   Pages canonical for each public route. Check `noindex` on Studio, dummy
   booking and invoice paths and the calendar response. Robots rules must
   allow crawlers to read these directives.
3. Verify the URL-prefix property `https://byriendiaa.pages.dev/` in Google
   Search Console and submit `https://byriendiaa.pages.dev/sitemap.xml`.
   Inspect `/`, `/pricelists/graduation` and `/pricelists/bride` first.
   Check Google's chosen canonical after crawling and monitor impressions
   and clicks by query and page. Never use real private links in external tools.

## What works

- `/` returned HTTPS 200 with an Indonesian title, description, H1 and
  Open Graph metadata in the initial HTML. The share image returned 200.
  After rendering, the page had one visible H1 and all images had `alt`
  attributes. The startup H1 remained in the DOM but was hidden.
- `/pricelists/bride`, `/pricelists/graduation`, `/pricelists/guest` and
  `/pricelists/moment` were reachable from ordinary links on the rendered
  homepage. Each had a distinct title and H1 after JavaScript ran.
- `/?lang=en` switched the rendered title, visible heading and document
  language to English. The description stayed in Indonesian.

## Recommended next steps

1. **Separate private routes from public results.** `/studio`,
   `/booking/example` and `/invoice/example` returned the same generic HTML
   as the public guides, with no `X-Robots-Tag` or robots meta directive.
   Set route-specific `noindex` on private pages and private downloadable
   resources, and check both hosts. Do not put a blanket `noindex` in the
   shared HTML. Keep authentication and private link checks independent of
   crawler controls. Never submit real client URLs to indexing tools.
2. **Choose a preferred host.** Both the Pages and `byriendiaa` Workers
   homepages returned 200 without a canonical URL. The older
   `makeup-with-rien` host redirected to Workers. Decide on the preferred
   address before adding absolute, page-specific canonicals. Keep existing
   booking, invoice and calendar links operational.
3. **Publish actual crawler files.** `/robots.txt` and `/sitemap.xml` both
   returned 200 with the app's `text/html` fallback, not rules or XML.
   Serve a text robots file and an XML sitemap listing only canonical
   public pages. Exclude section fragments, API paths and private links.
   A visible footer directory is not an XML sitemap.
4. **Make the guides readable without JavaScript.** The initial guide
   responses reused the generic title and description. The homepage's
   no-script links point to PDFs, not the guide pages. Render public guide
   links, distinct titles, descriptions and guide text in the initial HTML.
   Localize metadata alongside the page copy. No JSON-LD was present;
   add structured business data only for verified public details.

After an approved SEO release, recheck response types, directives, canonical
links and rendered content. Use Search Console URL Inspection for the homepage
and a public guide to verify Google's selected canonical and indexing status.

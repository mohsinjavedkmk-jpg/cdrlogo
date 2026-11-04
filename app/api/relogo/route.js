// Same-origin proxy for the "Related Logos" thumbnails.
//
// Why this exists:
// A logo page shows up to 6 other logos in the Related Logos block. Those
// thumbnail URLs used to sit directly in the page markup / RSC payload, so
// Google Images could associate e.g. the Purl Pebble image with the Doodh
// Dale page and caption it with that page's <title>.
//
// Serving them through /api/ fixes that: app/robots.js already disallows
// "/api/" for every crawler, and the X-Robots-Tag header below marks these
// copies as not indexable. Browsers still load them normally, so the page
// looks exactly the same.
//
// The canonical image URL (cdn.cdrlogo.com/public/<slug>/<slug>.webp) is
// still listed in the image sitemap and on the logo's own page, so each logo
// keeps its own, correctly titled Google Images entry.

const CDN_HOST = "cdn.cdrlogo.com";
const R2_HOST_SUFFIX = ".r2.dev";

function isAllowedHost(hostname) {
  if (!hostname) return false;
  return hostname === CDN_HOST || hostname.endsWith(R2_HOST_SUFFIX);
}

export async function GET(req) {
  const target = new URL(req.url).searchParams.get("u");
  if (!target) return new Response("missing url", { status: 400 });

  let url;
  try {
    url = new URL(target);
  } catch {
    return new Response("bad url", { status: 400 });
  }

  if (url.protocol !== "https:" || !isAllowedHost(url.hostname)) {
    return new Response("forbidden", { status: 403 });
  }

  let res;
  try {
    res = await fetch(url, { next: { revalidate: 86400 } });
  } catch {
    return new Response("fetch failed", { status: 502 });
  }

  if (!res.ok) return new Response("upstream error", { status: 502 });

  const contentType = res.headers.get("content-type") || "image/webp";
  if (!contentType.startsWith("image/")) {
    return new Response("not an image", { status: 415 });
  }

  return new Response(res.body, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Cache-Control": "public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400",
      // The related thumbnail is decorative on this page: never let it be
      // indexed as a standalone image of the host page.
      "X-Robots-Tag": "noindex, noimageindex",
    },
  });
}

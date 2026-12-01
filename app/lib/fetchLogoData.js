// app/lib/fetchLogoData.js
// Shared server-side data fetching for logo detail pages.
// Replaces the internal HTTP fetch to /api/logo/fetch/slug for SSR.
import { prisma } from "./prisma";

const MAX_RELATED = 6;
const CANDIDATE_POOL = 300;

const norm = (v) => String(v || "").trim().toLowerCase();

export async function fetchLogoData(slug) {
  if (!slug) return { logo: null, related: [] };

  try {
    const logo = await prisma.logo.findUnique({
      where: { slug },
      select: {
        id: true, logoName: true, slug: true, brand: true, website: true,
        category: true, industry: true, country: true, license: true,
        description: true, history: true, tags: true,
        webpUrl: true, svgUrl: true, pngUrl: true, aiUrl: true, cdrUrl: true,
        svgfilesize: true, pngfilesize: true, aifilesize: true, cdrfilesize: true,
        svgContent: true,
        metaTitle: true, metaDescription: true, altText: true,
        canonicalUrl: true, ogTitle: true, ogDescription: true, ogImageUrl: true, ogType: true,
        twitterTitle: true, twitterDescription: true, twitterImage: true, twitterCardType: true,
        publishStatus: true,
        imageObjectSchema: true, breadcrumbSchema: true, faqSchema: true,
        downloadedNumberByPeople: true,
        createdAt: true, updatedAt: true,
      },
    });

    if (!logo || !logo.slug) return { logo: null, related: [] };

    const logoCategories = (Array.isArray(logo.category) ? logo.category : []).filter(Boolean);
    const logoTags = (Array.isArray(logo.tags) ? logo.tags : []).map(norm);
    const normCategories = logoCategories.map(norm);
    const ownBrandKey = norm(logo.brand || logo.logoName);

    let related = [];

    if (logoCategories.length > 0) {
      const candidates = await prisma.logo.findMany({
        where: {
          slug: { not: slug },
          publishStatus: { in: ["published", "Published"] },
          category: { hasSome: logoCategories },
          webpUrl: { not: null },
        },
        select: {
          slug: true, logoName: true, brand: true,
          webpUrl: true, category: true, tags: true,
        },
        orderBy: { downloadedNumberByPeople: "desc" },
        take: CANDIDATE_POOL,
      });

      const scored = candidates
        .map((c) => {
          const cCats = (Array.isArray(c.category) ? c.category : []).map(norm);
          const cTags = (Array.isArray(c.tags) ? c.tags : []).map(norm);
          return {
            ...c,
            _catScore: cCats.filter((x) => normCategories.includes(x)).length,
            _tagScore: cTags.filter((x) => logoTags.includes(x)).length,
          };
        })
        .sort((a, b) => b._catScore - a._catScore || b._tagScore - a._tagScore);

      const seenBrands = new Set([ownBrandKey]);
      const seenSlugs = new Set([slug]);
      const seenThumbs = new Set();

      for (const c of scored) {
        if (related.length >= MAX_RELATED) break;

        const brandKey = norm(c.brand || c.logoName);
        const thumb = String(c.webpUrl || "").trim();

        if (!brandKey || !thumb) continue;
        if (!thumb.toLowerCase().includes(norm(c.slug))) continue;
        if (seenBrands.has(brandKey)) continue;
        if (seenSlugs.has(c.slug)) continue;
        if (seenThumbs.has(thumb)) continue;

        seenBrands.add(brandKey);
        seenSlugs.add(c.slug);
        seenThumbs.add(thumb);

        related.push({
          slug: c.slug,
          logoName: c.logoName,
          brand: c.brand,
          webpUrl: c.webpUrl,
        });
      }
    }

    return { logo, related };
  } catch (err) {
    console.error("[fetchLogoData] Error:", err);
    return { logo: null, related: [] };
  }
}

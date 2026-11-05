import { NextResponse } from "next/server";
import sharp from "sharp";
import { GetObjectCommand, HeadObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { r2 } from "../../../lib/r2";
import { prisma } from "../../../lib/prisma";

// ============================================================================
// BULK FIX: webpUrl -> 1200x1200 square, 5% white space on every side.
//
//  * Overwrites the SAME R2 key, so the CDN URL stays exactly the same.
//    Nothing in the database is changed.
//  * Reads the original PNG (pngUrl) straight from R2, so quality is not
//    lost by re-compressing the old webp.
//  * Resumable: every fixed file is stamped with R2 metadata "square-pad".
//    Next run, a stamped file is skipped. Run it as many times as you want.
//  * Works in time-limited batches (~50s per call). Call it again until
//    "remaining" is 0.
//
//  Usage (POST or GET):
//    /api/logo/fix-webp                  -> process as many as fit in ~50s
//    /api/logo/fix-webp?limit=100        -> stop after 100 fixed logos
//    /api/logo/fix-webp?slug=nike-logo   -> only that logo
//    /api/logo/fix-webp?force=true       -> redo even if already stamped
// ============================================================================

export const maxDuration = 60;

const SIZE = 1200;
const PADDING = 0.05;              // 5% on each side
const MARKER_KEY = "square-pad";   // R2 metadata key (lowercase)
const MARKER_VALUE = "5-v1";       // bump this to force a global redo later
// Local (npm run dev) = no time limit, runs ALL logos in one call.
// Production (Vercel etc.) = stops after ~50s, call again to continue.
// Override anytime with ?all=true
const IS_LOCAL = process.env.NODE_ENV !== "production";
const PROD_TIME_BUDGET_MS = 50_000;
const CONCURRENCY = IS_LOCAL ? 10 : 5;

const BUCKET = process.env.R2_BUCKET_NAME;

// ── helpers ──────────────────────────────────────────────────────────────────
function keyFromUrl(url) {
  try {
    return decodeURIComponent(new URL(url).pathname.replace(/^\/+/, ""));
  } catch {
    return null;
  }
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}

const ARIAL_BOLD_W = {
  " ": 0.278, "!": 0.333, '"': 0.474, "#": 0.556, "$": 0.556, "%": 0.889,
  "&": 0.722, "'": 0.278, "(": 0.333, ")": 0.333, "*": 0.389, "+": 0.584,
  ",": 0.278, "-": 0.333, ".": 0.278, "/": 0.278, "0": 0.556, "1": 0.556,
  "2": 0.556, "3": 0.556, "4": 0.556, "5": 0.556, "6": 0.556, "7": 0.556,
  "8": 0.556, "9": 0.556, ":": 0.333, ";": 0.333, "<": 0.584, "=": 0.584,
  ">": 0.584, "?": 0.611, "@": 0.975, "A": 0.722, "B": 0.722, "C": 0.667,
  "D": 0.722, "E": 0.667, "F": 0.611, "G": 0.778, "H": 0.722, "I": 0.278,
  "J": 0.556, "K": 0.722, "L": 0.611, "M": 0.833, "N": 0.722, "O": 0.778,
  "P": 0.667, "Q": 0.778, "R": 0.722, "S": 0.667, "T": 0.611, "U": 0.722,
  "V": 0.667, "W": 0.944, "X": 0.667, "Y": 0.667, "Z": 0.611, "[": 0.333,
  "\\": 0.278, "]": 0.333, "^": 0.584, "_": 0.556, "`": 0.278, "a": 0.556,
  "b": 0.611, "c": 0.556, "d": 0.611, "e": 0.556, "f": 0.333, "g": 0.611,
  "h": 0.611, "i": 0.278, "j": 0.278, "k": 0.556, "l": 0.278, "m": 0.889,
  "n": 0.611, "o": 0.611, "p": 0.611, "q": 0.611, "r": 0.389, "s": 0.556,
  "t": 0.333, "u": 0.611, "v": 0.556, "w": 0.778, "x": 0.556, "y": 0.556,
  "z": 0.500, "{": 0.389, "|": 0.280, "}": 0.389, "~": 0.584,
};
const FALLBACK_W = 0.62;

function measureText(text, fontSize) {
  let w = 0;
  for (const ch of text) w += (ARIAL_BOLD_W[ch] ?? FALLBACK_W) * fontSize;
  return Math.ceil(w);
}

async function applyWatermark(buffer, wm) {
  if (!wm?.enabled || !wm?.text?.trim()) return buffer;

  const meta = await sharp(buffer).metadata();
  const W = meta.width;
  const H = meta.height;

  const fontSize = Math.max(1, wm.fontSize ?? Math.floor(W * 0.04));
  const opacity = Math.min(1, Math.max(0, (wm.opacity ?? 30) / 100));
  const color = wm.color || "#ffffff";
  const position = wm.position || "center";

  const textW = measureText(wm.text, fontSize);
  const textH = Math.ceil(fontSize * 1.15);
  const pad = Math.max(8, Math.floor(Math.min(W, H) * 0.015));

  let tx, ty;
  switch (position) {
    case "top-left": tx = pad; ty = pad; break;
    case "top-right": tx = W - pad - textW; ty = pad; break;
    case "top-center": tx = Math.round((W - textW) / 2); ty = pad; break;
    case "bottom-left": tx = pad; ty = H - pad - textH; break;
    case "bottom-right": tx = W - pad - textW; ty = H - pad - textH; break;
    case "bottom-center": tx = Math.round((W - textW) / 2); ty = H - pad - textH; break;
    case "center":
    default: tx = Math.round((W - textW) / 2); ty = Math.round((H - textH) / 2); break;
  }
  tx = Math.max(0, Math.min(tx, W - textW));
  ty = Math.max(0, Math.min(ty, H - textH));

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <text x="${tx}" y="${ty}" text-anchor="start" dominant-baseline="hanging"
    font-size="${fontSize}" font-weight="bold" font-family="Arial, sans-serif"
    fill="${color}" opacity="${opacity.toFixed(4)}" letter-spacing="0"
  >${escapeXml(wm.text)}</text>
</svg>`;

  return sharp(buffer)
    .composite([{ input: Buffer.from(svg), top: 0, left: 0 }])
    .toBuffer();
}

// Same logic as the bulk-upload route: 1200x1200 canvas, logo fit "inside"
// (never stretched or cropped), 5% white space on all four sides.
async function buildSquareWebp(pngBuffer, watermark) {
  let source = pngBuffer;
  try {
    source = await sharp(pngBuffer).trim().toBuffer();
  } catch {
    source = pngBuffer;
  }

  const inner = Math.round(SIZE * (1 - PADDING * 2)); // 1080

  const resizedLogo = await sharp(source)
    .resize(inner, inner, { fit: "inside", withoutEnlargement: false })
    .png()
    .toBuffer();

  const canvasPng = await sharp({
    create: { width: SIZE, height: SIZE, channels: 3, background: "#ffffff" },
  })
    .composite([{ input: resizedLogo, gravity: "center" }])
    .png()
    .toBuffer();

  const finalPng = await applyWatermark(canvasPng, watermark);
  return sharp(finalPng).webp({ quality: 90 }).toBuffer();
}

async function isAlreadyFixed(webpKey) {
  try {
    const head = await r2.send(new HeadObjectCommand({ Bucket: BUCKET, Key: webpKey }));
    return head?.Metadata?.[MARKER_KEY] === MARKER_VALUE;
  } catch {
    return false; // missing object / error -> treat as "not fixed yet"
  }
}

async function fixOneLogo(logo, watermark, force) {
  const webpKey = keyFromUrl(logo.webpUrl);
  const pngKey = keyFromUrl(logo.pngUrl);

  if (!webpKey) return { status: "failed", reason: "invalid webpUrl" };
  if (!pngKey) return { status: "failed", reason: "invalid or missing pngUrl" };

  if (!force && (await isAlreadyFixed(webpKey))) return { status: "skipped" };

  // 1) original PNG straight from R2 (not through the CDN)
  const obj = await r2.send(new GetObjectCommand({ Bucket: BUCKET, Key: pngKey }));
  const pngBuffer = Buffer.from(await obj.Body.transformToByteArray());

  // 2) build the new square webp
  const webpBuffer = await buildSquareWebp(pngBuffer, watermark);

  // 3) overwrite the SAME key -> same CDN URL, and stamp it as done
  await r2.send(
    new PutObjectCommand({
      Bucket: BUCKET,
      Key: webpKey,
      Body: webpBuffer,
      ContentType: "image/webp",
      CacheControl: "public, max-age=31536000",
      Metadata: { [MARKER_KEY]: MARKER_VALUE },
    })
  );

  return { status: "fixed" };
}

// ── main handler ─────────────────────────────────────────────────────────────
async function handle(req) {
  const started = Date.now();

  // Optional protection: set BULK_FIX_SECRET in .env and send header
  // "x-bulk-secret: <value>". If the env var is not set, no check is made.
  const secret = process.env.BULK_FIX_SECRET;
  if (secret && req.headers.get("x-bulk-secret") !== secret) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const params = new URL(req.url).searchParams;
  const force = params.get("force") === "true";
  const slugOnly = params.get("slug") || "";
  const fixLimit = Math.max(0, parseInt(params.get("limit") || "0", 10)) || Infinity;
  const TIME_BUDGET_MS =
    IS_LOCAL || params.get("all") === "true" ? Infinity : PROD_TIME_BUDGET_MS;

  const websiteRecord = await prisma.website.findFirst();
  const watermark = websiteRecord?.watermark ?? null;

  const logos = await prisma.logo.findMany({
    where: {
      webpUrl: { not: null },
      ...(slugOnly ? { slug: slugOnly } : {}),
    },
    select: { id: true, slug: true, logoName: true, webpUrl: true, pngUrl: true },
    orderBy: { createdAt: "asc" },
  });

  const total = logos.length;
  let cursor = 0;
  let fixed = 0, skipped = 0, failed = 0;
  const failures = [];

  async function worker() {
    while (true) {
      if (Date.now() - started > TIME_BUDGET_MS) return;
      if (fixed >= fixLimit) return;
      const i = cursor++;
      if (i >= total) return;

      const logo = logos[i];
      try {
        const res = await fixOneLogo(logo, watermark, force);
        if (res.status === "fixed") {
          fixed++;
          console.log(`[fix-webp] ✓ ${logo.slug}`);
        } else if (res.status === "skipped") {
          skipped++;
        } else {
          failed++;
          failures.push({ slug: logo.slug, reason: res.reason });
          console.warn(`[fix-webp] ✗ ${logo.slug}: ${res.reason}`);
        }
      } catch (err) {
        failed++;
        failures.push({ slug: logo.slug, reason: err.message });
        console.error(`[fix-webp] ✗ ${logo.slug}: ${err.message}`);
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  const visited = Math.min(cursor, total);
  const remaining = Math.max(0, total - visited);

  return NextResponse.json({
    total,
    fixed,
    skipped,
    failed,
    remaining,
    done: remaining === 0,
    note: remaining
      ? "Not finished — call this API again. Already fixed logos are skipped automatically."
      : "All logos visited. Failed ones (if any) can be retried by calling again.",
    failures: failures.slice(0, 50),
    seconds: Math.round((Date.now() - started) / 1000),
  });
}

export async function POST(req) {
  try {
    return await handle(req);
  } catch (err) {
    console.error("[fix-webp] fatal:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function GET(req) {
  return POST(req);
}
// app/api/admin/tavily-keys/route.js
import { NextResponse } from "next/server";
import { prisma } from "../../../lib/prisma";
import { encrypt, decrypt, maskKey } from "../../../lib/crypto";

// GET — list all keys (masked)
export async function GET() {
  try {
    const keys = await prisma.tavilyApiKey.findMany({
      orderBy: { createdAt: "desc" },
      select: { id: true, label: true, keyEnc: true, isActive: true, createdAt: true, updatedAt: true },
    });
    const masked = keys.map((k) => {
      let maskedKey = "****";
      try {
        maskedKey = maskKey(decrypt(k.keyEnc));
      } catch {
        maskedKey = "****";
      }
      return {
        id: k.id,
        label: k.label,
        maskedKey,
        isActive: k.isActive,
        createdAt: k.createdAt,
        updatedAt: k.updatedAt,
      };
    });
    return NextResponse.json(masked);
  } catch (err) {
    console.error("[tavily-keys GET]", err);
    return NextResponse.json({ error: "Failed to fetch keys" }, { status: 500 });
  }
}

// POST — add a new key
export async function POST(req) {
  try {
    const body = await req.json();
    const { label, key, setActive } = body;
    if (!key || typeof key !== "string" || key.trim().length === 0) {
      return NextResponse.json({ error: "API key is required" }, { status: 400 });
    }
    const trimmed = key.trim();
    const encrypted = encrypt(trimmed);

    // If setActive, deactivate all others first
    if (setActive) {
      await prisma.tavilyApiKey.updateMany({ data: { isActive: false } });
    }

    const created = await prisma.tavilyApiKey.create({
      data: {
        label: label || "",
        keyEnc: encrypted,
        isActive: !!setActive,
      },
    });

    return NextResponse.json({
      id: created.id,
      label: created.label,
      maskedKey: maskKey(trimmed),
      isActive: created.isActive,
      createdAt: created.createdAt,
    });
  } catch (err) {
    console.error("[tavily-keys POST]", err);
    return NextResponse.json({ error: "Failed to add key" }, { status: 500 });
  }
}

// PUT — update/replace a key or toggle active
export async function PUT(req) {
  try {
    const body = await req.json();
    const { id, label, key, isActive } = body;
    if (!id) {
      return NextResponse.json({ error: "Key ID is required" }, { status: 400 });
    }

    const existing = await prisma.tavilyApiKey.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Key not found" }, { status: 404 });
    }

    const data = {};
    if (label !== undefined) data.label = label;
    if (key && typeof key === "string" && key.trim().length > 0) {
      data.keyEnc = encrypt(key.trim());
    }
    if (isActive === true) {
      // Deactivate all others, then activate this one
      await prisma.tavilyApiKey.updateMany({ data: { isActive: false } });
      data.isActive = true;
    } else if (isActive === false) {
      data.isActive = false;
    }

    const updated = await prisma.tavilyApiKey.update({ where: { id }, data });

    let maskedKey = "****";
    try {
      maskedKey = maskKey(decrypt(updated.keyEnc));
    } catch {
      maskedKey = "****";
    }

    return NextResponse.json({
      id: updated.id,
      label: updated.label,
      maskedKey,
      isActive: updated.isActive,
      updatedAt: updated.updatedAt,
    });
  } catch (err) {
    console.error("[tavily-keys PUT]", err);
    return NextResponse.json({ error: "Failed to update key" }, { status: 500 });
  }
}

// DELETE — remove a key
export async function DELETE(req) {
  try {
    const body = await req.json();
    const { id } = body;
    if (!id) {
      return NextResponse.json({ error: "Key ID is required" }, { status: 400 });
    }
    await prisma.tavilyApiKey.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[tavily-keys DELETE]", err);
    return NextResponse.json({ error: "Failed to delete key" }, { status: 500 });
  }
}

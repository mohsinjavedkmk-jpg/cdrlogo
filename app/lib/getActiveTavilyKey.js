// lib/getActiveTavilyKey.js
import { prisma } from "./prisma";
import { decrypt } from "./crypto";

export async function getActiveTavilyKey() {
  const active = await prisma.tavilyApiKey.findFirst({
    where: { isActive: true },
    select: { keyEnc: true },
  });
  if (!active) return null;
  try {
    return decrypt(active.keyEnc);
  } catch {
    return null;
  }
}

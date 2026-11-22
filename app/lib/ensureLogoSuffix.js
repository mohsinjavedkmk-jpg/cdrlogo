// Shared helper: ensure "Logo" is in the name if missing (display only, no DB change)
export function ensureLogoSuffix(name) {
  if (!name) return name;
  return /\blogo\b/i.test(name) ? name : `${name} Logo`;
}

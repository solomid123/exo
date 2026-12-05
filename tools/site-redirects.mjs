import { readFile } from "node:fs/promises";

// Only exact, same-site 301s are mirrored in dev; wildcard rules remain Cloudflare's responsibility.
export async function readPermanentRedirects(file) {
  const redirects = new Map();
  for (const line of (await readFile(file, "utf8")).split(/\r?\n/)) {
    const rule = /^\s*(\/[\w./-]+)\s+(\/[\w/-]+)\s+301\s*$/.exec(line);
    if (!rule || rule[1].startsWith("//") || rule[2].startsWith("//")) continue;
    if (!redirects.has(rule[1])) redirects.set(rule[1], rule[2]);
  }
  return redirects;
}

import { brandLogoAttributes, brandLogoFile } from "./brand-logo.mjs";
import { headerMarkup, footerMarkup } from "./site-shell.mjs";

const origin = "https://www.exomaintenance.fr";
const mounts = { header: '<div data-site-header></div>', footer: '<div data-site-footer></div>' };

// Only touch actual start tags. Keep comments, raw text, quoted attributes and all page copy intact.
const tags = /<!--[\s\S]*?-->|<(script|style|textarea|title)(?=[\s/>])(?:[^>"']|"[^"]*"|'[^']*')*>[\s\S]*?<\/\1\s*>|<([a-z][\w:-]*)(?=[\s/>])(?:[^>"']|"[^"]*"|'[^']*')*>/gi;
const attrs = /(\s+)([^\s"'=<>`/]+)(?:(\s*=\s*)("[^"]*"|'[^']*'|[^\s"'=<>`]+))?/g;
const unpack = value => /^["']/.test(value) ? value.slice(1, -1) : value;
const pathFor = filename => filename === "index.html" ? "/" : "/" + filename.slice(0, -5);

export function pageRenderer(filenames, year = new Date().getUTCFullYear()) {
  const aliases = new Map();
  for (const file of filenames.filter(name => name.endsWith(".html"))) {
    const path = pathFor(file);
    aliases.set("/" + file, path);
    aliases.set(path, path);
  }
  function canonicalHref(raw, current) {
    const boundary = raw.search(/[?#]/);
    const path = boundary < 0 ? raw : raw.slice(0, boundary);
    if (!path) return raw; // In-page fragments and query-only links stay as authored.
    let target;
    try { target = new URL(path, origin + current); } catch { return raw; }
    const clean = target.origin === origin && aliases.get(target.pathname);
    return clean ? clean + (boundary < 0 ? "" : raw.slice(boundary)) : raw;
  }
  return function render(filename, html) {
    if (filename === "404.html") return html;
    const current = pathFor(filename);
    let mainId;
    const result = html.replace(tags, (tag, raw, name) => {
      switch (name?.toLowerCase()) {
        case "head":
          return `${tag}\n    <link rel="icon" type="image/png" href="/${brandLogoFile}">`;
        case "a":
          return tag.replace(attrs, (attr, space, key, eq, value) => {
            if (key.toLowerCase() !== "href" || !value) return attr;
            const before = unpack(value), after = canonicalHref(before, current);
            return before === after ? attr : `${space}${key}${eq}"${after.replaceAll('"', '&quot;')}"`;
          });
        case "img":
          return tag.replace(attrs, (attr, space, key, eq, value) =>
            key.toLowerCase() === "data-brand-logo" && value === undefined ? space + brandLogoAttributes : attr);
        case "main": {
          if (mainId !== undefined) throw new Error(`${filename}: multiple main landmarks`);
          const id = [...tag.matchAll(attrs)].find(m => m[2].toLowerCase() === "id");
          mainId = id?.[4] && unpack(id[4]);
          if (mainId) return tag;
          if (id) throw new Error(`${filename}: empty main id`);
          mainId = "contenu";
          return tag.replace(/^<main/i, '<main id="contenu"');
        }
        default: return tag;
      }
    });
    if (!mainId || Object.values(mounts).some(marker => result.split(marker).length !== 2)) {
      throw new Error(`${filename}: expected one main and one empty header/footer mount`);
    }
    return result
      .replace(mounts.header, () => `<div data-site-header>${headerMarkup(current, mainId.replaceAll('"', '&quot;'))}</div>`)
      .replace(mounts.footer, () => `<div data-site-footer>${footerMarkup(year)}</div>`);
  };
}

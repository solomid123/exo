import { createServer } from "node:http";
import { createReadStream } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import { brandLogoFile, readBrandLogo } from "./tools/brand-logo.mjs";
import { pageRenderer } from "./tools/render-page.mjs";
import { readPermanentRedirects } from "./tools/site-redirects.mjs";
import { media, vendor } from "./tools/vendor-etudes.mjs";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL(".", import.meta.url));
const redirects = await readPermanentRedirects(join(root, "_redirects"));
const renderPage = pageRenderer((await readdir(root)).filter(name => !redirects.has(`/${name}`)));
const brandLogo = await readBrandLogo();
const caseImages = new Set(media.map(image => `assets/etudes/${image.file}`));
let caseImagesReady;
const host = "127.0.0.1";
const port = Number(process.env.PORT || 5173);
const mime = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".mp4": "video/mp4",
  ".txt": "text/plain; charset=utf-8"
};
const entryAssets = new Set([
  "styles.css", "home.css", "interior.css", "etudes.css", "site-shell.css", "hero-slider.css",
  "script.js", "showcase.js", "hero-slider.js", "0825-copy.mp4"
]);

function fileHeaders(filename, size) {
  return {
    "Content-Type": mime[extname(filename).toLowerCase()],
    "Content-Length": size,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  };
}

function publicPath(pathname) {
  if (pathname === "/") return "index.html";
  const relative = pathname.slice(1);
  if (/^[\w-]+$/.test(relative)) return relative + ".html";
  if (/^[\w-]+\.html$/.test(relative) || entryAssets.has(relative)) return relative;
  if (/^assets\/fonts\/[\w-]+\.woff2$/.test(relative) || relative === "assets/design/interior-motion.js") return relative;
  if (relative === "assets/video/Adobe Express - maintenance-atelier (2).mp4" || /^assets\/(?:industrial|video)\/[\w-]+\.mp4$/.test(relative)) return relative;
  if (/^assets\/(?:[\w-]+\/)*[\w -]+\.(?:webp|png|jpe?g|svg|txt)$/i.test(relative)) return relative;
  return null;
}

function byteRange(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!match || (!match[1] && !match[2])) return null;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  return start <= end && start < size ? { start, end } : null;
}

const server = createServer(async (request, response) => {
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { Allow: "GET, HEAD" }).end();
    return;
  }
  let filename;
  try {
    const url = new URL(request.url, "http://localhost");
    const path = decodeURIComponent(url.pathname);
    const redirect = redirects.get(path);
    if (redirect) {
      response.writeHead(301, { Location: redirect + url.search }).end();
      return;
    }
    filename = publicPath(path);
  } catch {
    response.writeHead(400).end();
    return;
  }
  try {
    if (!filename) throw new Error("Unknown page");
    if (filename === brandLogoFile) {
      response.writeHead(200, fileHeaders(filename, brandLogo.length)).end(request.method === "HEAD" ? undefined : brandLogo);
      return;
    }
    let path = join(root, filename);
    if (caseImages.has(filename)) {
      caseImagesReady ??= vendor({ root, cache: process.env.EXO_MEDIA_CACHE }).catch(error => {
        caseImagesReady = undefined;
        throw error;
      });
      try { await caseImagesReady; } catch {
        response.writeHead(503, { "Cache-Control": "no-store" }).end("Illustrations indisponibles");
        return;
      }
      path = join(root, "dist", filename);
    }
    const file = await stat(path);
    if (!file.isFile()) throw new Error("Unknown page");
    const headers = fileHeaders(filename, file.size);
    if (filename.endsWith(".html")) {
      const page = renderPage(filename, await readFile(path, "utf8"));
      headers["Content-Length"] = Buffer.byteLength(page);
      response.writeHead(200, headers).end(request.method === "HEAD" ? undefined : page);
      return;
    }
    let range;
    if (headers["Content-Type"] === "video/mp4") {
      headers["Accept-Ranges"] = "bytes";
      if (request.headers.range) {
        range = byteRange(request.headers.range, file.size);
        if (!range) {
          response.writeHead(416, { "Content-Range": `bytes */${file.size}` }).end();
          return;
        }
        headers["Content-Range"] = `bytes ${range.start}-${range.end}/${file.size}`;
        headers["Content-Length"] = range.end - range.start + 1;
      }
    }
    response.writeHead(range ? 206 : 200, headers);
    if (request.method === "HEAD") {
      response.end();
    } else {
      const stream = createReadStream(path, range);
      stream.on("error", () => response.destroy());
      response.on("close", () => stream.destroy());
      stream.pipe(response);
    }
  } catch {
    response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("Page introuvable");
  }
});

server.on("error", (error) => {
  console.error(error.message);
  process.exitCode = 1;
});
server.listen(port, host, () => {
  console.log(`ExoMaintenance  http://${host}:${port}/`);
});

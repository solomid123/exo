import assert from "node:assert/strict";
import test from "node:test";
import { brandLogoFile, readBrandLogo } from "../tools/brand-logo.mjs";
import { pageRenderer } from "../tools/render-page.mjs";

const render = pageRenderer(["index.html", "about.html", "404.html"], 2026);
const source = body => `<head></head><div data-site-header></div><main id="content">${body}</main><div data-site-footer></div>`;
const article = html => html.match(/<main id="content">([\s\S]*?)<\/main>/)[1];

test("rewrite only internal page paths, keeping the complete original query/fragment", () => {
  const body = `<A title="x > y" data-href="index.html" HREF='./about.html?q=1&amp;p=2#team'>A</A><a href=index.html>B</a><a href="https://www.exomaintenance.fr/about.html?#">C</a>`;
  assert.equal(article(render("index.html", source(body))), `<A title="x > y" data-href="index.html" HREF="/about?q=1&amp;p=2#team">A</A><a href="/">B</a><a href="/about?#">C</a>`);
});

test("leave comments, raw text, other attributes, external, asset and same-document links alone", () => {
  const body = `<!-- <a href="about.html"> -->\n<script>const a = '<a href="about.html">';</script><div title='<a href="about.html">'></div><a title='href="about.html"' href="?page=2#x">query</a><a href="#équipe">section</a><a href="https://example.org/about.html?q#x">offsite</a><a href="//cdn.example.org/index.html">cdn</a><a href="mailto:test@example.org">mail</a><a href="assets/download.pdf">file</a>`;
  assert.equal(article(render("about.html", source(body))), body);
});

test("render once, keep the skip target, and leave the standalone 404 alone", () => {
  const result = render("about.html", source("Bienvenue"));
  assert.match(result, /class="skip-content" href="#content"/);
  assert.match(result, /class="mast-link current" href="\/about" aria-current="page"/);
  assert.throws(() => render("about.html", result), /mount/);
  assert.throws(() => render("about.html", "<main></main>"), /mount/);
  assert.equal(render("404.html", "Not found\n"), "Not found\n");
});

test("render the hero logo using the shell artwork and intrinsic dimensions", async () => {
  const heading = '<h1 id="home-title">Bienvenue chez <img class="hs-intro-logo" data-brand-logo alt="ExoMaintenance"></h1>';
  const otherImage = '<img src="test.png" alt="data-brand-logo">';
  const page = render("index.html", source(heading + otherImage));
  const logo = await readBrandLogo();
  const attributes = `src="/${brandLogoFile}" width="${logo.readUInt32BE(16)}" height="${logo.readUInt32BE(20)}"`;
  assert.equal(article(page), heading.replace("data-brand-logo", attributes) + otherImage);
  assert.equal(page.split(attributes).length - 1, 3);
  assert.match(page, /<head>\s+<link rel="icon" type="image\/png" href="\/assets\/design\/exomaintenance-[a-f0-9]{8}\.png"><\/head>/);
  assert.ok(page.includes(`href="/${brandLogoFile}"`));
});

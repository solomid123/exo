import assert from "node:assert/strict";
import test from "node:test";
import { pageRenderer } from "../tools/render-page.mjs";

const render = pageRenderer(["index.html", "about.html", "404.html"], 2026);
const source = body => `<div data-site-header></div><main id="content">${body}</main><div data-site-footer></div>`;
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

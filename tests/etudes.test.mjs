import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const root = new URL('../', import.meta.url);
const read = path => readFile(new URL(path, root), 'utf8');
const html = await read('projects.html');
const sitemap = await read('sitemap.xml');
const origin = 'https://www.exomaintenance.fr';
const ids = ['fea', 'cad', 'shm', 'torque', 'resin', 'ml', 'sigma'];
const exhibits = [...html.matchAll(/<article class="case-study" id="etude-(\w+)"[^>]*>([\s\S]*?)<\/article>/g)];

test('seven static controls select labelled cases; both maintenance projects remain accessible', () => {
  assert.deepEqual(exhibits.map(([, id]) => id), ids);
  const controls = [...html.matchAll(/<input\b[^>]*\bname="choix-etude"[^>]*>/g)].map(([tag]) => tag);
  assert.equal(controls.length, ids.length);
  assert.equal(controls.filter(tag => /\bchecked\b/.test(tag)).length, 1);
  for (const id of ids) {
    assert.ok(controls.some(tag => tag.includes('type="radio"') && tag.includes(`id="choix-${id}"`) && tag.includes(`aria-controls="etude-${id}"`)));
    assert.ok(html.includes(`for="choix-${id}"`));
  }
  for (const id of ['reprise', 'plan-maintenance']) assert.match(html, new RegExp(`href="projet-${id}.html"`));
});

test('every exhibit leads to its own indexable French case and same-origin illustration', async () => {
  const pages = new Set(), titles = new Set(), descriptions = new Set();
  for (const [, id, exhibit] of exhibits) {
    const links = [...exhibit.matchAll(/<a\b[^>]* href="([^"]+)"/g)];
    assert.equal(links.length, 1, id);
    const path = links[0][1], picture = `/assets/etudes/${id}.webp`;
    assert.match(path, /^\/projet-[a-z0-9-]+$/);
    assert.ok(exhibit.includes(`src="${picture}"`) && exhibit.includes('src="/assets/etudes/ecran-cristal.svg"'));
    const page = await read(`${path.slice(1)}.html`);
    const title = page.match(/<title>([^<]+)<\/title>/)?.[1];
    const description = page.match(/name="description" content="([^"]+)"/)?.[1];
    assert.ok(title && description && page.includes('<html lang="fr">'));
    assert.ok(page.includes(`rel="canonical" href="${origin}${path}"`) && sitemap.includes(`<loc>${origin}${path}</loc>`));
    assert.ok(page.includes(`property="og:url" content="${origin}${path}"`) && page.includes(`property="og:image" content="${origin}${picture}"`));
    assert.ok(page.includes(`src="${picture}"`) && page.includes('href="/projects"') && page.includes('href="/contact"'));
    for (const m of page.matchAll(/\b(?:src|href|content)="([^"\s]+)"/g)) {
      if (/^(https?:)?\/\//i.test(m[1])) assert.equal(new URL(m[1], origin).origin, origin);
    }
    assert.doesNotMatch(page, /http-equiv=["']refresh\b|\bnoindex\b/i);
    assert.equal((page.match(/<h1>/g) || []).length, 1);
    assert.ok((page.match(/<section><h2>/g) || []).length >= 3);
    pages.add(path); titles.add(title); descriptions.add(description);
  }
  for (const unique of [pages, titles, descriptions]) assert.equal(unique.size, ids.length);
});

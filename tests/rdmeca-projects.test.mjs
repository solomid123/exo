import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const root = new URL('../', import.meta.url);
const html = await readFile(new URL('projects.html', root), 'utf8');
const ids = ['cad', 'fea', 'ml', 'resin', 'shm', 'sigma', 'torque'];
const source = 'https://raw.githubusercontent.com/solomid123/rdmeca/c7d38e083bdf49e8c0aa4209cba322d0fec1314f/public/assets/';
const articles = [...html.matchAll(/<article\b[^>]*\bid="etude-(\w+)"[^>]*>([\s\S]*?)<\/article>/g)];

test('seven static studies have labelled native controls and one initial selection', () => {
  assert.deepEqual(articles.map(([, id]) => id).sort(), ids);
  const controls = [...html.matchAll(/<input\b[^>]*\bname="etude-rdmeca"[^>]*>/g)].map(([tag]) => tag);
  assert.equal(controls.length, ids.length);
  assert.equal(controls.filter(tag => /\bchecked\b/.test(tag)).length, 1);
  for (const id of ids) {
    assert.ok(controls.some(tag => tag.includes('type="radio"') && tag.includes(`id="choix-${id}"`) && tag.includes(`aria-controls="etude-${id}"`)));
    assert.ok(html.includes(`for="choix-${id}"`));
  }
  assert.ok(html.includes('href="projet-reprise.html"'));
  assert.ok(html.includes('href="projet-plan-maintenance.html"'));
});

test('every study credits RDMeca, links to its full original and displays real art', async () => {
  const studyLinks = new Set();
  for (const [, id, body] of articles) {
    const picture = `project-${id}${id === 'sigma' ? '' : '-collage'}.webp`;
    assert.ok(body.includes('Projets présentés par RDMeca'));
    assert.ok(body.includes(`href="${source}${picture}"`));
    const link = body.match(/href="(https:\/\/rdmeca\.com\/portfolio\/[a-z0-9-]+\/)"/);
    assert.ok(link, id); studyLinks.add(link[1]);
    const art = body.match(/<img class="rd-art" src="([^"]+)" alt="([^"]+)"/);
    assert.ok(art, `missing artwork or description: ${id}`);
    if (art[1] === `${source}${picture}`) continue;
    assert.ok(art[1].startsWith('assets/projects/rdmeca/'), id);
    assert.ok((await readFile(new URL(art[1], root))).length > 0);
  }
  assert.equal(studyLinks.size, ids.length);
});

import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { access, mkdir, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { download, media, vendor, verify } from '../tools/vendor-etudes.mjs';

// A locally generated 1×1 lossless WebP, for protocol tests only; never used by the build.
const pixel = Buffer.from('UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=', 'base64');
const example = { ...media[0], size: 38, hash: '9652d2750366b504aa7473b3069624cd7816d6a9' };
const cache = process.env.EXO_MEDIA_CACHE;
const noRequest = () => { throw new Error('test attempted a network request'); };

async function project(t) {
  const root = join(process.cwd(), `.etudes-test-${randomUUID()}`);
  await mkdir(root);
  t.after(() => rm(root, { force: true, recursive: true }));
  return root;
}

test('seven output names are fixed and neutral', () => {
  assert.deepEqual(media.map(row => row.file), ['cad', 'fea', 'shm', 'torque', 'resin', 'ml', 'sigma'].map(id => `${id}.webp`));
  for (const row of media) {
    assert.match(row.hash, /^[0-9a-f]{40}$/);
    assert.ok(row.size > 0 && row.size <= 2004794);
  }
});

test('verifier checks size, RIFF length, WebP magic/type and exact Git identity', () => {
  assert.deepEqual(verify(example, pixel), pixel);
  assert.throws(() => verify(example, pixel.subarray(1)), /byte count/);
  for (const i of [0, 4, 8, 12]) {
    const bad = Buffer.from(pixel); bad[i] ^= 1;
    assert.throws(() => verify(example, bad), /WebP/);
  }
  const bad = Buffer.from(pixel); bad[30] ^= 1;
  assert.throws(() => verify(example, bad), /Git blob mismatch/);
});

test('anonymous immutable download; redirects refused and total lifetime bounded', async () => {
  const result = await download(example, async (url, options) => {
    assert.match(url, /^https:\/\/raw\.githubusercontent\.com\/solomid123\/rdmeca\/c7d38e083bdf49e8c0aa4209cba322d0fec1314f\/public\/assets\/project-cad-collage\.webp$/);
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'error');
    assert.ok(options.signal instanceof AbortSignal);
    assert.deepEqual(Object.keys(options.headers).sort(), ['Accept', 'Accept-Encoding']);
    return new Response(pixel, { headers: { 'Content-Length': String(pixel.length) } });
  });
  assert.deepEqual(result, pixel);
});

test('reject redirects, HTTP errors, encoded, short and oversized bodies and transport errors', async () => {
  for (const options of [{ status: 302 }, { status: 404 }, { headers: { 'Content-Length': '39' } }, { headers: { 'Content-Encoding': 'gzip' } }]) {
    await assert.rejects(download(example, async () => new Response(pixel, options)), /unexpected HTTP/);
  }
  await assert.rejects(download(example, async () => new Response(Buffer.alloc(39))), /too large/);
  await assert.rejects(download(example, async () => new Response(pixel.subarray(1))), /byte count/);
  await assert.rejects(download(example, async () => new Response(Buffer.alloc(38))), /invalid WebP/);
  await assert.rejects(download(example, async () => { throw Error('private transport detail'); }), { message: 'cad: download failed or timed out' });
});

test('missing or corrupt sources fail closed: no remote substitution, no media written', async (t) => {
  const root = await project(t);
  await assert.rejects(vendor({ root, verifyOnly: true, request: noRequest }), /cad: missing from dist/);
  await assert.rejects(vendor({ root, offline: true, request: noRequest }), /cad: original unavailable offline/);
  let requests = 0;
  await assert.rejects(vendor({ root, request: async () => { requests++; return new Response('fail', {status: 404}); } }), /unexpected HTTP/);
  assert.equal(requests, 1);
  const fake = Buffer.alloc(media[0].size); pixel.copy(fake); fake.writeUInt32LE(fake.length - 8, 4);
  await writeFile(join(root, media[0].original), fake);
  await assert.rejects(vendor({ root, cache: root, request: noRequest }), /cad: Git blob mismatch/);
  await assert.rejects(access(join(root, 'dist')), { code: 'ENOENT' });
});

test('reject symlinked output directories where supported', async (t) => {
  const root = await project(t);
  try { await symlink(root, join(root, 'dist')); }
  catch (error) {
    if (['EIO', 'EPERM', 'ENOTSUP'].includes(error.code)) { t.skip('workspace cannot create symlinks'); return; }
    throw error;
  }
  await assert.rejects(vendor({ root, offline: true }), /Invalid media output directory/);
});

test('reject non-directory output and unknown published filenames', async (t) => {
  const root = await project(t);
  const output = join(root, 'dist');
  await writeFile(output, '');
  await assert.rejects(vendor({ root, offline: true }), /Invalid media output directory/);
  await rm(output);
  const dir = join(output, 'assets', 'etudes');
  await mkdir(dir, { recursive: true });
  const frame = join(dir, 'ecran-cristal.svg');
  await writeFile(frame, '<svg/>');
  await assert.rejects(vendor({ root, verifyOnly: true, request: noRequest }), /cad: missing from dist/);
  assert.equal(await readFile(frame, 'utf8'), '<svg/>');
  await writeFile(join(dir, 'unexpected.html'), '');
  await assert.rejects(vendor({ root, verifyOnly: true }), /Unexpected file/);
});

test('authenticate original bytes in optional local cache via verifier and HTTP reader', { skip: !cache }, async (t) => {
  const seen = [];
  for (const image of media) {
    let bytes;
    try { bytes = await readFile(join(cache, image.original)); }
    catch (error) { if (error.code === 'ENOENT') continue; throw error; }
    verify(image, bytes);
    assert.deepEqual(await download(image, async () => new Response(bytes)), bytes);
    seen.push(image.id);
  }
  assert.ok(seen.length, 'cache contains no originals');
  t.diagnostic(`Verified real originals: ${seen.join(', ')}`);
});

test('complete local cache installs and re-verifies seven byte-identical same-origin files', { skip: !cache }, async (t) => {
  for (const image of media) {
    try { await access(join(cache, image.original)); }
    catch (error) { if (error.code === 'ENOENT') { t.skip('complete seven-original cache unavailable'); return; } throw error; }
  }
  const root = await project(t);
  await vendor({ root, cache, offline: true, request: noRequest });
  const dir = join(root, 'dist', 'assets', 'etudes');
  assert.deepEqual((await readdir(dir)).sort(), media.map(row => row.file).sort());
  for (const image of media) assert.deepEqual(await readFile(join(dir, image.file)), await readFile(join(cache, image.original)));
  await vendor({ root, verifyOnly: true, request: noRequest });
});

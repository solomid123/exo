// Build tool only. Never copy tools/ into the published directory.
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, mkdir, open, readdir, unlink } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const base = 'https://raw.githubusercontent.com/solomid123/rdmeca/c7d38e083bdf49e8c0aa4209cba322d0fec1314f/public/assets/';
export const media = Object.freeze([
  ['cad', 2004794, '901a8cdb1f1e13bc0d531d495974b2311a4723db'],
  ['fea', 1031586, '03074f18ec3c1a676df59295d9f4baaa8391445b'],
  ['shm', 1191864, '05a6ec544fb1a7a09f55e6f076b9bf0cd73c8047'],
  ['torque', 857150, 'efbc8824bc7c0f4483b6089b1b98b6a6ffb3ab4d'],
  ['resin', 688142, '1ee8d953c6fe9f3f51fff140704b7ff1520ff444'],
  ['ml', 1598466, 'b74c29ce6304637cbe75078815ba0a070eb399a3'],
  ['sigma', 39230, '902281e376d159e0d7933e2fc8a5533c4eb9f024'],
].map(([id, size, hash]) => Object.freeze({ id, size, hash,
  file: `${id}.webp`, original: `project-${id}${id === 'sigma' ? '' : '-collage'}.webp` })));

class MediaError extends Error {}

export function verify(image, bytes) {
  if (bytes.length !== image.size) throw new MediaError(`${image.id}: wrong byte count`);
  if (bytes.length < 20 || bytes.toString('latin1', 0, 4) !== 'RIFF' ||
      bytes.toString('latin1', 8, 12) !== 'WEBP' || bytes.readUInt32LE(4) !== bytes.length - 8 ||
      !['VP8 ', 'VP8L', 'VP8X'].includes(bytes.toString('latin1', 12, 16))) {
    throw new MediaError(`${image.id}: invalid WebP container`);
  }
  const hash = createHash('sha1').update(`blob ${image.size}\0`).update(bytes).digest('hex');
  if (hash !== image.hash) throw new MediaError(`${image.id}: Git blob mismatch`);
  return bytes;
}

async function collect(image, stream) {
  const buffer = Buffer.alloc(image.size);
  let used = 0;
  for await (const chunk of stream) {
    if (chunk.length > buffer.length - used) throw new MediaError(`${image.id}: payload too large`);
    buffer.set(chunk, used);
    used += chunk.length;
  }
  return verify(image, buffer.subarray(0, used));
}

async function local(image, path) {
  let file;
  try { file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size !== image.size) throw new MediaError(`${image.id}: invalid local original`);
    return await collect(image, file.createReadStream({ autoClose: false }));
  } finally { await file.close(); }
}

export async function download(image, request = fetch) {
  const signal = AbortSignal.timeout(25000);
  try {
    const response = await request(base + image.original, { redirect: 'error', credentials: 'omit', signal,
      headers: { Accept: 'image/webp', 'Accept-Encoding': 'identity' } });
    const length = response.headers.get('content-length');
    if (response.status !== 200 || response.redirected || !response.body ||
        (length !== null && length !== String(image.size)) ||
        ![null, 'identity'].includes(response.headers.get('content-encoding'))) {
      await response.body?.cancel();
      throw new MediaError(`${image.id}: unexpected HTTP response`);
    }
    return await collect(image, response.body);
  } catch (error) {
    if (error instanceof MediaError) throw error;
    throw new MediaError(`${image.id}: download failed or timed out`);
  }
}

async function outputDirectory(root, create) {
  let dir = root;
  for (const part of ['dist', 'assets', 'etudes']) {
    dir = join(dir, part);
    if (create) {
      try { await mkdir(dir); } catch (error) { if (error.code !== 'EEXIST') throw error; }
    }
    try {
      if (!(await lstat(dir)).isDirectory()) throw new MediaError('Invalid media output directory');
    } catch (error) { if (!create && error.code === 'ENOENT') return null; throw error; }
  }
  return dir;
}

export async function vendor({ root = process.cwd(), cache, offline = false, verifyOnly = false, request } = {}) {
  const existing = await outputDirectory(root, false);
  if (existing && (await readdir(existing, { withFileTypes: true })).some(entry =>
    !entry.isFile() || (entry.name !== 'ecran-cristal.svg' && !media.some(image => image.file === entry.name)))) {
    throw new MediaError('Unexpected file in media output directory');
  }
  const pending = [];
  for (const image of media) {
    if (existing && await local(image, join(existing, image.file))) continue;
    if (verifyOnly) throw new MediaError(`${image.id}: missing from dist`);
    // EXO-owned canonical files are preferred; a private offline cache uses original filenames.
    let bytes = await local(image, join(root, 'assets', 'etudes', image.file));
    if (!bytes && cache) bytes = await local(image, join(cache, image.original));
    if (!bytes && offline) throw new MediaError(`${image.id}: original unavailable offline`);
    pending.push([image.file, bytes || await download(image, request)]);
  }
  if (!pending.length) return;
  // No network or verification error can leave a partly installed set.
  const dir = await outputDirectory(root, true);
  const created = [];
  try {
    for (const [file, bytes] of pending) {
      const target = join(dir, file);
      const handle = await open(target, 'wx', 0o644);
      created.push(target);
      try { await handle.writeFile(bytes); } finally { await handle.close(); }
    }
  } catch (error) {
    await Promise.all(created.map(target => unlink(target).catch(() => {})));
    throw error;
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const args = process.argv.slice(2);
    if (args.some(arg => !['--offline', '--verify-only'].includes(arg))) {
      throw new MediaError('Usage: node tools/vendor-etudes.mjs [--offline | --verify-only]');
    }
    await vendor({ cache: process.env.EXO_MEDIA_CACHE, offline: args.includes('--offline'), verifyOnly: args.includes('--verify-only') });
    console.log('Verified all seven EXO study images.');
  } catch (error) {
    console.error(error instanceof MediaError ? error.message : 'Media file access failed.');
    process.exitCode = 1;
  }
}

// Release gate for the actual deploy directory, not the source tree.
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { media, vendor } from '../tools/vendor-etudes.mjs';

const obsolete = /rdm[eé]ca/i;
const textAsset = /\.(?:html?|css|js|mjs|svg|txt|xml|json|map|md|webmanifest)$/i;
let checked = 0;
async function scan(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    assert.doesNotMatch(path, obsolete, `Obsolete public path: ${path}`);
    if (entry.isDirectory()) await scan(path);
    else if (textAsset.test(entry.name) || entry.name.startsWith('_')) {
      assert.doesNotMatch(await readFile(path, 'utf8'), obsolete, `Obsolete content in ${path}`);
      checked++;
    }
  }
}
await scan('dist');
await vendor({ verifyOnly: true });
for (const image of media) {
  const data = await readFile(join('dist/assets/etudes', image.file));
  assert.doesNotMatch(data.toString('latin1'), obsolete, `Unexpected metadata in ${image.file}`);
}
console.log(`Checked public paths, ${checked} text resources and all seven original study images.`);

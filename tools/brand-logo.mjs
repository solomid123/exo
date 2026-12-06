import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

const digest = "ec85e79a69510c45a5fa70c13531243b2b27cd814c6d1de2f9c18915d45114a4";
const width = 760;
const height = 200;
export const brandLogoFile = `assets/design/exomaintenance-${digest.slice(0, 8)}.png`;
export const brandLogoAttributes = `src="/${brandLogoFile}" width="${width}" height="${height}"`;

// The source stays under tools; only the metadata-cleaned PNG is served or published.
export async function readBrandLogo() {
  const source = new URL("./assets/exomaintenance.png.b64", import.meta.url);
  const png = Buffer.from(await readFile(source, "ascii"), "base64");
  if (createHash("sha256").update(png).digest("hex") !== digest ||
      png.readUInt32BE(16) !== width || png.readUInt32BE(20) !== height) {
    throw new Error("Invalid ExoMaintenance brand PNG (checksum or dimensions)");
  }
  return png;
}

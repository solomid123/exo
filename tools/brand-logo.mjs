import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

const digest = "ac6d534f6df4cb839f37625a17dcb39faa843d80a7716db1c12c0b7cfe2d3556";
export const brandLogoFile = `assets/design/exomaintenance-${digest.slice(0, 8)}.png`;

// The source stays under tools; only the metadata-cleaned PNG is served or published.
export async function readBrandLogo() {
  const source = new URL("./assets/exomaintenance.png.b64", import.meta.url);
  const png = Buffer.from(await readFile(source, "ascii"), "base64");
  if (createHash("sha256").update(png).digest("hex") !== digest ||
      png.readUInt32BE(16) !== 760 || png.readUInt32BE(20) !== 200) {
    throw new Error("Invalid ExoMaintenance brand PNG (checksum or dimensions)");
  }
  return png;
}

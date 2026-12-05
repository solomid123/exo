import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

const digest = "c5a4b9bd1a3327b30b2b054696b90e1f59f2b118b73a6ee78f0dadad9e252b3c";
export const brandLogoFile = `assets/design/exomaintenance-${digest.slice(0, 8)}.png`;

// The source stays under tools; only the metadata-cleaned PNG is served or published.
export async function readBrandLogo() {
  const source = new URL("./assets/exomaintenance.png.b64", import.meta.url);
  const png = Buffer.from(await readFile(source, "ascii"), "base64");
  if (createHash("sha256").update(png).digest("hex") !== digest ||
      png.readUInt32BE(16) !== 448 || png.readUInt32BE(20) !== 87) {
    throw new Error("Invalid ExoMaintenance brand PNG (checksum or dimensions)");
  }
  return png;
}

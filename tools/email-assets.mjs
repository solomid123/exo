// Publishes the marketing e-mail images to dist/assets/email/ (decoded from tools/email-assets/*.b64).
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const out = join(process.argv[2] || "dist", "assets", "email");
const src = new URL("./email-assets/", import.meta.url);
await mkdir(out, { recursive: true });
for (const name of await readdir(src)) {
  if (name.endsWith(".html")) { await writeFile(join(out, name), await readFile(new URL(name, src))); continue; }
  if (!name.endsWith(".b64")) continue;
  const data = Buffer.from(await readFile(new URL(name, src), "ascii"), "base64");
  await writeFile(join(out, name.slice(0, -4)), data);
}

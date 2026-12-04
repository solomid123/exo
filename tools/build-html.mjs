import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pageRenderer } from "./render-page.mjs";

const out = process.argv[2] || "dist";
const files = (await readdir(out)).filter(name => name.endsWith(".html"));
const epoch = process.env.SOURCE_DATE_EPOCH;
const date = epoch === undefined ? new Date() : new Date(Number(epoch) * 1000);
if (Number.isNaN(date.getTime())) throw new Error("Invalid SOURCE_DATE_EPOCH");
const render = pageRenderer(files, date.getUTCFullYear());
for (const name of files.filter(name => name !== "404.html")) {
  const file = join(out, name);
  await writeFile(file, render(name, await readFile(file, "utf8")));
}

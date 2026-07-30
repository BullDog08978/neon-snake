import { cp, mkdir, rm, writeFile } from "node:fs/promises";
import { access } from "node:fs/promises";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const dist = resolve(root, "dist");
const files = ["index.html", "styles.css", "game.js", "game-engine.js"];

for (const file of files) {
  await access(resolve(root, file));
}

await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });

for (const file of files) {
  await cp(resolve(root, file), resolve(dist, file));
}

await writeFile(resolve(dist, ".nojekyll"), "");
console.log(`Built Neon Snake into ${dist}`);

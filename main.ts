// main.ts — Neon Dusk GP hand-in program (Node 22, standard library only).
// Copies game/ and screenshots/ from this repository to the output
// directory and writes /output/dossier.json with buildDossier from the
// kit's vendor/makefun-game.ts. Outside the grader, MAKEFUN_OUTPUT_DIR
// stands in for /output. The program is deterministic: two runs write
// the same bytes.

import { buildDossier } from "./vendor/makefun-game.ts";
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
const gameDir = join(repoRoot, "game");
const screenshotsDir = join(repoRoot, "screenshots");
const outGameDir = join(outputDir, "game");
const outScreenshotsDir = join(outputDir, "screenshots");
const dossierPath = join(outputDir, "dossier.json");

function callBuildDossier(output: string): string {
  const fn = buildDossier as unknown as (dir: string, caps: unknown) => unknown;
  // The vendor library takes the entry directory that CONTAINS game/ and
  // screenshots/, plus a caps object whose text_max_bytes is required
  // (163,840 UTF-8 bytes per the library's own example).
  const result = fn(output, { text_max_bytes: 163840 });
  let text: string;
  if (typeof result === "string") text = result;
  else if (result instanceof Uint8Array) text = new TextDecoder("utf-8").decode(result);
  else text = JSON.stringify(result);
  if (typeof text !== "string" || text.length === 0) {
    throw new Error("buildDossier returned an empty or non-JSON result");
  }
  JSON.parse(text); // must be valid JSON to count as a dossier
  return text;
}

// Count files and bytes under a directory, for the run summary.
function countTree(dir: string): { files: number; bytes: number } {
  let files = 0;
  let bytes = 0;
  const walk = (d: string): void => {
    for (const entry of readdirSync(d, { withFileTypes: true })) {
      const path = join(d, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.isFile()) {
        files += 1;
        bytes += statSync(path).size;
      }
    }
  };
  walk(dir);
  return { files, bytes };
}

function main(): void {
  if (!existsSync(gameDir)) throw new Error(`game/ not found at ${gameDir}`);
  if (!existsSync(screenshotsDir)) throw new Error(`screenshots/ not found at ${screenshotsDir}`);
  mkdirSync(outputDir, { recursive: true });
  // Start clean so a re-run never leaves stale files behind.
  rmSync(outGameDir, { recursive: true, force: true });
  rmSync(outScreenshotsDir, { recursive: true, force: true });
  rmSync(dossierPath, { force: true });
  cpSync(gameDir, outGameDir, { recursive: true });
  cpSync(screenshotsDir, outScreenshotsDir, { recursive: true });
  const dossier = callBuildDossier(outputDir);
  if (Buffer.byteLength(dossier, "utf8") > 1.5 * 1024 * 1024) {
    throw new Error("dossier.json would exceed the 1.5 MiB cap");
  }
  // Write the dossier exactly as buildDossier returned it: the gate
  // compares these bytes with a fresh build, so add nothing.
  writeFileSync(dossierPath, dossier, "utf8");
  // Verify the hand-in is complete before reporting success.
  if (!existsSync(join(outGameDir, "index.html"))) {
    throw new Error("game/index.html missing from output");
  }
  const gameCount = countTree(outGameDir);
  const shotCount = countTree(outScreenshotsDir);
  console.log(
    `neon-dusk-gp: game/ ${gameCount.files} files (${gameCount.bytes} bytes), ` +
    `screenshots/ ${shotCount.files} files (${shotCount.bytes} bytes), ` +
    `dossier.json ${Buffer.byteLength(dossier, "utf8")} bytes -> ${outputDir}`,
  );
}

main();

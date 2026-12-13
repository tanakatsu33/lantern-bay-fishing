// main.ts — the hand-in: copies game/ and screenshots/ from beside this file into the output directory
// (MAKEFUN_OUTPUT_DIR, or /output) and writes dossier.json there with make.fun's buildDossier.
// Node 22, standard library only: run it with `node main.ts`.

import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

const caps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function main(): number {
  mkdirSync(outDir, { recursive: true });
  for (const part of ['game', 'screenshots']) {
    const target = join(outDir, part);
    rmSync(target, { recursive: true, force: true });
    cpSync(join(here, part), target, { recursive: true });
  }
  try {
    writeFileSync(join(outDir, 'dossier.json'), buildDossier(outDir, caps));
  } catch (err) {
    if (err instanceof DossierError) {
      console.error(`dossier refused${err.limit ? ` (${err.limit})` : ''}: ${err.message}`);
      return 1;
    }
    throw err;
  }
  console.log(`handed in to ${outDir}: game/, screenshots/ and dossier.json`);
  return 0;
}

process.exitCode = main();

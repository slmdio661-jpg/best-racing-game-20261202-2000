// Duskline GP entry program: copies game/ and screenshots/ from this
// repository into the output directory and writes dossier.json with the
// kit's buildDossier, byte for byte as the scorer rebuilds it. Runs on
// Node 22 with the standard library only; deterministic, so two runs
// write identical bytes.
import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildDossier } from './vendor/makefun-game.ts';

const REPO_DIR = new URL('.', import.meta.url).pathname;
const OUT_DIR = process.env.MAKEFUN_OUTPUT_DIR || '/output';

const DOSSIER_CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
};

function copyTree(src, dest) {
  cpSync(src, dest, { recursive: true, dereference: false });
}

function main() {
  const gameSrc = join(REPO_DIR, 'game');
  const shotsSrc = join(REPO_DIR, 'screenshots');
  if (!existsSync(gameSrc)) throw new Error('game/ is missing from the repository');
  if (!existsSync(shotsSrc)) throw new Error('screenshots/ is missing from the repository');

  mkdirSync(OUT_DIR, { recursive: true });
  copyTree(gameSrc, join(OUT_DIR, 'game'));
  copyTree(shotsSrc, join(OUT_DIR, 'screenshots'));

  const dossier = buildDossier(OUT_DIR, DOSSIER_CAPS);
  writeFileSync(join(OUT_DIR, 'dossier.json'), dossier);
  console.log(`Duskline GP dossier written: ${dossier.length} bytes`);
}

main();

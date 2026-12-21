// Aurora Fjord Post — hand-in program.
// Copies the playable game and its screenshots to the output directory and
// writes the dossier the judge reads, using the kit's vendored builder.
import { cpSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = dirname(fileURLToPath(import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR || '/output';

for (const part of ['game', 'screenshots']) {
  const src = join(here, part);
  if (!existsSync(src)) throw new Error(`missing ${part}/ beside main.ts`);
  mkdirSync(join(out, part), { recursive: true });
  cpSync(src, join(out, part), { recursive: true });
}

// Caps published with this competition's kit (kit.json).
const dossier = buildDossier(here, {
  text_max_bytes: 1572864,
  screenshots: { max: 4, max_bytes: 262144 },
});
writeFileSync(join(out, 'dossier.json'), dossier);
console.log(`aurora-fjord-post: game + screenshots copied, dossier ${dossier.length} bytes -> ${out}`);

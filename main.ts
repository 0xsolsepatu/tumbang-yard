// Tumbang Yard entrypoint: hands the game in.
// Copies game/ and screenshots/ into the output directory and writes the
// dossier with the kit's buildDossier, exactly as the competition requires.
// Runs on Node 22 with the standard library only; no network, no installs.
//
// The grader hands us a fresh /output it already created: the program runs as
// an unprivileged user (65534) and /output's parent / is not writable by it,
// so the output directory itself must never be removed — only its contents
// are cleared. Removing /output itself fails with EACCES on rmdir and the run
// exits 1 before any work is done. (The starter never removes the directory;
// this entry's earlier version did, and that was the rejection.)
import { buildDossier } from './vendor/makefun-game.ts';
import { cpSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const gameDir = join(repoRoot, 'game');
const shotsDir = join(repoRoot, 'screenshots');

mkdirSync(outputDir, { recursive: true });
for (const entry of readdirSync(outputDir)) {
  rmSync(join(outputDir, entry), { recursive: true, force: true });
}
cpSync(gameDir, join(outputDir, 'game'), { recursive: true });
cpSync(shotsDir, join(outputDir, 'screenshots'), { recursive: true });

const dossier = buildDossier(outputDir, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1000,
});
writeFileSync(join(outputDir, 'dossier.json'), dossier);

console.log(`Tumbang Yard handed in: ${outputDir} (dossier ${dossier.length} bytes)`);

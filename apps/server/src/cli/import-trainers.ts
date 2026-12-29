// Imports the author's simulators, the 3D workshop and the training Windows, into content/ (STAGE14.md).
// Usage: pnpm import:trainers [folder with sources] [content folder]
import { resolve } from 'node:path';
import { importTrainers } from '../import/trainers.js';

async function main(): Promise<void> {
  const [source = 'content-src', out = 'content'] = process.argv.slice(2).filter((a) => a !== '--');
  // pnpm runs package scripts inside apps/server; resolve paths against the folder of the command.
  const base = process.env['INIT_CWD'] ?? process.cwd();
  const reports = await importTrainers({
    sourceDir: resolve(base, source),
    contentDir: resolve(base, out),
  });
  for (const r of reports)
    console.log(`${r.courseId}: ${r.lessons} lessons, ${r.screens.total} screens`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});

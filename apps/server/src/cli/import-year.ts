// Imports the author's archives of whole grades into content/ (STAGE13.md).
// Usage: pnpm import:year <folder with unpacked archives> <content folder> [course id …]
// Example: pnpm import:year data/lessons-src content 5-klass-1-chetvert
import { resolve } from 'node:path';
import { importYear } from '../import/import-year.js';

async function main(): Promise<void> {
  const args = process.argv.slice(2).filter((a) => a !== '--');
  const [source, out, ...only] = args;
  if (!source || !out) {
    console.error('Usage: pnpm import:year <unpacked archives> <content folder> [course id …]');
    process.exitCode = 1;
    return;
  }
  // pnpm runs package scripts inside apps/server; resolve paths against the folder of the command.
  const base = process.env['INIT_CWD'] ?? process.cwd();
  const reports = await importYear({
    sourceDir: resolve(base, source),
    contentDir: resolve(base, out),
    only,
    log: (line) => {
      console.log(line);
    },
  });
  const total = reports.reduce(
    (sum, r) => ({ lessons: sum.lessons + r.lessons, bytes: sum.bytes + r.totalBytes }),
    { lessons: 0, bytes: 0 },
  );
  console.log(
    `Done: ${reports.length} courses, ${total.lessons} lessons, ${(total.bytes / 1024 / 1024).toFixed(1)} MB`,
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});

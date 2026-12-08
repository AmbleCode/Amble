// Usage: node scripts/verify-prepared-grammars.mjs <checkout root> [--write]
// Verifies the restored Markdown highlight grammars against the committed inventory (always required).
// --write regenerates the inventory after a deliberate change to the pinned grammars.
import { resolve } from 'node:path';
import { verifyPreparedGrammars, writePreparedInventory } from './lib/prepared-grammars.mjs';

const root = resolve(process.argv[2] ?? '.');
if (process.argv.includes('--write')) {
  console.log(JSON.stringify({ written: writePreparedInventory(root) }));
} else {
  console.log(JSON.stringify(verifyPreparedGrammars(root, { required: true })));
}

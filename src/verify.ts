import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

// Checks every line of a history file: its hash is sha256 of its entry, and it points at the line before it.
// Prints the head hash. Usage: node src/verify.ts [data/record.jsonl]
const lines = readFileSync(process.argv[2] ?? 'data/record.jsonl', 'utf8').trim().split('\n').map(l => JSON.parse(l));
let prev = '';
lines.forEach(({ hash, entry }, i) => {
  if (createHash('sha256').update(JSON.stringify(entry)).digest('hex') !== hash) throw new Error(`line ${i + 1}: hash does not match its entry`);
  if (entry.prev !== prev) throw new Error(`line ${i + 1}: does not point at the line before it`);
  prev = hash;
});
console.log(`${lines.length} entries verify. Head ${prev}`);

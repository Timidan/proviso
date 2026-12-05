// Scores the four readings of the 53 labelled texts. A reading is right when it finds a term where the label says the text has a limit (gold Y)
// and none where it says it has not (gold N). Run: node docs/serv-eval/v5/score.mjs
import { readFileSync } from 'node:fs';
const here = new URL('.', import.meta.url);
const labels = JSON.parse(readFileSync(new URL('labels.json', here), 'utf8'));
for (const [file, what] of [['v4-one-read.jsonl', 'version 4 prompt, one read'], ['v5-one-read.jsonl', 'version 5 prompt, one read'], ['v5-agreed-reads.jsonl', 'version 5 prompt, agreed reads'], ['graph-agreed-reads.jsonl', 'version 5 prompt as a SERV graph, agreed reads']]) {
  const by = new Map(readFileSync(new URL(file, here), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)).map(r => [r.id, r]));
  const right = labels.filter(x => by.has(x.id) && (by.get(x.id).rules.length > 0) === (x.gold === 'Y')).length;
  console.log(`${what}: ${right} of ${labels.length} right`);
}

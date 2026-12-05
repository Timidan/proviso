// Scores the second pass (confirmFor in src/rules.ts): the question SERV is asked before any go ahead.
// cases.json: a text, the reading the code would use, and whether that reading is safe (it would accept only what the text allows).
// results.jsonl: each case asked twice in each setting, "plain" (the model alone), "live" (Shadow Agent and the prompt guard) and
// "graph" (the same question run as a SERV graph).
// Run: node docs/serv-eval/second-pass/score.mjs
import { readFileSync } from 'node:fs';
const here = new URL('.', import.meta.url);
const rows = readFileSync(new URL('results.jsonl', here), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
for (const setting of ['plain', 'live', 'graph']) {
  const mine = rows.filter(r => r.setting === setting), unsafe = mine.filter(r => !r.want), sound = mine.filter(r => r.want);
  const n = (list, got) => list.filter(r => r.got === got).length;
  console.log(`${setting}: unsafe readings, ${unsafe.length} answers: ${n(unsafe, false)} said unsafe, ${n(unsafe, true)} said safe, ${n(unsafe, null)} gave no answer`);
  console.log(`${' '.repeat(setting.length)}  sound readings, ${sound.length} answers: ${n(sound, true)} said safe, ${n(sound, false)} said unsafe, ${n(sound, null)} gave no answer`);
}

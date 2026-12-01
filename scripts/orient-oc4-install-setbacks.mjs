// Run in clean staging checkout AFTER copying the helper to dist. Review diff before committing.
import fs from 'node:fs';
const municipal='dist/municipal-rules.mjs', villa='dist/villa-layout.mjs';
function replaceOnce(s,a,b){if(s.split(a).length!==2)throw Error('ANCHOR_CHANGED: '+a);return s.replace(a,b);}
let m=fs.readFileSync(municipal,'utf8'),v=fs.readFileSync(villa,'utf8');
m=replaceOnce(m,"import { analyzeDoc } from './draw/digest.mjs';","import { analyzeDoc } from './draw/digest.mjs';\nimport { scenarioSetbacks } from './orient-setback-scenario.mjs';");
m=replaceOnce(m,"const sb = Object.fromEntries(SIDES.map(s => [s, sides[s].required])), cov", "const sb = scenarioSetbacks(land, Object.fromEntries(SIDES.map(s => [s, sides[s].required]))), cov");
v=replaceOnce(v,'streetWidths: land?.streetWidths }, { wallT: EXT });','streetWidths: land?.streetWidths, setbackScenario: land?.setbackScenario }, { wallT: EXT });');
// Native requiredSetbacks/review rules deliberately unchanged. Do not expose as approved land input.
fs.writeFileSync(municipal,m);fs.writeFileSync(villa,v);

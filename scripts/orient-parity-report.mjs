// node scripts/orient-parity-report.mjs <doc.json> <output.json> [--interior]
// Extracts from the emitted DXF, SVG and rendered scene (never from the source) and reports parity per element class.
// The logic lives in dist/draw/parity-report.mjs (shared with the axis gate); this script only loads, calls and writes.
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const root=path.resolve(path.dirname(new URL(import.meta.url).pathname),'..');
const load=f=>import(pathToFileURL(path.join(root,f)));
const THREE=await load('dist/vendor/three.module.js'),{parityReport}=await load('dist/draw/parity-report.mjs');
const [file,out]=process.argv.slice(2),interior=process.argv.includes('--interior');
if(!file||!out)throw Error('Expected <doc.json> <output.json>');
const report=parityReport(JSON.parse(fs.readFileSync(file,'utf8')),{THREE,interior,source:path.basename(file)});
fs.mkdirSync(path.dirname(path.resolve(out)),{recursive:true});fs.writeFileSync(out,JSON.stringify(report,null,2)+'\n');
console.log(report.overall,Object.fromEntries(Object.entries(report.classes).map(([k,v])=>[k,v.status])));

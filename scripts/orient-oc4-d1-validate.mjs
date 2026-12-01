// D1 on the ORIGINAL land (no scenario setbacks): generate natively, then validate the original programme, mandatory findings and native review. checkDoc alone is not acceptance.
import fs from 'node:fs'; import {buildBrief} from '../dist/shara/brief-engine.mjs'; import {generateVillaDesigns,checkDoc,clearVillaPools} from '../dist/villa-layout.mjs'; import {reviewDesign} from '../dist/design-review.mjs';
const out=process.argv[2], id=process.argv[3]||'n12.5x25-f1-b3', c=JSON.parse(fs.readFileSync('tests/fixtures/qa-cases.json')).cases.find(x=>x.id===id), b=buildBrief(c.text,{land:c.land});
const requirements={...b.requirements,tweaks:{...b.requirements.tweaks,engine:'legacy'}};
const sides=process.argv[4]?JSON.parse(process.argv[4]):null, land=sides?{...c.land,setbackScenario:{mode:'EXPLORATORY',sides}}:c.land; clearVillaPools(); let res,err; try{res=generateVillaDesigns({land,counts:b.counts,requirements,keep:3});}catch(e){err={code:e.code,message:e.message};}
const want={bedrooms:b.counts.bedrooms,majlis:b.counts.majlis,kitchens:b.counts.kitchens,halls:b.counts.halls,dining:b.counts.dining,baths:b.counts.baths};
const rows=(res?.designs||[]).map(d=>{const doc=d.doc,rooms=doc.labels?.length?null:null,rv=reviewDesign(doc,{land:c.land,requirements,entry:c.land.entries[0]}),f=rv.findings||[];
 const byType={};for(const z of (doc.zones||doc.rooms||[]))byType[z.type]=(byType[z.type]||0)+1;
 return {pattern:d.pattern?.slice?.(0,40)??null,concept:d.concept??null,narrowHub:!!d.narrowHub,checkDoc:checkDoc(doc).ok,roomTypes:byType,
  mandatoryNotVerified:f.filter(x=>x.severity==='mandatory'&&x.state!=='verified').map(x=>x.id+':'+x.state),mandatoryFail:f.filter(x=>x.severity==='mandatory'&&['fail','failed','violated'].includes(x.state)).map(x=>x.id),
  requestFindings:f.filter(x=>String(x.id).startsWith('request:')).map(x=>x.id+':'+x.state)};});
fs.writeFileSync(out,JSON.stringify({case:id,want,error:err||null,designs:rows,engineeringApproval:false},null,1));
console.log(JSON.stringify({err,n:rows.length,rows:rows.map(r=>({cd:r.checkDoc,types:r.roomTypes,fail:r.mandatoryFail,nv:r.mandatoryNotVerified,req:r.requestFindings}))},null,0).slice(0,2500));

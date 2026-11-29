import fs from 'node:fs';
const R='/tmp/claude-0/work/almizan/';
const V = await import(R+'dist/villa-layout.mjs'); const { buildBrief } = await import(R+'dist/shara/brief-engine.mjs');
const fx = JSON.parse(fs.readFileSync(R+'tests/fixtures/qa-cases.json','utf8'));
const res=[];
for (const c of fx.cases.filter(c=>c.land.floors===1&&!c.conflict)) {
  const b=buildBrief(c.text,{land:c.land}); const prog=V.buildProgram(b.counts,b.requirements); const need=prog.blocks.reduce((a,x)=>a+x.area,0);
  const W0=c.land.width-2.5, D0=c.land.length-5; // approx buildable box
  const row={id:c.id,need:Math.round(need),blocks:prog.blocks.length,capsOn:{ok:0,tried:0},capsOff:{ok:0,tried:0},okAreas:[],reasonsOn:{},reasonsOff:{}};
  for (let w=10; w<=W0+.01; w+=1.5) for (let d=12; d<=D0+.01; d+=1.5) {
    for (const caps of [true,false]) { globalThis.__villaDebug={}; const p=caps?prog:{...prog,caps:false}; let out=[]; try{ out=V.searchLayouts(p,w,d,{keep:3,only:'L'}); }catch{}
      const k=caps?'capsOn':'capsOff'; row[k].tried++; if(out.length){row[k].ok++; if(!caps)row.okAreas.push(Math.round(w*d/need*100)/100);} 
      for(const [r,v] of Object.entries(globalThis.__villaDebug)) if(typeof v==='number'&&!/^(s\.|b\.|f\.)/.test(r)&&r!=='searchMs'){const kk=r.replace(/:.*/,''); const m=caps?row.reasonsOn:row.reasonsOff; m[kk]=(m[kk]||0)+v;} }
  }
  row.reasonsOn=Object.entries(row.reasonsOn).sort((a,b)=>b[1]-a[1]).slice(0,4); row.reasonsOff=Object.entries(row.reasonsOff).sort((a,b)=>b[1]-a[1]).slice(0,4);
  console.log(JSON.stringify(row)); res.push(row);
}
fs.writeFileSync('/tmp/claude-0/exp1.json',JSON.stringify(res));

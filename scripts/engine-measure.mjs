// قياس المحرك الحالي (مؤشرات three نفسها) لكل مخطط × نمط. الأزمنة برمجية (llvmpipe): غير معتمدة للأداء.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
const arg=(k,d)=>{const i=process.argv.indexOf(k);return i>0?process.argv[i+1]:d}; const ROOT=path.resolve(arg('--root','dist/client')), OUT=path.resolve(arg('--out','docs/visual-baseline/before/engine.json'));
const imp=p=>import(pathToFileURL(path.resolve(p)).href);
const {generateVillaDesigns}=await imp('dist/villa-layout.mjs'); const {serialize}=await imp('dist/draw/doc.mjs'); const {STUDIO_KEY}=await imp('dist/draw/handoff.mjs'); const {chromium}=await import('playwright');
const counts={bedrooms:4,majlis:1,baths:4,kitchens:1,halls:1,dining:1};
const mime={'.html':'text/html','.mjs':'text/javascript','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.woff2':'font/woff2','.glb':'model/gltf-binary','.hdr':'application/octet-stream','.wasm':'application/wasm'};
const srv=http.createServer((q,s)=>{const f=path.resolve(ROOT,'.'+decodeURIComponent(new URL(q.url,'http://x').pathname));try{if(!f.startsWith(ROOT+path.sep))throw 0;s.setHeader('Content-Type',mime[path.extname(f)]||'application/octet-stream');s.end(fs.readFileSync(f))}catch{s.statusCode=404;s.end()}});
await new Promise(r=>srv.listen(0,'127.0.0.1',r)); const origin=`http://127.0.0.1:${srv.address().port}`;
const br=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const res=[];
for(const [id,land] of [['A',{width:20,length:20,floors:2}],['B',{width:25,length:30,floors:2}],['C',{width:15,length:30,floors:1}]]){
  const d=generateVillaDesigns({land:{...land,streets:['s'],entries:['s']},counts,requirements:{},keep:3}).designs[0], text=serialize(d.doc);
  for(const [vw,vh] of [[390,844],[1440,900]]){
    const ctx=await br.newContext({viewport:{width:vw,height:vh}}); await ctx.route('https://**/*',r=>r.abort());
    await ctx.addInitScript(([k,v])=>{localStorage.setItem(k,v);localStorage.setItem('mizan.view3d.detail.v1','full')},[STUDIO_KEY,text]);
    const p=await ctx.newPage(); const t0=Date.now(); await p.goto(origin+'/view3d.html?model=1'); await p.waitForFunction(()=>globalThis.__mizanViewer?.built?.bounds,null,{timeout:180000}); const loadMs=Date.now()-t0; await p.waitForTimeout(1200);
    const m=await p.evaluate(()=>{const v=globalThis.__mizanViewer,r=v.renderer,t=[];for(let i=0;i<10;i++){const a=performance.now();v.renderNow();t.push(performance.now()-a)}t.sort((a,b)=>a-b);
      return {stats:v.stats(),frameMedianMs:t[5],pixelRatio:r.getPixelRatio(),shadowType:r.shadowMap.type,shadowMap:v.sun?.shadow?.mapSize?.x,tone:r.toneMapping,maxTex:r.capabilities.maxTextureSize,msaa:r.getContext().getContextAttributes().antialias,programs:r.info.programs?.length}});
    res.push({layout:id,viewport:vw,loadMs,...m}); await ctx.close();}
}
await br.close(); srv.close(); fs.writeFileSync(OUT,JSON.stringify(res,null,1)); console.log(JSON.stringify(res.map(r=>({l:r.layout,v:r.viewport,load:r.loadMs,fr:+r.frameMedianMs.toFixed(0),dc:r.stats.drawCalls,tri:r.stats.triangles,tex:r.stats.textures,geo:r.stats.geometries,pr:r.pixelRatio,sh:r.shadowMap,msaa:r.msaa,prog:r.programs}))))

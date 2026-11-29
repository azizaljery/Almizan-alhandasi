import {analyzeDoc} from '../draw/digest.mjs';
import {pointInPolygon} from '../draw/geom.mjs';
import {inspectFootprint} from './footprint.mjs';

// Classify the reconstructed outline, not the candidate's label. An enclosed
// outdoor room counts as a void; open corners are cut out of the exterior outline.
export function inspectDrawingFootprint(doc){
  const ground=analyzeDoc(doc).levels[0];
  const outlines=ground.analysis.outlines.map(o=>o.polygon);
  const courts=ground.rooms.filter(r=>r.type==='courtyard').map(r=>r.space.polygon);
  if(outlines.length!==1) return {valid:false,reason:'exterior-outlines',count:outlines.length};
  const outer=outlines[0], points=[outer,...courts].flat();
  const axis=key=>[...new Set(points.map(p=>p[key]))].sort((a,b)=>a-b);
  const xs=axis('x'), ys=axis('y'), occupied=[];
  for(let j=1;j<ys.length;j++){
    const y0=ys[j-1],y1=ys[j];
    let run=null;
    for(let i=1;i<xs.length;i++){
      const x0=xs[i-1],x1=xs[i],mid={x:(x0+x1)/2,y:(y0+y1)/2};
      const inside=pointInPolygon(mid,outer,1e-9) && !courts.some(c=>pointInPolygon(mid,c,1e-9));
      if(inside){
        if(run) run.x1=x1;
        else {run={x0,x1,y0,y1};occupied.push(run);}
      } else run=null;
    }
  }
  return inspectFootprint(occupied);
}

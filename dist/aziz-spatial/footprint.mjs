// Classify a rectilinear union from occupied floor area. Coordinates are in metres.
// The search works on a 5 cm grid. Rounding here removes floating-point noise only.
const mm = n => Math.round(n * 1000) / 1000;
export function inspectFootprint(rectangles) {
  if (!rectangles.length) return { valid: false, reason: 'empty' };
  const rs = rectangles.map(r => Object.fromEntries(['x0','y0','x1','y1'].map(k => [k, mm(r[k])])));
  if (rs.some(r => !Object.values(r).every(Number.isFinite) || r.x1 <= r.x0 || r.y1 <= r.y0))
    return { valid: false, reason: 'invalid-rectangle' };
  const axis = k => [...new Set(rs.flatMap(r => [r[k+'0'], r[k+'1']]))].sort((a,b) => a-b);
  const xs = axis('x'), ys = axis('y'), gaps = [];
  let builtArea = 0;
  for (let i=1; i<xs.length; i++) for (let j=1; j<ys.length; j++) {
    const x0=xs[i-1], x1=xs[i], y0=ys[j-1], y1=ys[j];
    const cover=rs.filter(r => r.x0<=x0 && r.x1>=x1 && r.y0<=y0 && r.y1>=y1);
    if (cover.length>1) return {valid:false, reason:'overlap'};
    if (cover.length) builtArea += (x1-x0)*(y1-y0);
    else gaps.push({x0,x1,y0,y1});
  }
  // Edge-connected cells form one building. Contact at a corner is insufficient.
  const seen=new Set([0]), queue=[0];
  while(queue.length){
    const a=rs[queue.pop()];
    for(let i=0;i<rs.length;i++){
      if(seen.has(i)) continue;
      const b=rs[i];
      const vertical=(a.x1===b.x0 || b.x1===a.x0) && Math.min(a.y1,b.y1)>Math.max(a.y0,b.y0);
      const horizontal=(a.y1===b.y0 || b.y1===a.y0) && Math.min(a.x1,b.x1)>Math.max(a.x0,b.x0);
      if(vertical || horizontal){ seen.add(i); queue.push(i); }
    }
  }
  if(seen.size!==rs.length) return {valid:false,reason:'disconnected'};
  if (!gaps.length) return { valid:true, shape:'compact', builtArea };
  const v={x0:Math.min(...gaps.map(r=>r.x0)), x1:Math.max(...gaps.map(r=>r.x1)),
           y0:Math.min(...gaps.map(r=>r.y0)), y1:Math.max(...gaps.map(r=>r.y1))};
  const gapArea=(v.x1-v.x0)*(v.y1-v.y0);
  const envelope=(xs.at(-1)-xs[0])*(ys.at(-1)-ys[0]);
  if (Math.abs(envelope-builtArea-gapArea)>1e-5) return {valid:true, shape:'irregular', builtArea};
  const touchesX=Number(v.x0===xs[0])+Number(v.x1===xs.at(-1));
  const touchesY=Number(v.y0===ys[0])+Number(v.y1===ys.at(-1));
  if (touchesX===2 || touchesY===2) return {valid:false, reason:'disconnected'};
  const shape=touchesX && touchesY ? 'L' : touchesX || touchesY ? 'U' : 'courtyard';
  return {valid:true, shape, builtArea, void:v, voidArea:gapArea};
}

// Extract actual exported room boundaries. IDs only establish correspondence;
// coordinates come from DXF entities, SVG polygons and rendered floor triangles.
const num = value => Number.isFinite(Number(value)) ? Number(value) : NaN;
const key = p => p.map(v => Math.round(v * 100000)).join(',');
const attrs = text => Object.fromEntries([...text.matchAll(/([\w-]+)="([^"]*)"/g)].map(m => [m[1],m[2]]));
const clean = ring => {
  const points = ring.map(p => [...p]);
  for (let changed=true;changed && points.length>3;) {
    changed=false;
    for(let i=0;i<points.length;i++) {
      const a=points[(i+points.length-1)%points.length],b=points[i],c=points[(i+1)%points.length];
      if(Math.abs((b[0]-a[0])*(c[1]-b[1])-(b[1]-a[1])*(c[0]-b[0]))<1e-5) {points.splice(i,1);changed=true;break;}
    }
  }
  return points;
};
export function roomsFromDxf(text, level) {
  const lines=String(text).split(/\r?\n/),pairs=[];
  for(let i=0;i+1<lines.length;i+=2)pairs.push([lines[i].trim(),lines[i+1].trim()]);
  const origin=pairs.find(([c,v])=>c==='999'&&v.startsWith('MIZAN-ORIGIN '))?.[1].split(' ').slice(1).map(num);
  if(!origin || origin.length!==2 || !origin.every(Number.isFinite))throw Error('DXF_ORIGIN_UNAVAILABLE');
  const rooms=[];let entity=[];
  const finish=()=>{
    if(entity[0]?.[1]!=='LWPOLYLINE'||!entity.some(([c,v])=>c==='8'&&v==='A-AREA'))return;
    if(!(num(entity.find(([c])=>c==='70')?.[1])&1))throw Error('OPEN_DXF_ROOM');
    const id=entity.find(([c])=>c==='1000')?.[1],points=[];
    for(let i=0;i<entity.length;i++)if(entity[i][0]==='10'){
      if(entity[i+1]?.[0]!=='20')throw Error('INVALID_DXF_ROOM');
      points.push([num(entity[i][1])+origin[0],num(entity[i+1][1])+origin[1]]);
    }
    if(!id||points.length<3||points.some(p=>!p.every(Number.isFinite)))throw Error('INVALID_DXF_ROOM');
    rooms.push({id,level,rings:[clean(points)]});
  };
  for(const pair of pairs){if(pair[0]==='0'){finish();entity=[];}entity.push(pair);}finish();return rooms;
}
export function roomsFromSvg(svg) {
  // Exporter currently bakes coordinates into polygons. Refuse transformed
  // geometry rather than accidentally comparing untransformed attribute values.
  const ancestry=[];
  if(/<style\b[^>]*>[\s\S]*?\btransform\s*:/i.test(String(svg)))throw Error('SVG_TRANSFORM_NOT_SUPPORTED');
  for(const match of String(svg).matchAll(/<\/?(?:svg|g|polygon)\b[^>]*>/gi)) {
    const tag=match[0],name=tag.match(/^<\/?(\w+)/)[1].toLowerCase();
    if(tag.startsWith('</')) {if(name!=='polygon')ancestry.pop();continue;}
    const transformed=ancestry.some(Boolean)||/\btransform\s*=|\bstyle\s*=\s*["'][^"']*transform\s*:/i.test(tag);
    if(name==='polygon' && /data-room-id\s*=/.test(tag) && transformed)throw Error('SVG_TRANSFORM_NOT_SUPPORTED');
    if(name!=='polygon'&&!tag.endsWith('/>'))ancestry.push(transformed);
  }
  const root=attrs(String(svg).match(/<svg\b[^>]*>/)?.[0]||''),frame=root['data-plan-frame']?.split(',').map(num);
  if(!frame||frame.length!==3||!frame.every(Number.isFinite)||frame[2]<=0)throw Error('SVG_FRAME_UNAVAILABLE');
  return [...String(svg).matchAll(/<polygon\b[^>]*>/g)].flatMap(match=>{
    const a=attrs(match[0]);if(!a['data-room-id'])return [];
    const ring=a.points.trim().split(/\s+/).map(p=>p.split(',').map(num)).map(([x,y])=>[(x-frame[0])/frame[2],(frame[1]-y)/frame[2]]);
    if(ring.length<3||ring.some(p=>!p.every(Number.isFinite)))throw Error('INVALID_SVG_ROOM');
    return [{id:a['data-room-id'],level:root['data-level'],rings:[clean(ring)]}];
  });
}
export function roomsFromScene(scene) {
  const rooms=[];
  scene.updateMatrixWorld(true);
  scene.traverse(mesh=>{
    if(mesh.userData?.kind!=='room'||!mesh.geometry?.attributes.position)return;
    const position=mesh.geometry.attributes.position,index=mesh.geometry.index,edges=new Map(),points=new Map(),heights=[];
    const count=index?index.count:position.count;
    for(let i=0;i<count;i+=3){
      const triangle=[];
      for(let j=0;j<3;j++){
        const n=index?index.getX(i+j):i+j;
        // Floor geometry is in document/world coordinates; apply the actual matrix,
        // including any unintended renderer translation, instead of source polygons.
        const e=mesh.matrixWorld.elements,x=position.getX(n),y=position.getY(n),z=position.getZ(n);
        heights.push(e[1]*x+e[5]*y+e[9]*z+e[13]);
        const p=[e[0]*x+e[4]*y+e[8]*z+e[12],-(e[2]*x+e[6]*y+e[10]*z+e[14])],k=key(p);
        points.set(k,p);triangle.push(k);
      }
      for(let j=0;j<3;j++){const pair=[triangle[j],triangle[(j+1)%3]].sort(),k=pair.join('|');const row=edges.get(k);if(row)row.count++;else edges.set(k,{a:pair[0],b:pair[1],count:1});}
    }
    const boundary=[...edges.values()].filter(e=>e.count===1),adj=new Map();
    for(const e of boundary)for(const [a,b] of [[e.a,e.b],[e.b,e.a]]){if(!adj.has(a))adj.set(a,[]);adj.get(a).push(b);}
    if([...adj.values()].some(list=>list.length!==2))throw Error('NON_MANIFOLD_RENDERED_FLOOR');
    const remaining=new Set(adj.keys()),rings=[];
    while(remaining.size){const start=remaining.values().next().value,ring=[];let previous=null,current=start;
      do{ring.push(points.get(current));remaining.delete(current);const next=adj.get(current).find(n=>n!==previous);previous=current;current=next;if(ring.length>adj.size)throw Error('OPEN_RENDERED_FLOOR');}while(current!==start);
      rings.push(clean(ring));
    }
    rooms.push({id:mesh.userData.labelId||mesh.userData.spaceId,level:mesh.userData.levelId,rings,
      renderedElevation:{min:Math.min(...heights),max:Math.max(...heights)}});
  });return rooms;
}
function sameRing(a,b,tolerance){
  a=clean(a);b=clean(b); // a redundant collinear vertex must not make the same boundary look different
  if(a.length!==b.length)return false;
  for(let start=0;start<b.length;start++)for(const direction of [1,-1])if(a.every((p,i)=>{
    const q=b[(start+direction*i+b.length*2)%b.length];return Math.hypot(p[0]-q[0],p[1]-q[1])<=tolerance;
  }))return true;return false;
}
/** A ring that cannot be a boundary: fewer than 3 distinct points, no area, or edges that cross each other (a bow-tie has area ~0 and must not "match"). */
export function ringIssue(ring) {
  const p = clean(ring || []);
  if (!Array.isArray(ring) || p.length < 3 || p.some(q => q.length < 2 || !q.every(Number.isFinite))) return 'DEGENERATE';
  let a2 = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a2 += p[i][0] * q[1] - q[0] * p[i][1]; }
  if (Math.abs(a2) / 2 < 1e-6) return 'ZERO_AREA';
  const side = (a, b, c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) {
    if (j === i + 1 || (i === 0 && j === p.length - 1)) continue;
    const a = p[i], b = p[(i + 1) % p.length], c = p[j], d = p[(j + 1) % p.length];
    if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) return 'SELF_INTERSECTING';
  }
  return null;
};
/** `expectedRings(name, room)`: حلقات توقّع بديلة لمخرج معيّن (المجسم يقصّ فتحة بئر الدرج من أرضية الدور الأعلى بينما يرسم المسقط الغرفة كاملة)؛ تُعلن ولا تُخفى. */
export function compareRoomOutputs(outputs,{tolerance=.004,expectedRings=null}={}) {
  if(!Number.isFinite(tolerance)||tolerance<=0||tolerance>.01)throw Error('INVALID_PARITY_TOLERANCE');
  const entries=Object.entries(outputs),reference=entries[0],errors=[];
  if(entries.length<2||!reference?.[1]?.length)return {status:'UNKNOWN',errors:['NO_EXTRACTED_GEOMETRY'],scope:'ROOM_HORIZONTAL_BOUNDARIES'};
  for(const [name,rows] of entries)for(const room of rows)for(const ring of room.rings||[]){const issue=ringIssue(ring);if(issue)errors.push(name+':INVALID_RING:'+issue+':'+room.level+':'+room.id);}
  const keyed=rows=>{const map=new Map();for(const room of rows){const k=room.level+':'+room.id;if(map.has(k))errors.push('DUPLICATE:'+k);map.set(k,room);}return map;};
  const base=keyed(reference[1]);
  for(const [name,rows] of entries.slice(1)){
    const actual=keyed(rows);
    for(const [id,room] of base){const match=actual.get(id);if(!match){errors.push(name+':MISSING:'+id);continue;}
      const want=expectedRings?.(name,room)||room.rings;const used=new Set();if(want.length!==match.rings.length||want.some(ring=>{const i=match.rings.findIndex((r,i)=>!used.has(i)&&sameRing(ring,r,tolerance));if(i<0)return true;used.add(i);return false;}))errors.push(name+':GEOMETRY:'+id);
    }
    for(const id of actual.keys())if(!base.has(id))errors.push(name+':EXTRA:'+id);
  }
  return {status:errors.length?'FAIL':'MATCHED',scope:'ROOM_HORIZONTAL_BOUNDARIES',rooms:base.size,toleranceM:tolerance,errors,
    wallOpeningParity:'NOT_EVALUATED',verticalParity:'NOT_EVALUATED',engineeringApproval:false};
}

// Shared extraction helpers for other element classes (see output-elements.mjs).
export {clean as cleanRing, sameRing, num as toNumber, attrs as parseAttrs, key as pointKey};

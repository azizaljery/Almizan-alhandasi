import { analyzeDoc } from './draw/digest.mjs';
import { ROOM_TYPES } from './draw/catalog.mjs';
import { frameDistance } from './project-design-quality.mjs';

// Measured shared edges, including when one long wall borders several rooms.
function sleepAdjacency(rooms) {
  const byEdge = new Map();
  for (const room of rooms) for (const edge of room.edges) {
    if (!byEdge.has(edge.edgeId)) byEdge.set(edge.edgeId, []);
    byEdge.get(edge.edgeId).push({room, length: edge.length});
  }
  const pairs = new Map();
  for (const contacts of byEdge.values()) {
    const sleep = contacts.find(x => ['bedroom','master'].includes(x.room.type));
    const active = contacts.find(x => ['kitchen','laundry','majlis','living','garage'].includes(x.room.type));
    if (!sleep || !active) continue;
    const key = JSON.stringify([sleep.room.id,active.room.id]);
    const row = pairs.get(key) ?? {sleep: sleep.room.name, adjacent: active.room.name, sharedM: 0};
    row.sharedM += sleep.length;
    pairs.set(key,row);
  }
  return [...pairs.values()].sort((a,b) => b.sharedM-a.sharedM);
}

export function levelInsights(doc, levelId = doc.levels[0]?.id) {
  const lv = analyzeDoc(doc).levels.find(l => l.level.id === levelId);
  if (!lv) throw Error('تعذر تحديد الدور');
  const enclosed = lv.rooms.filter(r => !ROOM_TYPES[r.type]?.open);
  const netM2 = enclosed.reduce((sum,r) => sum+r.area,0);
  const circulationM2 = enclosed.filter(r => ['corridor','entrance','stairs'].includes(r.type)).reduce((sum,r)=>sum+r.area,0);
  const exposure = enclosed.filter(r => ROOM_TYPES[r.type]?.habitable).map(room => {
    const sides = new Set();
    let windowM2 = 0;
    for (const op of lv.openings) {
      if (!op.window) continue;
      const side = op.sides.find(s => s.room.id === room.id && s.exterior);
      if (side) { sides.add(side.compass); windowM2 += op.area; }
    }
    return {room: room.name, id:room.id, roomM2:room.area, windowM2, directions:[...sides].sort()};
  });
  return {levelId, netM2, circulationM2, circulationShare:netM2>0?circulationM2/netM2:null,
    exposure, sleepAdjacency:sleepAdjacency(enclosed), unlabelled:lv.rooms.filter(r=>r.unlabelled).map(r=>r.id),
    duplicateLabels:lv.duplicates, orphanLabels:lv.orphanLabels.map(l=>l.id)};
}

// Minimum door transitions on this level, optionally excluding private rooms.
// Caller supplies room IDs chosen on the plan. Distances are door counts, not metres.
export function roomRoute(doc, levelId, start, finish, avoid = []) {
  const lv = analyzeDoc(doc).levels.find(l=>l.level.id===levelId);
  if (!lv || !lv.graph.has(start) || !lv.graph.has(finish)) return {status:'unmeasured'};
  const blocked = new Set(avoid);
  if (blocked.has(start) || blocked.has(finish)) return {status:'blocked'};
  const parent = new Map([[start,null]]), queue=[start];
  for (let i=0;i<queue.length;i++) {
    const id=queue[i];
    if (id===finish) {
      const rooms=[id], doors=[];
      while(parent.get(rooms.at(-1))) {
        const step=parent.get(rooms.at(-1));
        doors.push(step.via); rooms.push(step.from);
      }
      return {status:'connected', rooms:rooms.reverse(), doors:doors.reverse(), transitions:doors.length};
    }
    for(const edge of lv.graph.get(id)) if(!blocked.has(edge.to) && !parent.has(edge.to)) {
      parent.set(edge.to,{from:id,via:edge.via}); queue.push(edge.to);
    }
  }
  return {status:'blocked'};
}

// Three.js coordinates in viewer-draw: +X east, +Y up, -Z north.
// Aim at the same bounding sphere from three different angles.
export function projectViews(bounds, front, aspect, fov=42) {
  const normal={s:[0,1],n:[0,-1],e:[1,0],w:[-1,0]}[front];
  const {x0,x1,y0,y1,minY,maxY}=bounds;
  if (!normal || ![aspect,fov,x0,x1,y0,y1,minY,maxY].every(Number.isFinite) ||
      aspect<=0 || x1<=x0 || y1<=y0 || maxY<=minY) throw Error('بيانات المشهد غير مكتملة');
  const target={x:(x0+x1)/2,y:(minY+maxY)/2,z:-(y0+y1)/2};
  const radius=Math.hypot(x1-x0,y1-y0,maxY-minY)/2;
  const distance=frameDistance(radius,fov,aspect);
  const base=Math.atan2(normal[0],normal[1]);
  return [['street',0,10],['corner',32,22],['overview',-25,65]].map(([id,angle,pitch])=>{
    const yaw=base+angle*Math.PI/180, tilt=pitch*Math.PI/180;
    return {id,fov,target:{...target},near:Math.max(.01,(distance-radius)*.5),far:(distance+radius)*1.5,
      position:{x:target.x+Math.sin(yaw)*Math.cos(tilt)*distance,y:target.y+Math.sin(tilt)*distance,
      z:target.z+Math.cos(yaw)*Math.cos(tilt)*distance}};
  });
}

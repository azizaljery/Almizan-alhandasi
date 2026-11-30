import {verticalOptions} from './vertical.mjs';
// Shared wing allocation, topology verification and search accounting.
// Each occupied wing uses actual target areas. Unallocated land stays open.
import {inspectFootprint} from './footprint.mjs';
import {L_PARAMS} from './parameters.mjs';
const minimum = {majlis:3.6, dining:3, family:3.4, kitchen:2.6, suite:3.2, office:2.8, prayer:2.4};
// Mirror the two bathroom-strip orientations evaluated by Aziz. Choose a frontage
// that leaves the required sleeping dimension after the bathroom is subtracted.
function suiteFrontage(block, depth) {
  const clear = block.master ? 3.35 : 2.9;
  const bathLength = block.master ? 3.2 : 2.5;
  const closet = block.master ? 3.4 : 2.6;
  if (depth > bathLength + closet + .3 && depth - (block.master ? 2.4 : 2.1) >= clear)
    return Math.max(clear, 1.3 + bathLength * .9);
  return clear + (block.master ? 2.2 : 1.7);
}
function wing(blocks, depth, snap) {
  const runs=blocks.map(block=>{
    let width=minimum[block.kind] ?? 2.6;
    if (block.kind==='suite' && block.bath)
      width=Math.max(width, suiteFrontage(block, depth));
    return {block,width:snap(Math.max(Math.ceil((width-1e-8)*20)/20,block.area/depth))};
  });
  return {runs,length:snap(runs.reduce((sum,r)=>sum+r.width,0)),depth};
}
function place(wing,x,y,vertical,door) {
  return wing.runs.map(({block,width})=>{
    const r={x0:x,y0:y,x1:x+(vertical?wing.depth:width),y1:y+(vertical?width:wing.depth)};
    if (vertical) y=r.y1; else x=r.x1;
    return {block,r,door};
  });
}
export function searchSpatial(program,W,D,kit,{shape='L',max=12,orders=2,upperProgram=null}={}) {
  const minVoid=3.6;
  const diag={available:{width:W,depth:D},shape,attempts:0,scored:0,passed:0,returned:0,rejections:{},limits:{max,orders,frontDepth:L_PARAMS.frontDepth,armDepth:L_PARAMS.armDepth,minVoidWidth:minVoid,orientations:[0,90],maxRoomTransfers:3}, program:program.blocks.map(({id,kind,area,fixedArea})=>({id,kind,target:area,fixedArea:!!fixedArea}))};
  const reject=(category,reason,example={})=>{
    const key=category+'/'+reason, row=diag.rejections[key] ??= {count:0,example};
    row.count++;
  };
  const found=[];
  const finish=()=>{
    found.sort((a,b)=>a.focusCost-b.focusCost || a.pen-b.pen);
    const seen=new Set(), candidates=[];
    for(const c of found){
      if(seen.has(c.sig) || candidates.length>=max) continue;
      seen.add(c.sig);
      if(upperProgram){
        const cores=new Map(verticalOptions(c).map(o=>[JSON.stringify(o.stairRect),o]));
        const joints=[];
        for(const core of cores.values()){
          const upper=upperWings(upperProgram,c,kit,core.stairRect,4);
          diag.jointCoreTrials=(diag.jointCoreTrials||0)+1;
          if(upper.length) joints.push({core,upper});
        }
        if(!joints.length){reject('SEARCH_INCOMPLETE','no-supported-upper-in-core-grid',{axis:c.axis});continue;}
        c.jointOptions=joints;
      }
      candidates.push(c);
    }
    diag.returned=candidates.length;
    if(!candidates.length && diag.attempts) reject('SEARCH_INCOMPLETE','bounded-parameter-grid');
    return {candidates,diagnostics:diag};
  };
  if(!['L','U','courtyard'].includes(shape)){reject('UNSUPPORTED_TOPOLOGY',shape);return finish();}
  if(program.blocks.some(b=>b.open)){reject('IMPLEMENTATION_LIMITATION','open-block');return finish();}
  let privateRooms=program.blocks.filter(b=>b.kind==='suite' && !b.guest).sort(kit.byRank).reverse();
  if(!privateRooms.length && program.twoFloor)
    privateRooms=program.blocks.filter(b=>['kitchen','maid','office','family'].includes(b.kind)).sort(kit.byRank);
  const frontRooms=program.blocks.filter(b=>!privateRooms.includes(b)).sort(kit.byRank);
  if(!privateRooms.length || !frontRooms.length){reject('IMPLEMENTATION_LIMITATION','missing-wing-program');return finish();}
  const g=L_PARAMS.gallery;
  const rect=(id,x0,y0,x1,y1)=>({id,r:{x0,y0,x1,y1}});
  function attempt(front,back,hw,layout,rotated,bridge=null) {
    diag.attempts++;
    const y=front.depth+g, w=kit.snap(hw+front.length);
    const rear=layout==='column' ? g+back.depth : back.length + (bridge ? g : 0);
    const h=kit.snap(y+(layout==='column'?back.length:back.depth));
    const width=rotated?h:w, depth=rotated?w:h;
    if(width>W+.001 || depth>D+.001){reject('GEOMETRY_CONSTRAINT','envelope',{width,depth});return;}
    if(w-rear<minVoid-.001){reject('GEOMETRY_CONSTRAINT','open-width',{required:minVoid,available:w-rear});return;}
    const placed=place(front,hw,0,false,'y1');
    const circ=[rect('foyer',0,0,hw,L_PARAMS.foyer),rect('hall',0,L_PARAMS.foyer,hw,front.depth),rect('gallery',0,front.depth,w,y)];
    if(layout==='column'){
      circ.push(rect('gallery-arm',0,y,g,h)); placed.push(...place(back,g,y,true,'x0'));
    } else if(layout==='row') {
      placed.push(...place(back,0,y,false,'y0'));
    } else {
      const cut=layout, right=back.runs.slice(cut), rightW=right.reduce((s,r)=>s+r.width,0);
      placed.push(...place({...back,runs:back.runs.slice(0,cut)},0,y,false,'y0'));
      placed.push(...place({...back,runs:right},w-rightW,y,false,'y0'));
      if(bridge){
        const left=kit.snap(back.length-rightW), inner=left+g, edge=w-rightW;
        const roomDepth=kit.snap(bridge.area/(edge-inner));
        if(roomDepth < (minimum[bridge.kind] ?? 2.6) || back.depth-roomDepth < 3.6){
          reject('GEOMETRY_CONSTRAINT','court-and-rear-room-depth',{available:back.depth,roomDepth});return;
        }
        circ.push(rect('gallery-arm',left,y,inner,h));
        placed.push({block:bridge,r:{x0:inner,y0:h-roomDepth,x1:edge,y1:h},door:'x0'});
      }
    }
    if(rotated){
      const doorSide={x0:'y0',x1:'y1',y0:'x0',y1:'x1'};
      for(const item of [...placed,...circ]){
        const {x0,y0,x1,y1}=item.r;
        item.r={x0:y0,y0:x0,x1:y1,y1:x1};
        if(item.door) item.door=doorSide[item.door];
      }
    }
    admit(placed,circ,width,depth,hw,rear,'transverse');
  }
  function admit(placed,circ,width,depth,hw,armW,axis){
    if(program.twoFloor){
      const hall=circ.find(c=>c.id==='hall').r;
      if(hall.x1-hall.x0<3.9 || hall.y1-hall.y0<4.2){
        reject('GEOMETRY_CONSTRAINT','stair-and-landing',{hall});return;
      }
    }
    const footprint=inspectFootprint([...placed,...circ].map(p=>p.r));
    if(!footprint.valid || footprint.shape!==shape){reject('GEOMETRY_CONSTRAINT','footprint',{observed:footprint.shape||footprint.reason});return;}
    const voids=[footprint.void];
    diag.scored++;
    const raw=kit.score(placed,circ,width,depth,program,reason=>reject('GEOMETRY_CONSTRAINT',reason),voids);
    if(raw===null) return;
    const rp=kit.rulePenalty(placed,circ,width,depth,program.rules,program.entry);
    const signature=placed.map(({block,r})=>[block.id,r.x0,r.y0,r.x1,r.y1].map(v=>typeof v==='number'?kit.snap(v):v).join(':')).join(';');
    const mode=shape==='L'?'L':'court', pat=mode+'|spatial|'+signature;
    let focusCost=0;
    if(program.spatialFocus==='proportion'){
      const hall=circ.find(c=>c.id==='hall').r;
      focusCost=Math.abs(Math.log((hall.x1-hall.x0)/(hall.y1-hall.y0)));
    }
    if(program.spatialFocus==='hospitality'){
      const dining=placed.find(p=>p.block.kind==='dining')?.r;
      if(dining) for(const p of placed.filter(p=>p.block.men || p.block.kind==='kitchen')){
        focusCost+=Math.hypot((p.r.x0+p.r.x1-dining.x0-dining.x1)/2,(p.r.y0+p.r.y1-dining.y0-dining.y1)/2);
      }
    }
    const closed=shape==='courtyard';
    if(closed) circ.push({id:'court',r:footprint.void});
    found.push({mode,focusCost,placed,circ,...(closed?{court:footprint.void,courtClosed:true}:{}),raw,rp,pen:raw+rp.base+Math.min(...rp.p),wh:hw,wl:0,wr:width-hw,armW,spatial:true,axis,footprint,voids:closed?[]:voids,env:{w:width,d:depth,ox:kit.snap((W-width)/2)},pat,sig:pat});
    diag.passed++;
  }
  for(let moved=0;moved<=Math.min(3,privateRooms.length-1);moved++){
    const split=privateRooms.length-moved, remaining=privateRooms.slice(0,split);
    const arrangements=orders>1 ? [frontRooms,[...frontRooms].reverse()] : [frontRooms];
    for(const order of arrangements){
      const flexible=order.filter(b=>['majlis','kitchen','family','office','maid','dining'].includes(b.kind));
      const transfers=[[],...flexible.map(b=>[b])];
      // Move service neighbours together, preserving their order on the new wing.
      if(shape!=='courtyard') for(let i=0;i<flexible.length;i++) for(let n=2;n<=3 && i+n<=flexible.length;n++)
        transfers.push(flexible.slice(i,i+n));
      for(const movedRooms of transfers){
        const bridge=shape==='courtyard'?movedRooms[0]:null;
        if(shape==='courtyard' && (!bridge || bridge.men)) continue;
        const frontBlocks=[...order.filter(b=>!movedRooms.includes(b)),...privateRooms.slice(split)];
        if(!frontBlocks.length) continue;
        for(const depth of L_PARAMS.frontDepth){
          const front=wing(frontBlocks,depth,kit.snap);
          for(const armDepth of L_PARAMS.armDepth){
            const back=wing(bridge?remaining:[...movedRooms,...remaining],armDepth,kit.snap);
            for(const hw of L_PARAMS.hallW) for(const rotated of [false,true]){
              if(shape==='L'){
                attempt(front,back,hw,'row',rotated);
                attempt(front,back,hw,'column',rotated);
              } else for(let cut=1;cut<back.runs.length;cut++) attempt(front,back,hw,cut,rotated,bridge);
            }
          }
        }
      }
    }
  }
  if(shape==='L' && W<13 && D>W) searchLongitudinal();
  function searchLongitudinal(){
    const minRoomWidth=3.1;
    if(W+.001<minVoid+g+minRoomWidth){
      reject('GEOMETRY_CONSTRAINT','longitudinal-arm-width',{available:W,required:minVoid+g+minRoomWidth});
      return;
    }
    const [men]=frontRooms.filter(b=>b.men);
    const services=frontRooms.filter(b=>b!==men);
    const lists=[[],...services.map(b=>[b])];
    for(const reserve of [0,.2,.45,.7]){
      const width=kit.snap(Math.floor(W*20)/20-reserve);
      for(const sideWidth of [3.6,3.8,4,4.2,4.5]){
        const arm=kit.snap(width-sideWidth);
        // The arm must hold both a clear room and a separate gallery.
        if(arm-g<minRoomWidth-.001) continue;
        for(const transfer of lists){
          const side=[...(men?[men]:[]),...services.filter(b=>!transfer.includes(b))];
          const sideWing=wing(side,sideWidth,kit.snap);
          for(const groundPrivate of [privateRooms,[...privateRooms].reverse()]){
            if(!side.length) continue;
            const privateWing=wing([...transfer,...groundPrivate],arm-g,kit.snap);
            for(const hallLength of [3.9,4.2,4.5,4.9,5.3]){
              diag.attempts++;
              const y=kit.snap(L_PARAMS.foyer+hallLength);
              const depth=kit.snap(y+privateWing.length);
              if(depth>D+.001){reject('GEOMETRY_CONSTRAINT','longitudinal-envelope',{width,depth});continue;}
              if(sideWing.length<y+g || depth-sideWing.length<minVoid-.001){
                reject('GEOMETRY_CONSTRAINT','longitudinal-opening',{required:minVoid,available:depth-sideWing.length});continue;
              }
              const placed=[...place(sideWing,arm,0,true,'x0'),...place(privateWing,0,y,true,'x1')];
              const circ=[rect('foyer',0,0,arm,L_PARAMS.foyer),rect('hall',0,L_PARAMS.foyer,arm,y),rect('gallery',arm-g,y,arm,depth)];
              admit(placed,circ,width,depth,arm,arm,'longitudinal');
            }
          }
        }
      }
    }
  }
  if(!diag.attempts) reject('IMPLEMENTATION_LIMITATION','insufficient-wing-partitions');
  return finish();
}

// Allocate the upper storey from the same wing solver, registering it on the ground
// hall and subtracting the actual court from the supported area.
export function upperWings(program,ground,kit,stairRect,max=4){
  const hall=ground.circ.find(c=>c.id==='hall').r, envelope=ground.env;
  const notch=ground.footprint.void, gallery=L_PARAMS.gallery;
  if(Math.abs(hall.x0)>.001 || !stairRect) return [];
  const blocks=[...program.blocks].sort(kit.byRank), options=[];
  if(ground.axis==='longitudinal'){
    const arm=notch.x0;
    const landingStart=kit.snap(stairRect.y0-.1);
    const landingEnd=kit.snap(stairRect.y1+.2);
    const upperHall={id:'hall',r:{x0:0,y0:landingStart,x1:arm,y1:landingEnd}};
    for(const order of [blocks,[...blocks].reverse()]) for(let n=0;n<=order.length;n++){
      const side=wing(order.slice(0,n),envelope.w-arm,kit.snap);
      const rear=wing(order.slice(n),arm-gallery,kit.snap);
      const end=kit.snap(landingEnd+rear.length);
      if(landingStart+side.length>notch.y0+.001 || end>envelope.d+.001) continue;
      const placed=[...place(side,arm,landingStart,true,'x0'),...place(rear,0,landingEnd,true,'x1')];
      const circ=[upperHall];
      if(rear.length) circ.push({id:'gallery',r:{x0:arm-gallery,y0:landingEnd,x1:arm,y1:end}});
      admitUpper(placed,circ,side.length?envelope.w:arm,Math.max(landingStart+side.length,end));
    }
    return options.sort((a,b)=>a.pen-b.pen).slice(0,max);
  }
  for(const order of [blocks,[...blocks].reverse()]) for(let n=1;n<=order.length;n++){
    for(const depth of L_PARAMS.frontDepth){
      if(depth<stairRect.y1+.1) continue;
      const front=wing(order.slice(0,n),depth,kit.snap);
      // A deep supported arm can contain a sequence of suites. The previous
      // row-only upper allocator discarded that space when its width could
      // not hold several suites side by side.
      if(n<order.length && notch.x0>gallery){
        const rear=wing(order.slice(n),notch.x0-gallery,kit.snap);
        const width=kit.snap(hall.x1+front.length), length=kit.snap(depth+gallery+rear.length);
        if(width<=envelope.w+.001 && length<=envelope.d+.001){
          const placed=[...place(front,hall.x1,0,false,'y1'),...place(rear,0,depth+gallery,true,'x1')];
          const circ=[{id:'hall',r:{x0:0,y0:0,x1:hall.x1,y1:depth}},
            {id:'gallery',r:{x0:0,y0:depth,x1:width,y1:depth+gallery}},
            {id:'gallery-arm',r:{x0:notch.x0-gallery,y0:depth+gallery,x1:notch.x0,y1:length}}];
          admitUpper(placed,circ,width,length);
        }
      }
      for(const rearDepth of (n===order.length?[0]:L_PARAMS.armDepth)){
        const rear=rearDepth?wing(order.slice(n),rearDepth,kit.snap):null;
        const width=kit.snap(Math.max(hall.x1+front.length,rear?.length || 0));
        const length=kit.snap(depth+gallery+rearDepth);
        if(length>envelope.d+.001 || width>envelope.w+.001) continue;
        const placed=place(front,hall.x1,0,false,'y1');
        if(rear) placed.push(...place(rear,0,depth+gallery,false,'y0'));
        const circ=[{id:'hall',r:{x0:0,y0:0,x1:hall.x1,y1:depth}},
                    {id:'gallery',r:{x0:0,y0:depth,x1:width,y1:depth+gallery}}];
        admitUpper(placed,circ,width,length);
      }
    }
  }
  return options.sort((a,b)=>a.pen-b.pen).slice(0,max);

  function admitUpper(placed,circ,width,length){
    const rects=[...placed,...circ].map(i=>i.r);
    if(rects.some(r=>Math.min(r.x1,notch.x1)-Math.max(r.x0,notch.x0)>.001 &&
                     Math.min(r.y1,notch.y1)-Math.max(r.y0,notch.y0)>.001)) return;
    const footprint=inspectFootprint(rects);
    if(!footprint.valid || !['L','compact'].includes(footprint.shape)) return;
    const voids=footprint.void?[footprint.void]:[];
    const raw=kit.score(placed,circ,width,length,program,undefined,voids);
    if(raw===null) return;
    const rp=kit.rulePenalty(placed,circ,width,length,program.rules,program.entry);
    options.push({mode:'side',upper:true,spatial:true,placed,circ,raw,rp,footprint,voids,
      stairRect,spatialEnvelope:{w:width,d:length},pen:raw+rp.base+Math.min(...rp.p)});
  }
}

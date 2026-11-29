// The upper storey rests within a fully occupied rectangular portion of the ground
// footprint. Both levels use the same origin and stair rectangle. These are
// architectural checks; column loads and soil capacity are separate inputs.
export function verticalOptions(ground) {
  const {w,d}=ground.env, notch=ground.footprint.void;
  const hall=ground.circ.find(r=>r.id==='hall')?.r;
  if(!hall || hall.x1-hall.x0 < 3.9 || hall.y1-hall.y0 < 4.2) return [];
  const stairRect={x0:hall.x0+.1,x1:hall.x0+2.7,y0:hall.y1-4.1,y1:hall.y1-.1};
  const options=[];
  for(const box of [{w,d:notch.y0},{w:notch.x0,d}]){
    if(box.w<stairRect.x1+.1 || box.d<stairRect.y1+.1) continue;
    for(const mode of ['side','bands']){
      if(mode==='side' && hall.x0>.01) continue;
      options.push({box,stairRect,mode,sideAt:'R',hub:{x0:hall.x0,x1:hall.x1},hallY:{y0:hall.y0,y1:hall.y1}});
    }
  }
  return options;
}

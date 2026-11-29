// Register each tested stair core inside the common hall. Upper envelopes are
// occupied portions of the lower footprint. Structural design is reviewed separately.
export function verticalOptions(ground) {
  const {w,d}=ground.env, notch=ground.footprint.void;
  const hall=ground.circ.find(r=>r.id==='hall')?.r;
  if(!hall || hall.x1-hall.x0 < 3.9 || hall.y1-hall.y0 < 4.2) return [];
  const ends=[hall.y1-.1];
  if(ground.axis==='longitudinal') ends.push(hall.y0+4.1);
  const options=[];
  for(const end of [...new Set(ends)]){
    const stairRect={x0:hall.x0+.1,x1:hall.x0+2.7,y0:end-4,y1:end};
    for(const box of [{w,d:notch.y0},{w:notch.x0,d}]){
      if(box.w<stairRect.x1+.1 || box.d<stairRect.y1+.1) continue;
      for(const mode of ['side','bands']){
        if(mode==='side' && hall.x0>.01) continue;
        options.push({box,stairRect,mode,sideAt:'R',hub:{x0:hall.x0,x1:hall.x1},hallY:{y0:hall.y0,y1:hall.y1}});
      }
    }
  }
  return options;
}

import { createDoc, applyCommand } from '../../dist/draw/doc.mjs';
export function twoRooms() {
 let doc=createDoc({title:'مساحة معيشة قابلة للدمج'});
 const exec=command=>{doc=applyCommand(doc,command).doc;};
 exec({type:'add-walls',level:'L1',points:[{x:0,y:0},{x:8,y:0},{x:8,y:4},{x:0,y:4}],closed:true,t:.2});
 exec({type:'add-wall',level:'L1',a:{x:4,y:0},b:{x:4,y:4},t:.2});
 for(const [name,x]of [['المعيشة',2],['الطعام',6]])exec({type:'add-label',level:'L1',name,roomType:'living',seed:{x,y:2}});
 exec({type:'add-opening',wall:'w1',kind:'door',at:2,w:1,entry:true});
 exec({type:'add-opening',wall:'w5',kind:'door',at:2,w:1});
 for(const at of [2,6])exec({type:'add-opening',wall:'w3',kind:'window',at,w:1.2});
 return doc;
}
export function spaciousRooms(){
 const doc=twoRooms();
 for(const wall of doc.walls)for(const p of [wall.a,wall.b]){p.x*=2;p.y*=2;}
 for(const label of doc.labels){label.seed.x*=2;label.seed.y*=2;}
 for(const opening of doc.openings)opening.at*=2;
 // Keep the entry in the retained living space and the inherited window in
 // the future bedroom. A split must not cut through either opening.
 doc.openings.find(opening=>opening.id==='o1').at=7;
 doc.openings.find(opening=>opening.id==='o4').at=14;
 return doc;
}

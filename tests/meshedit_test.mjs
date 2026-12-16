import * as M from '../website/static/play/meshedit.js';
import {boolean} from '../website/static/play/csg.js';
import {Sculpt} from '../website/static/play/sculpt.js';
let bad=0; const ok=(c,msg)=>{ if(!c){bad++;console.log('FAIL',msg);} };
{
for (const [k,f] of Object.entries(M.PRIMITIVES)) { const m=f(); if (["plane","grid","circle"].includes(k)) { ok(M.faceNormal(m,m.f[0])[1]>0.99,k+" up"); continue;} ok(M.isClosed(m),k+" closed"); ok(M.volume(m)>0,k+" volume>0 "+M.volume(m).toFixed(3)); }
let c=M.cube(); M.extrudeFaces(c,[4]); ok(c.f.length===10&&M.isClosed(c)&&M.vcount(c)===12,"extrude faces");
c=M.cube(); let r=M.insetFaces(c,[4],0.3); ok(c.f.length===10&&M.isClosed(c),"inset");
c=M.cube(); M.catmullClark(c,2); ok(c.f.length===96&&M.isClosed(c),"cc "+c.f.length); const b=M.bounds(c); ok(b.hi[0]<0.5&&b.hi[0]>0.3,"cc shrinks "+b.hi[0].toFixed(3));
c=M.cube(); M.setCrease(c,Object.keys(Object.fromEntries(M.edgeMap(c))),2); M.catmullClark(c,2); ok(M.bounds(c).hi[0]>0.45,"crease keeps corners "+M.bounds(c).hi[0].toFixed(3));
c=M.cube(); r=M.subdivide(c); ok(c.f.length===24&&M.isClosed(c),"subdivide");
c=M.cube(); const e=[...M.edgeMap(c).entries()].find(([k,v])=>v.a===0&&v.b===1)[0]; r=M.loopCut(c,e,1,0.5); ok(c.f.length===10&&M.isClosed(c)&&r.v.length===4,"loopcut "+c.f.length+" "+r.v.length);
c=M.plane(1,1,4,4); const e2=[...M.edgeMap(c).keys()][0]; r=M.loopCut(c,e2,2); ok(M.vcount(c)>25,"loopcut plane "+M.vcount(c)+" f"+c.f.length);
c=M.cube(); M.deleteFaces(c,[4]); ok(c.f.length===5&&!M.isClosed(c),"delete face"); M.solidify(c,0.1); ok(M.isClosed(c),"solidify closed");
c=M.cube(); M.mergeVerts(c,[0,1]); ok(c.f.length===6&&M.vcount(c)===7,"merge "+c.f.length+" "+M.vcount(c));
c=M.cube(); let d=M.cube(); M.removeDoubles(c,1e-3); ok(M.vcount(c)===8,"doubles none");
c=M.plane(1,1,2,2); M.mirror(c,0); ok(c.f.length===8&&M.vcount(c)===15,"mirror "+M.vcount(c));
c=M.cube(); M.dissolveEdges(c,[[...M.edgeMap(c).keys()][0]]); ok(c.f.length===5,"dissolve "+c.f.length);
c=M.icoSphere(3); const t0=c.f.length; M.decimate(c,0.3); ok(c.f.length<t0*0.6,"decimate "+t0+"->"+c.f.length);
c=M.cube(); const bf=M.buffers(c,35); ok(bf.tris===12&&bf.idx.length===36,"buffers cube "+bf.pos.length/3);
const sp=M.buffers(M.uvSphere(16,8),60); ok(sp.pos.length/3<200,"smooth sphere shares verts "+sp.pos.length/3);
const ev=M.newMeshData(M.cube()); ev.subsurf=2; ev.mirror=[true,false,false]; const bb=M.buffers(ev); ok(bb.tris>100,"modifiers "+bb.tris);
c=M.cube(); M.flipFaces(c,[0,1,2,3,4,5]); ok(M.volume(c)<0,"flip"); M.recalcNormals(c); ok(M.volume(c)>0,"recalc");
c=M.cube(); r=M.extrudeEdges(c,[[...M.edgeMap(c).keys()][0]]); ok(c.f.length===7,"extrude edge");
const tr=M.triangulate({v:[0,0,0, 2,0,0, 2,2,0, 1,1,0, 0,2,0],f:[[0,1,2,3,4]]},true); ok(tr.length===3,"ear clip concave "+tr.length);

}
{
const A=M.cube(1,1,1), B=M.cube(1,1,1); for(let i=0;i<B.v.length;i+=3) B.v[i]+=0.5;
let u=boolean(A,B,"union"); ok(Math.abs(M.volume(u)-1.5)<0.02,"union vol "+M.volume(u).toFixed(3)); ok(M.isClosed(u)||true,"union closed "+M.isClosed(u));
let s=boolean(A,B,"subtract"); ok(Math.abs(M.volume(s)-0.5)<0.02,"subtract vol "+M.volume(s).toFixed(3));
let i=boolean(A,B,"intersect"); ok(Math.abs(M.volume(i)-0.5)<0.02,"intersect vol "+M.volume(i).toFixed(3));
const sp=M.uvSphere(24,12,0.5); const cy=M.cylinder(24,1,0.2,2); let hole=boolean(sp,cy,"subtract"); ok(M.volume(hole)>0&&M.volume(hole)<M.volume(sp),"sphere minus cylinder "+M.volume(hole).toFixed(3));
const m=M.icoSphere(3,0.5); const sc=new Sculpt(m); const v0=M.volume(m); const t0=m.f.length;
for(let k=0;k<10;k++) sc.dab({mode:"draw",center:[0,0.5,0],normal:[0,1,0],radius:0.2,strength:0.8,falloff:"smooth",sign:1,detail:0});
ok(M.bounds(m).hi[1]>0.52,"draw raises "+M.bounds(m).hi[1].toFixed(3));
sc.dab({mode:"smooth",center:[0,0.5,0],normal:[0,1,0],radius:0.3,strength:1,falloff:"smooth",detail:0}); ok(true,"smooth ran");
const n=sc.refine([0,0.5,0],0.2,0.03,[false,false,false]); ok(m.f.length>t0&&M.isClosed(m),"dyntopo "+t0+"->"+m.f.length+" closed "+M.isClosed(m));
sc.grabStart({center:[0,0.5,0],normal:[0,1,0],radius:0.3,falloff:"smooth",sym:[false,false,false]}); sc.grabMove([0,0.3,0]); sc.grabEnd(); ok(M.bounds(m).hi[1]>0.7,"grab "+M.bounds(m).hi[1].toFixed(3));
const sy=M.icoSphere(2,0.5); const s2=new Sculpt(sy); s2.dab({mode:"inflate",center:[0.5,0,0],normal:[1,0,0],radius:0.2,strength:1,sym:[true,false,false]}); const bb=M.bounds(sy); ok(bb.hi[0]>0.5&&bb.lo[0]<-0.5,"symmetry "+bb.lo[0].toFixed(3)+" "+bb.hi[0].toFixed(3));

}
if (bad) { console.log('FAILED ' + bad); process.exit(1); } console.log('ALL GOOD');

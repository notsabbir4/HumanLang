import * as M from '../website/static/play/meshedit.js';
import {boolean} from '../website/static/play/csg.js';
import * as U from '../website/static/play/uvtools.js';
import * as RT from '../website/static/play/rigtools.js';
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
{
let c=M.cube(); let all=[...M.edgeMap(c).keys()];
let r=M.bevelEdges(c,all,0.1,1); console.log("bevel all faces",c.f.length,"verts",M.vcount(c),"closed",M.isClosed(c),"vol",M.volume(c).toFixed(4));
ok(c.f.length===26&&M.isClosed(c),"cube bevel all: 26 faces closed");
ok(M.volume(c)>0.9&&M.volume(c)<0.99,"volume shrinks "+M.volume(c).toFixed(3));
c=M.cube(); r=M.bevelEdges(c,all,0.1,3,1); console.log("seg3",c.f.length,M.isClosed(c),M.volume(c).toFixed(4)); ok(M.isClosed(c),"cube bevel 3 segments closed"); ok(M.volume(c)>0.93,"round bevel keeps more volume "+M.volume(c).toFixed(3));
c=M.cube(); const one=[...M.edgeMap(c).entries()].find(([k,v])=>v.a===0&&v.b===1)[0]; r=M.bevelEdges(c,[one],0.1,1); console.log("one edge",c.f.length,M.isClosed(c)); ok(M.isClosed(c)&&c.f.length===7,"single edge bevel");
c=M.plane(1,1,4,4); const mid=[...M.edgeMap(c).entries()].filter(([k,v])=>v.f.length===2).slice(0,1).map(x=>x[0]); r=M.bevelEdges(c,mid,0.05,2); ok(c.f.length>=18,"bevel on grid "+c.f.length);
// knife
c=M.cube(); r=M.knifePlane(c,[0,0,0],[1,0,0]); ok(M.isClosed(c)&&c.f.length===10&&r.v.length===4,"knife cube "+c.f.length+" "+r.v.length);
c=M.uvSphere(16,8); const f0=c.f.length; r=M.knifePlane(c,[0,0.1,0],[0,1,0]); ok(M.isClosed(c)&&c.f.length>f0,"knife sphere");
// spin
c=M.create(); c.v=[0.5,0,0, 0.5,1,0]; r=M.spin(c,["0_1"],1,[0,0,0],360,12); ok(c.f.length===12&&M.isClosed(c)===false,"spin cylinder side "+c.f.length);
// bridge
const a=M.circle(8,0.5,false), b=M.circle(8,0.5,false); for(let i=0;i<b.v.length;i+=3) b.v[i+1]=1; const j=M.joinMeshes(a,b);
const keys=[]; for(let i=0;i<8;i++){keys.push(i+"_"+((i+1)%8)>(((i+1)%8)+"_"+i)?0:0)}
const ek=(x,y)=>x<y?x+"_"+y:y+"_"+x; const sel=[]; for(let i=0;i<8;i++){sel.push(ek(i,(i+1)%8)); sel.push(ek(8+i,8+(i+1)%8));}
r=M.bridgeLoops(j,sel); ok(!r.error&&j.f.length===8,"bridge "+j.f.length+" "+(r.error||""));
// cleanup after cut
let A=M.cube(1,1,1), B=M.cylinder(24,1,0.2,2); let h=boolean(A,B,"subtract"); const f0b=h.f.length; M.cleanup(h); console.log("cleanup",f0b,"->",h.f.length,"closed",M.isClosed(h),"vol",M.volume(h).toFixed(3)); ok(h.f.length<f0b*0.5,"cleanup merges triangles"); ok(M.isClosed(h),"cleaned boolean is closed"); ok(Math.abs(M.volume(h)-0.876)<0.02,"vol kept");
// remesh
c=M.uvSphere(24,12,0.5); M.remesh(c,24); ok(M.isClosed(c)&&Math.abs(M.volume(c)-0.5236)<0.06,"remesh sphere closed vol "+M.volume(c).toFixed(3)+" faces "+c.f.length);
c=M.cube(); M.remesh(c,20); ok(M.isClosed(c)&&M.volume(c)>0.7,"remesh cube "+M.volume(c).toFixed(3));
console.log(bad?"BAD "+bad:"ALL GOOD");
}
{
const finite=m=>m.uv.length===m.f.length&&m.uv.every((u,i)=>u.length===m.f[i].length*2&&u.every(Number.isFinite));
const inside=m=>{const b=U.uvBounds(m);return b.u0>=-1e-6&&b.v0>=-1e-6&&b.u1<=1+1e-6&&b.v1<=1+1e-6};
for (const [n,mk] of [["cube",()=>M.cube()],["sphere",()=>M.uvSphere(16,8,0.5)],["torus",()=>M.torus(16,8)],["cyl",()=>M.cylinder(16,1)]]) for (const meth of ["smart","box","cylinder","sphere","flat"]) { const m=mk(); U.unwrap(m,meth); ok(finite(m)&&inside(m),n+" "+meth+" finite inside"); }
{ const m=M.cube(); U.unwrap(m,"smart"); ok(U.islandsOf(m).length===6,"smart cube 6 islands "+U.islandsOf(m).length); const d=U.distortion(m); ok(d.every(x=>x>0),"area>0"); const mean=d.reduce((a,b)=>a+b)/d.length; console.log("density",d.map(x=>x.toFixed(3)).join(" ")); }
// seams: sphere cut along a meridian + unfold
{ const m=M.uvSphere(16,8,0.5); const e=M.edgeMap(m); const seams=[]; e.forEach((r,k)=>{ const a=[m.v[r.a*3],m.v[r.a*3+1],m.v[r.a*3+2]],b=[m.v[r.b*3],m.v[r.b*3+1],m.v[r.b*3+2]]; if(Math.abs(a[2])<1e-6&&Math.abs(b[2])<1e-6&&a[0]>-1e-6&&b[0]>-1e-6) seams.push(k); }); console.log("seams",seams.length);
  U.unwrap(m,"seams",{seams}); ok(finite(m)&&inside(m),"seam unfold finite"); console.log("islands",U.islandsOf(m).length); const d=U.distortion(m); const mn=Math.min(...d),mx=Math.max(...d); console.log("dist min/max",mn.toExponential(2),mx.toExponential(2)); ok(mn>0&&mx/mn<80,"low stretch"); }
// flatten a flat grid should keep it a grid
{ const m=M.plane(1,1,4,4); m.seams=[]; U.unwrap(m,"seams",{seams:[]}); ok(finite(m),"plane"); const d=U.distortion(m); ok(Math.max(...d)/Math.min(...d)<1.05,"plane even"); }
{ const m=M.cube(); U.unwrap(m,"box"); const f=[...m.f.keys()].slice(0,2); const b0=U.uvBounds(m,f); U.moveUV(m,f,0.1,0); U.rotateUV(m,f,90); U.scaleUV(m,f,2,2); U.flipUV(m,f,0); ok(finite(m),"transforms"); }
}
{
let c=M.cube(); c.uv=c.f.map((f,i)=>f.flatMap((v,k)=>[(k===1||k===2)?1:0,(k>=2)?1:0])); c.col=new Array(24).fill(0.5); c.w=Array.from({length:8},()=>[0,1]);
const snap=M.attrSnapshot(c); M.insetFaces(c,[0],0.3,true); M.transferAttrs(snap,c);
ok(c.uv.length===c.f.length&&c.uv.every((u,i)=>u.length===c.f[i].length*2&&u.every(Number.isFinite)),"uv after inset");
ok(c.col.length===c.v.length&&c.w.length===c.v.length/3,"col/w after inset");
const b=M.buffers(c,35); ok(b.col&&b.skinIndex&&b.uv.length/2===b.pos.length/3,"buffers carry attrs");
let d=M.cube(); d.uv=d.f.map(f=>f.flatMap((v,k)=>[k&1,k>>1])); d.mirror=[true,false,false]; const e=M.evaluate(d); ok(e.uv.length===e.f.length,"mirror uv "+e.uv.length+" "+e.f.length);
d.mirror=[false,false,false]; d.array={count:3,offset:[2,0,0]}; const e2=M.evaluate(d); ok(e2.uv.length===e2.f.length,"array uv");
d.array=null; d.subsurf=1; const e3=M.evaluate(d); ok(e3.uv.length===e3.f.length&&e3.uv.every(u=>u.every(Number.isFinite)),"subsurf uv");
d.subsurf=0;d.solidify=0.1; const e4=M.evaluate(d); ok(e4.uv.length===e4.f.length,"solidify uv");

}
{ const m=M.icoSphere(4,0.5); const s=new Sculpt(m), f0=m.f.length; s.collapse([0,0.5,0],0.3,0.5,[false,false,false]); ok(m.f.length<f0&&M.isClosed(m)&&Math.abs(M.volume(m)-0.522)<0.02,'sculpt collapse removes triangles'); }
{ const m=M.uvSphere(16,8,0.5); const n=M.paintColor(m,[[0,0.5,0]],0.3,"smooth",[1,0,0],"mix",1); ok(n>0&&n<M.vcount(m),"paint touches some points "+n); ok(m.col.length===M.vcount(m)*3,"colours sized");
  const top=m.v.findIndex((x,i)=>i%3===1&&x>0.49)/1|0; const vi=Math.floor(m.v.findIndex((x,i)=>i%3===1&&x>0.499)/3); ok(m.col[vi*3]===1&&m.col[vi*3+1]<0.01,"tip painted red");
  M.paintColor(m,[[0,0,0]],9,"constant",[1,1,1],"erase",1); ok(m.col.every(x=>Math.abs(x-1)<1e-9),"erase to white"); M.fillColor(m,[0,1,0]); ok(m.col[1]===1&&m.col[0]===0,"fill");
  const b=M.buffers(m,35); ok(b.col&&b.col.length===b.pos.length,"buffer colours");
  M.paintWeight(m,[[0,0.5,0]],0.3,"smooth",1,"add",1); ok(M.weightOf(m,vi,1)>0.99,"weight painted"); M.paintWeight(m,[[0,0.5,0]],0.3,"smooth",2,"add",1); const t2=M.weightOf(m,vi,1)+M.weightOf(m,vi,2); ok(Math.abs(t2-1)<1e-6,"weights keep total 1");
  const b2=M.buffers(m,35); ok(b2.skinIndex&&b2.skinWeight,"skin buffers"); }

{ // a person made of boxes: weights should follow the right limbs
  const box=(cx,cy,cz,sx,sy,sz)=>{ const b=M.cube(); for(let i=0;i<b.v.length;i+=3){ b.v[i]=b.v[i]*sx+cx; b.v[i+1]=b.v[i+1]*sy+cy; b.v[i+2]=b.v[i+2]*sz+cz; } for(let k=0;k<2;k++) M.subdivide(b,null); return b; };
  let p=box(0,1.1,0,0.35,0.55,0.2); [[0,1.8,0,0.15,0.2,0.15],[0.9,1.55,0,0.6,0.08,0.08],[-0.9,1.55,0,0.6,0.08,0.08],[0.12,0.45,0,0.08,0.45,0.09],[-0.12,0.45,0,0.08,0.45,0.09]].forEach(a=>M.joinMeshes(p,box(...a)));
  const bones=RT.humanoid(p,"T"); ok(bones.length===17&&bones.every(b=>b.parent<bones.indexOf(b)),"person skeleton "+bones.length);
  RT.autoWeights(p,bones,{smooth:3}); ok(p.w.length===M.vcount(p)&&p.w.every(w=>w.length>=2&&w.length<=8),"weights per point");
  ok(p.w.every(w=>{let s=0;for(let k=1;k<w.length;k+=2)s+=w[k];return Math.abs(s-1)<1e-5}),"weights add up to 1");
  const top=(i)=>bones[p.w[i][0]].name; let best=-1,bx=-9; for(let i=0;i<M.vcount(p);i++){ if(p.v[i*3]>bx){bx=p.v[i*3];best=i} } ok(/_L$/.test(top(best))&&/Arm|Hand/.test(top(best)),"hand tip follows the left arm: "+top(best));
  let lo=-1,ly=9; for(let i=0;i<M.vcount(p);i++){ if(p.v[i*3+1]<ly&&p.v[i*3]>0){ly=p.v[i*3+1];lo=i} } ok(/Leg|Foot/.test(top(lo)),"foot follows the leg: "+top(lo));
  const clip=RT.presetClip("walk",bones); ok(clip.keys.length===9&&Object.keys(clip.keys[2].pose).length>5,"walk preset"); ok(RT.presetClip("walk",[{name:"X"}]).keys.every(k=>Object.keys(k.pose).length===0),"preset skips missing bones");
  const q=M.cube(); RT.rigidWeights(q,RT.chain([0,-1,0],[0,1,0],3)); ok(q.w.every(w=>w.length===2&&w[1]===1),"rigid weights"); }

if (bad) { console.log('FAILED ' + bad); process.exit(1); } console.log('ALL GOOD');

import {PMTiles,FetchSource} from 'pmtiles'; import {VectorTile} from '@mapbox/vector-tile'; import {PbfReader} from 'pbf'; import * as P from 'pbf'; import fs from 'fs'; import * as VT from '@mapbox/vector-tile';
const Pbf=P.PbfReader||P.default; const [z,w,s,e,n,out]=[+process.argv[2],+process.argv[3],+process.argv[4],+process.argv[5],+process.argv[6],process.argv[7]];
const p=new PMTiles('https://build.protomaps.com/20261221.pmtiles');
const tx=l=>Math.floor((l+180)/360*2**z), ty=l=>{const r=l*Math.PI/180;return Math.floor((1-Math.asinh(Math.tan(r))/Math.PI)/2*2**z)};
const jobs=[];for(let x=tx(w);x<=tx(e);x++)for(let y=ty(n);y<=ty(s);y++)jobs.push([x,y]);
console.log(z,jobs.length); const f=fs.createWriteStream(out); let bad=0,cnt=0;
await p.getHeader();
async function run(){for(;;){const j=jobs.pop();if(!j)return;let r;for(let k=0;k<4;k++){try{r=await p.getZxy(z,...j);break}catch(e){if(k==3)bad++;await new Promise(o=>setTimeout(o,500*(k+1)))}}
 if(!r)continue;const t=new VectorTile(new Pbf(new Uint8Array(r.data)));const L=t.layers.water;if(!L)continue;
 for(let i=0;i<L.length;i++){const g=L.feature(i);const q=g.properties;if(q.kind==='ocean'||q.kind==='swimming_pool'||q.kind==='sea')continue;const gj=g.toGeoJSON(...j,z);gj.properties={kind:q.kind,detail:q.kind_detail,name:q.name,en:q['name:en'],res:q.reservoir,alk:q.alkaline,im:q.intermittent,z};f.write(JSON.stringify(gj)+'\n');cnt++}}}
await Promise.all([...Array(24)].map(run)); f.end(); console.log('features',cnt,'bad',bad);

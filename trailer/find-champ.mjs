import fs from 'node:fs';
import { GameEngine } from '../src/game/GameEngine.ts';
const C=[0x3ad9ff,0xff3355,0x5df08a],L=[0xc2f2ff,0xffb3c0,0xc6ffd8];
const mk=()=>[0,1,2].map(i=>({id:i,name:'P'+i,color:C[i],colorLight:L[i],isAlive:true}));
let s=1;const rnd=()=>{s=(s+0x6d2b79f5)|0;let t=Math.imul(s^(s>>>15),1|s);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296};
let best=null;
for(let g=0;g<900;g++){s=g*31+5;const e=new GameEngine({rows:9,cols:5,players:mk()});
 for(let t=0;t<200&&!e.gameOver;t++){const f=e.grid.flat().filter(c=>c.orbs>0).length/45;
  if(f>.55&&e.currentPlayer().id===0)for(const m of e.legalMoves()){const c=e.getCell(m.row,m.col);if(c.orbs+1<e.criticalMass(m.row,m.col))continue;const snap=JSON.parse(JSON.stringify(e.getSnapshot()));const k=new GameEngine({rows:9,cols:5,players:mk()});k.loadSnapshot(JSON.parse(JSON.stringify(snap)));const r=k.applyMove(m.row,m.col);if(!r.gameOver)continue;const sc=-Math.abs(r.chain-6)+r.captured*.2;if(!best||sc>best.s)best={s:sc,snap,move:m,chain:r.chain,captured:r.captured,rows:9,cols:5}}
  const ms=e.legalMoves(),safe=ms.filter(m=>{const c=e.getCell(m.row,m.col);return c.orbs+1<e.criticalMass(m.row,m.col)});const p=safe.length?safe:ms;const m=p[Math.floor(rnd()*p.length)];e.applyMove(m.row,m.col)}}
console.log(best?.chain,best?.captured);const M=JSON.parse(fs.readFileSync('build/modes.json'));M.champWin=best;fs.writeFileSync('build/modes.json',JSON.stringify(M));

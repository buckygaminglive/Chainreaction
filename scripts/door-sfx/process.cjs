// Turns the Higgsfield (Mirelo) takes in raw/ into the blast-door clips the game ships.
//   node scripts/door-sfx/process.cjs -> public/audio/doors/
// analyze with env2.cjs / band.cjs (RMS envelopes, low vs high band).
const {execFileSync}=require('child_process');const fs=require('fs');const path=require('path');
const FF=require(path.join(__dirname,'../../trailer/lib/deps.js')).ffmpeg;
const RAW=path.join(__dirname,'raw'),OUT=path.join(__dirname,'../../public/audio/doors'),SR=44100;
fs.mkdirSync(OUT,{recursive:true});
const load=f=>{const b=execFileSync(FF,['-v','error','-i',path.join(RAW,f),'-ac','1','-ar',String(SR),'-f','f32le','-'],{maxBuffer:1<<28});return Float32Array.from(new Float32Array(b.buffer,b.byteOffset,b.length/4));};
const seg=(x,a,b)=>x.slice(Math.round(a*SR),Math.round(b*SR));
const fade=(x,fi,fo,curve=1)=>{const ni=Math.round(fi*SR),no=Math.round(fo*SR);for(let i=0;i<ni;i++)x[i]*=i/ni;for(let i=0;i<no;i++)x[x.length-1-i]*=Math.pow(i/no,curve);return x;};
const decay=(x,from,tau)=>{const s=Math.round(from*SR);for(let i=s;i<x.length;i++)x[i]*=Math.exp(-(i-s)/SR/tau);return x;};
const level=(x,target)=>{const W=Math.round(.3*SR);let best=0;for(let i=0;i+W<=x.length;i+=W/4){let s=0;for(let j=i;j<i+W;j++)s+=x[j]*x[j];best=Math.max(best,s/W);}
 let g=Math.pow(10,target/20)/Math.sqrt(best||1e-9);let pk=0;for(const v of x)pk=Math.max(pk,Math.abs(v)*g);if(pk>.89)g*=.89/pk;for(let i=0;i<x.length;i++)x[i]*=g;return x;};
const write=(name,x,args)=>{const tmp=path.join(OUT,name+'.f32');fs.writeFileSync(tmp,Buffer.from(x.buffer));
 execFileSync(FF,['-y','-v','error','-f','f32le','-ar',String(SR),'-ac','1','-i',tmp,...args,path.join(OUT,name)]);fs.unlinkSync(tmp);
 console.log(name,(x.length/SR).toFixed(2)+'s',fs.statSync(path.join(OUT,name)).size+' B');};
const mp3=['-ar','44100','-c:a','libmp3lame','-b:a','96k'];

// Slam. The doors meet 0.45 s after they start to fall; close0's hit is at 0.2 s, so it starts
// at 0.25 s, under a synthesized rush of air (noise through a rising one-pole low-pass).
{const hit=seg(load('close0.mp3'),0,1.6);decay(hit,0.55,0.5);fade(hit,0.004,0.35);
 const lead=0.25,N=Math.round((lead+hit.length/SR)*SR),y=new Float32Array(N);
 let lp=0;const W=Math.round(0.47*SR);
 for(let i=0;i<W;i++){const t=i/W;const a=0.02+0.25*t*t;lp+=a*((Math.random()*2-1)-lp);y[i]=lp*0.55*Math.pow(t,1.6)*(i>W-200?(W-i)/200:1);}
 const off=Math.round(lead*SR);for(let i=0;i<hit.length;i++)y[off+i]+=hit[i];
 write('close.mp3',level(y,-11),mp3);}
// Unlock and part: bolts, the pressure hiss and the servos, from the start of the take.
write('open.mp3',level(fade(decay(seg(load('open1.mp3'),0.02,2.4),1.7,0.45),0.004,0.4),-15),mp3);

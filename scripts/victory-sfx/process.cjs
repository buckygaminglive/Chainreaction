// Turns the chosen Higgsfield (Mirelo) takes in raw/ into the victory-cinematic clips the game
// ships: trimmed, faded, loudness-matched, mono.  node scripts/victory-sfx/process.cjs -> public/audio/victory/
const {execFileSync}=require('child_process');const fs=require('fs');const path=require('path');
const FF=require(path.join(__dirname,'../../trailer/lib/deps.js')).ffmpeg;
const RAW=path.join(__dirname,'raw'),OUT=path.join(__dirname,'../../public/audio/victory'),SR=44100;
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

// Reactor going supercritical: the rising part of the whine, cut as the camera leaves.
write('critical.mp3',level(fade(seg(load('critical0.mp3'),.3,2.1),.05,.35),-16),mp3);
// Pull-back out of the porthole (its peak lands on the cut ~0.85 s in).
write('exit.mp3',level(fade(seg(load('exit0.mp3'),0,1.9),.01,.4),-13),mp3);
// The detonation: crack, boom and a long roll of rumble that does finally die away.
write('blast.mp3',level(fade(decay(seg(load('blast0.mp3'),.12,9.5),2.6,2.8),.002,1.2,2),-8),mp3);
// The shock front hitting the camera: instant roar of wind and debris.
write('shock.mp3',level(fade(decay(seg(load('shock0.mp3'),0,4.6),1.4,1.4),.004,.6),-9),mp3);
// Aftermath: the take's steady distant rumble as a seamless loop (WAV: no encoder padding).
{const x=load('after0.mp3'),a=4.6,len=4.6,c=.7,A=Math.round(a*SR),N=Math.round(len*SR),C=Math.round(c*SR);
 const y=x.slice(A,A+N);for(let i=0;i<C;i++){const t=i/C,k=N-C+i;y[k]=y[k]*Math.cos(t*Math.PI/2)+x[A-C+i]*Math.sin(t*Math.PI/2);}
 write('aftermath.wav',level(y,-22),['-ar','22050','-c:a','pcm_s16le']);}

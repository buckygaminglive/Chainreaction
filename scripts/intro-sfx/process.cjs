// Turns the chosen Higgsfield (Mirelo) takes in raw/ into the match-intro clips the game ships:
// trimmed, faded, loudness-matched, mono.  node scripts/intro-sfx/process.cjs -> public/audio/intro/
const {execFileSync}=require('child_process');const fs=require('fs');const path=require('path');
const FF=require(path.join(__dirname,'../../trailer/lib/deps.js')).ffmpeg;
const RAW=path.join(__dirname,'raw'),OUT=path.join(__dirname,'../../public/audio/intro'),SR=44100;
fs.mkdirSync(OUT,{recursive:true});
const load=f=>{const b=execFileSync(FF,['-v','error','-i',path.join(RAW,f),'-ac','1','-ar',String(SR),'-f','f32le','-'],{maxBuffer:1<<28});return Float32Array.from(new Float32Array(b.buffer,b.byteOffset,b.length/4));};
const seg=(x,a,b)=>x.slice(Math.round(a*SR),Math.round(b*SR));
const fade=(x,fi,fo,curve=1)=>{const ni=Math.round(fi*SR),no=Math.round(fo*SR);for(let i=0;i<ni;i++)x[i]*=i/ni;for(let i=0;i<no;i++)x[x.length-1-i]*=Math.pow(i/no,curve);return x;};
const decay=(x,from,tau)=>{const s=Math.round(from*SR);for(let i=s;i<x.length;i++)x[i]*=Math.exp(-(i-s)/SR/tau);return x;};
// RMS-match to a target dBFS (measured over the loudest 300 ms), then keep peaks under -1 dBFS.
const level=(x,target)=>{const W=Math.round(.3*SR);let best=0;for(let i=0;i+W<=x.length;i+=W/4){let s=0;for(let j=i;j<i+W;j++)s+=x[j]*x[j];best=Math.max(best,s/W);}
 let g=Math.pow(10,target/20)/Math.sqrt(best||1e-9);let pk=0;for(const v of x)pk=Math.max(pk,Math.abs(v)*g);if(pk>.89)g*=.89/pk;for(let i=0;i<x.length;i++)x[i]*=g;return x;};
const write=(name,x,args)=>{const tmp=path.join(OUT,name+'.f32');fs.writeFileSync(tmp,Buffer.from(x.buffer));
 execFileSync(FF,['-y','-v','error','-f','f32le','-ar',String(SR),'-ac','1','-i',tmp,...args,path.join(OUT,name)]);fs.unlinkSync(tmp);
 console.log(name,(x.length/SR).toFixed(2)+'s',fs.statSync(path.join(OUT,name)).size+' B');};
const mp3=['-ar','44100','-c:a','libmp3lame','-b:a','96k'];

// The bomber: the take that approaches (it swells from far to overhead).
write('plane.mp3',level(fade(seg(load('plane1.mp3'),0,4),.05,.7,2),-14),mp3);
// Bay doors + clunk.
write('release.mp3',level(fade(seg(load('release0.mp3'),0,1.9),.005,.4),-14),mp3);
// Falling whistle: the steady high tone of the take; the game glides its playback rate down.
write('whistle.mp3',level(fade(seg(load('whistle1.mp3'),.05,1.95),.08,.25),-20),mp3);
// Dive riser.
write('dive.mp3',level(fade(seg(load('dive0.mp3'),0,2),.02,.12),-12),mp3);
// Reveal hit: the take's tail never decays, so give it one.
write('boom.mp3',level(fade(decay(seg(load('boom1.mp3'),.1,2.5),.35,.45),.003,.3),-10),mp3);

// Freefall wind as a seamless loop: 4 s of the steady part, its last 0.6 s cross-faded with the
// audio just before its start, so the end runs straight back into the beginning. WAV, because
// MP3/AAC encoder padding would put a gap in the loop.
{const x=load('wind0.mp3'),a=.6,len=4,c=.6,A=Math.round(a*SR),N=Math.round(len*SR),C=Math.round(c*SR);
 const y=x.slice(A,A+N);for(let i=0;i<C;i++){const t=i/C,k=N-C+i;y[k]=y[k]*Math.cos(t*Math.PI/2)+x[A-C+i]*Math.sin(t*Math.PI/2);}
 write('wind.wav',level(y,-16),['-ar','22050','-c:a','pcm_s16le']);}

// Prints a loudness envelope (dBFS per 100 ms) and zero-crossing pitch hint for each take.
const {execFileSync}=require('child_process');const fs=require('fs');const path=require('path');
const FF=require(path.join(__dirname,'../../trailer/lib/deps.js')).ffmpeg;
const dir=process.argv[2]||path.join(__dirname,'raw');
for(const f of fs.readdirSync(dir).filter(f=>/\.(mp3|wav)$/.test(f))){
 const b=execFileSync(FF,['-v','error','-i',path.join(dir,f),'-ac','1','-ar','16000','-f','f32le','-']);
 const x=new Float32Array(b.buffer,b.byteOffset,b.length/4);const W=1600;let env=[],zc=[],pk=0;
 for(let i=0;i+W<=x.length;i+=W){let s=0,z=0;for(let j=i;j<i+W;j++){s+=x[j]*x[j];pk=Math.max(pk,Math.abs(x[j]));if(j>i&&(x[j]>0)!=(x[j-1]>0))z++;}
  env.push(Math.round(10*Math.log10(s/W+1e-12)));zc.push(Math.round(z*10/2));}
 console.log(f.padEnd(14),(x.length/16000).toFixed(2)+'s','peak',(20*Math.log10(pk)).toFixed(1),'\n  dB',env.join(' '),'\n  Hz',zc.join(' '));}

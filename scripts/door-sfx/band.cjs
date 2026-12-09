const {execFileSync}=require('child_process');const path=require('path');
const FF=require(path.join(__dirname,'../../trailer/lib/deps.js')).ffmpeg;
const get=(f,af)=>{const b=execFileSync(FF,['-v','error','-i',path.join(__dirname,'raw',f),'-af',af,'-ac','1','-ar','8000','-f','f32le','-'],{maxBuffer:1<<26});return new Float32Array(b.buffer,b.byteOffset,b.length/4);};
const env=(x,W)=>{const o=[];for(let i=0;i+W<=x.length;i+=W){let s=0;for(let j=i;j<i+W;j++)s+=x[j]*x[j];o.push(Math.round(10*Math.log10(s/W+1e-12)));}return o;};
for(const f of process.argv.slice(2)){const lo=env(get(f,'lowpass=f=180'),800),hi=env(get(f,'highpass=f=3000'),800);
console.log(f,'\n lo',lo.join(' '),'\n hi',hi.join(' '));}

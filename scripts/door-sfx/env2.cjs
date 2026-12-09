const {execFileSync}=require('child_process');const path=require('path');
const FF=require(path.join(__dirname,'../../trailer/lib/deps.js')).ffmpeg;
for(const f of process.argv.slice(2)){const b=execFileSync(FF,['-v','error','-i',path.join(__dirname,'raw',f),'-ac','1','-ar','8000','-f','f32le','-'],{maxBuffer:1<<26});
const x=new Float32Array(b.buffer,b.byteOffset,b.length/4);const W=200;const out=[];
for(let i=0;i+W<=x.length;i+=W){let s=0,p=0;for(let j=i;j<i+W;j++){s+=x[j]*x[j];p=Math.max(p,Math.abs(x[j]));}out.push(Math.round(10*Math.log10(s/W+1e-12)));}
console.log(f, out.join(' '));}

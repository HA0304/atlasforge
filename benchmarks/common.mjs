import {cpus,totalmem,platform,release} from 'node:os';
import {readFileSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {dirname} from 'node:path';
export const percentile=(values,p)=>[...values].sort((a,b)=>a-b)[Math.max(0,Math.ceil(values.length*p)-1)];
export const summary=values=>({medianMs:percentile(values,.5),p95Ms:percentile(values,.95),minMs:Math.min(...values),maxMs:Math.max(...values)});
function sourceFingerprint(){
 const hash=createHash('sha256');
 const visit=dir=>{for(const entry of readdirSync(dir,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))){const path=dir+'/'+entry.name;if(entry.isDirectory())visit(path);else if(/\.tsx?$/.test(entry.name))hash.update(path).update(readFileSync(path));}};
 visit('src');return hash.digest('hex');
}
export function environment(){
 let commit=process.env.GITHUB_SHA??null;
 if(!commit)try{const head=readFileSync('.git/HEAD','utf8').trim();commit=head.startsWith('ref: ')?readFileSync('.git/'+head.slice(5),'utf8').trim():head;}catch{/* Explicitly unknown in archive/worktree without refs. */}
 return {at:new Date().toISOString(),node:process.version,platform:platform(),release:release(),cpu:cpus()[0]?.model,logicalCpus:cpus().length,totalMemoryBytes:totalmem(),commit,sourceSha256:sourceFingerprint(),workingTree:'Source fingerprint records the measured working tree; HEAD alone may not contain pending changes.'};
}
export async function save(name,data,rows){
 const base=`benchmarks/results/${name}`;await mkdir(dirname(base),{recursive:true});
 await writeFile(base+'.json',JSON.stringify(data,null,2)+'\n');
 const keys=[...new Set(rows.flatMap(row=>Object.keys(row)))];
 const quote=v=>'"'+String(v??'').replaceAll('"','""')+'"';
 await writeFile(base+'.csv',[keys.map(quote).join(','),...rows.map(row=>keys.map(key=>quote(row[key])).join(','))].join('\n')+'\n');
}

import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
const files=execFileSync('git',['ls-files','-z','--cached','--others','--exclude-standard'],{encoding:'utf8'}).split('\0').filter(Boolean);
const findings=[];
const patterns=[/\bAIza[0-9A-Za-z_-]{35}\b/,/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,/\bgh[pousr]_[A-Za-z0-9]{36,}\b/,/\bgithub_pat_[A-Za-z0-9_]{60,}\b/,/\bsbp_[a-f0-9]{40}\b/,/\bsk-(?:proj-|live-)[A-Za-z0-9_-]{25,}\b/];
for(const file of files){
 if(/(^|\/)\.env(?!\.example$)/.test(file)){findings.push(file+': environment file tracked');continue;}
 if(/\.(png|jpg|woff2|lock)$/.test(file))continue;
 let content;try{content=readFileSync(file,'utf8');}catch{continue;}
 if(patterns.some(pattern=>pattern.test(content)))findings.push(file+': credential pattern detected (value withheld)');
 for(const candidate of content.matchAll(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g)){
  try{if(JSON.parse(Buffer.from(candidate[0].split('.')[1],'base64url')).role==='service_role')findings.push(file+': privileged JWT detected (value withheld)');}catch{/* Not a JWT. */}
 }
}
if(findings.length){console.error(findings.join('\n'));process.exitCode=1;}else console.log(`Secret scan passed: ${files.length} tracked/unignored files; values never logged.`);

import { mkdir, cp, readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
await mkdir('site/data', {recursive:true});
await cp('public','site',{recursive:true});
let runs;
try { runs=JSON.parse(execFileSync('git',['show','origin/gh-pages:data/runs.json'],{encoding:'utf8',stdio:['ignore','pipe','ignore']})); }
catch { runs=JSON.parse(await readFile('data/runs.json','utf8')); }
try { const result=JSON.parse(await readFile('.runtime/result.json','utf8')); runs=[result,...runs.filter(r=>r.id!==result.id)]; } catch {}
await writeFile('site/data/runs.json',JSON.stringify(runs.slice(0,50),null,2));
await writeFile('site/.nojekyll','');

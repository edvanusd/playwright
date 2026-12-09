import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
const suite = process.env.DASH_SUITE || 'smoke';
const profile = process.env.DASH_PROFILE || 'both';
if (!['smoke', 'auth'].includes(suite) || !['desktop', 'mobile', 'both'].includes(profile)) throw new Error('Input tidak valid');
const run = { id: `00000000-0000-0000-0000-${String(process.env.GITHUB_RUN_ID).padStart(12,'0')}`, githubRunId: Number(process.env.GITHUB_RUN_ID),
  suite, profile, source: 'github', target: 'https://edvanusd.github.io/universe-crm/', startedAt: new Date().toISOString(), tests: [], logs: [] };
await mkdir('.runtime', { recursive: true });
if (suite === 'auth' && (!process.env.CRM_TEST_USERNAME || !process.env.CRM_TEST_PASSWORD || process.env.CONFIRM_AUTH !== 'true')) {
  run.status = 'failed'; run.tests = [{ id: 'credentials', title: 'LIVE AUTH: konfigurasi akun QA', project: 'desktop-chromium', status: 'failed', duration: 0, steps: [], error: 'Isi Repository Secrets CRM_TEST_USERNAME dan CRM_TEST_PASSWORD, lalu konfirmasi izin login/logout.' }];
} else {
  const args = ['node_modules/playwright/cli.js', 'test', '--config=engine/playwright.config.ts'];
  if (profile !== 'both') args.push(`--project=${profile}-chromium`);
  const child = spawn(process.execPath, args, { env: process.env, stdio: ['ignore','pipe','pipe'] });
  let buffer = '';
  child.stdout.on('data', chunk => {
    buffer += chunk.toString(); let end;
    while ((end = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0,end); buffer = buffer.slice(end+1);
      if (!line.startsWith('DASH_EVENT ')) continue;
      const data = JSON.parse(line.slice(11));
      let test = run.tests.find(t => t.id === data.id);
      if (data.type === 'begin') run.tests = data.tests.map(t => ({ ...t, status: 'pending', steps: [], duration: 0, error: '' }));
      if (data.type === 'test-begin' && test) test.status = 'running';
      if (data.type === 'step-end' && test) test.steps.push({ title: data.title, duration: data.duration, status: data.status, error: data.error });
      if (data.type === 'test-end' && test) Object.assign(test, { status: data.status, duration: data.duration, error: data.error });
      if (data.type === 'error') run.logs.push({ at: new Date().toISOString(), message: data.message });
    }
  });
  child.stderr.on('data', () => {});
  const code = await new Promise(resolve => { child.on('close', resolve); child.on('error', () => resolve(1)); });
  run.status = code === 0 && run.tests.length && run.tests.every(t => t.status === 'passed') ? 'passed' : 'failed';
}
for (const test of run.tests) if (['pending','running'].includes(test.status)) test.status = 'interrupted';
run.endedAt = new Date().toISOString(); run.duration = Date.parse(run.endedAt)-Date.parse(run.startedAt);
await writeFile('.runtime/result.json', JSON.stringify(run,null,2));
console.log(`Hasil: ${run.status}; ${run.tests.length} test. Hasil dipublikasikan pada tahap berikutnya.`);

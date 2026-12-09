const nativeFetch = window.fetch.bind(window);
const repository = 'edvanusd/playwright';
const apiRoot = `https://api.github.com/repos/${repository}`;
let githubToken = '';
let dispatching = null;
let cache = null;
let cacheAt = 0;
let runningId = null;

async function github(path, method = 'GET', body) {
  const headers = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
  if (githubToken) headers.Authorization = `Bearer ${githubToken}`;
  if (body) headers['Content-Type'] = 'application/json';
  const response = await nativeFetch(`${apiRoot}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(response.status === 401 ? 'Token GitHub tidak valid.' : response.status === 403 ? 'Akses ditolak atau kuota API habis. Periksa izin Actions dan akses repository.' : data.message || `GitHub HTTP ${response.status}`);
  }
  return response.status === 204 ? {} : response.json();
}
const runId = id => `00000000-0000-0000-0000-${String(id).padStart(12, '0')}`;
function summary(run) {
  const result = { total: run.tests.length, passed: 0, failed: 0, timedOut: 0, skipped: 0, running: 0, pending: 0, interrupted: 0 };
  run.tests.forEach(test => { result[test.status] = (result[test.status] || 0) + 1; });
  return result;
}
async function load() {
  const now = Date.now();
  if (cache && now - cacheAt < (githubToken && runningId ? 5000 : 30000)) return cache;
  const response = await nativeFetch(`./data/runs.json?t=${Math.floor(now / 15000)}`, { cache: 'no-store' });
  const stored = response.ok ? await response.json() : [];
  let workflowRuns = [];
  try { workflowRuns = (await github('/actions/workflows/test.yml/runs?event=workflow_dispatch&per_page=10')).workflow_runs || []; }
  catch (error) { if (!stored.length) throw error; }
  const active = workflowRuns.find(run => ['queued', 'in_progress', 'waiting', 'pending', 'requested'].includes(run.status));
  runningId = active?.id || null;
  const mapped = workflowRuns.map(run => {
    const persisted = stored.find(result => result.githubRunId === run.id);
    if (persisted) return persisted;
    const title = run.display_title || '';
    const parts = title.match(/^QA (smoke|auth) (desktop|mobile|both)/);
    return { id: runId(run.id), githubRunId: run.id, suite: parts?.[1] || 'smoke', profile: parts?.[2] || 'both',
      source: 'github', status: run.status !== 'completed' ? 'running' : run.conclusion === 'cancelled' ? 'cancelled' : 'interrupted',
      startedAt: run.created_at, endedAt: run.status === 'completed' ? run.updated_at : null, tests: [],
      logs: [{ at: run.updated_at, message: run.status === 'completed' ? 'Menunggu hasil dipublikasikan ke Pages. Jika tidak tersedia, periksa job Actions.' : 'Actions sedang antre atau menjalankan test. Detail per skenario tersedia setelah hasil dipublikasikan.' }] };
  });
  const ids = new Set(mapped.map(run => run.id));
  let runs = [...mapped, ...stored.filter(run => !ids.has(run.id))].sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));
  if (dispatching && !workflowRuns.some(run => Date.parse(run.created_at) >= dispatching.time - 5000)) {
    runs.unshift({ id: dispatching.id, suite: dispatching.suite, profile: dispatching.profile, source: 'github', status: 'running', startedAt: new Date(dispatching.time).toISOString(), endedAt: null, tests: [], logs: [] });
  } else dispatching = null;
  cache = runs.map(run => ({ ...run, summary: summary(run) })); cacheAt = now;
  return cache;
}
window.fetch = async (url, options = {}) => {
  if (typeof url !== 'string' || !url.startsWith('/api/')) return nativeFetch(url, options);
  const method = options.method || 'GET';
  try {
    let data;
    if (url === '/api/state') {
      const runs = await load();
      data = { token: 'github-memory-only', runnerAvailable: true, target: 'https://edvanusd.github.io/universe-crm/', activeId: runs.find(run => run.status === 'running')?.id || null,
        runs: runs.map(({ tests, logs, ...run }) => run) };
    } else if (url === '/api/runs' && method === 'POST') {
      if (!githubToken) throw new Error('Hubungkan token GitHub, atau gunakan tombol Buka Actions untuk menjalankan test tanpa token di dashboard.');
      if (runningId || dispatching) throw new Error('Masih ada eksekusi aktif.');
      const input = JSON.parse(options.body);
      if (input.suite === 'auth' && input.confirmAuth !== true) throw new Error('Konfirmasi izin login/logout terlebih dahulu.');
      await github('/actions/workflows/test.yml/dispatches', 'POST', { ref: 'main', inputs: { suite: input.suite, profile: input.profile, confirm_auth: input.suite === 'auth' ? 'true' : 'false' } });
      dispatching = { id: crypto.randomUUID(), suite: input.suite, profile: input.profile, time: Date.now() };
      cache = null; data = { id: dispatching.id, suite: input.suite, profile: input.profile };
    } else if (url.endsWith('/cancel') && method === 'POST') {
      if (!githubToken) throw new Error('Token GitHub diperlukan untuk menghentikan Actions.');
      const run = (await load()).find(run => run.id === url.split('/')[3]);
      if (!run?.githubRunId) throw new Error('Actions belum memberikan ID eksekusi. Coba lagi atau buka Actions.');
      await github(`/actions/runs/${run.githubRunId}/cancel`, 'POST'); cache = null; data = { status: 'cancelling' };
    } else {
      const id = url.split('/').at(-1).split('?')[0];
      const runs = await load(); data = runs.find(run => run.id === id);
      if (!data && dispatching) data = runs.find(run => run.status === 'running');
      if (!data) throw new Error('Hasil tidak tersedia. Perbarui dashboard.');
    }
    return new Response(JSON.stringify(data), { status: 200, headers: { 'Content-Type': 'application/json' } });
  } catch (error) { return new Response(JSON.stringify({ error: error.message }), { status: 400, headers: { 'Content-Type': 'application/json' } }); }
};
document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('connectGithub').addEventListener('click', async () => {
    const input = document.getElementById('githubToken');
    githubToken = input.value.trim(); input.value = '';
    const status = document.getElementById('githubConnection');
    try {
      if (!githubToken) throw new Error('Isi token GitHub terlebih dahulu.');
      await github(''); cache = null; status.textContent = 'Terhubung · token hanya di memori tab';
    } catch (error) { githubToken = ''; status.textContent = error.message; }
  });
  document.getElementById('disconnectGithub').addEventListener('click', () => {
    githubToken = ''; cache = null; document.getElementById('githubToken').value = '';
    document.getElementById('githubConnection').textContent = 'Belum terhubung';
  });
});

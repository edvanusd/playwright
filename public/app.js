const $ = id => document.getElementById(id);
const labels = { passed: 'Lolos', failed: 'Gagal', timedOut: 'Timeout', skipped: 'Dilewati', pending: 'Menunggu', running: 'Berjalan', cancelled: 'Dihentikan', interrupted: 'Terputus' };
const suiteNames = { smoke: 'Smoke & validasi login', auth: 'Login & navigasi CRM' };
const profileNames = { desktop: 'Desktop', mobile: 'Mobile', both: 'Desktop & mobile' };
const viewInfo = {
  overview: ['Ringkasan', 'Pengujian, lebih terlihat.', 'Jalankan test. Temukan kendala. Lihat hasilnya dalam satu tempat.'],
  execute: ['Eksekusi test', 'Siap untuk pengujian berikutnya?', 'Pilih suite, tentukan profil browser, lalu jalankan Playwright.'],
  history: ['Riwayat eksekusi', 'Setiap run punya cerita.', 'Telusuri hasil sebelumnya dan bandingkan cakupan pengujian.'],
  guide: ['Panduan', 'Pahami hasil, bukan hanya status.', 'Cakupan, cara membaca hasil, dan batasan yang perlu diketahui.'],
};
let state = { token: '', runs: [], activeId: null };
let selectedId = null;
let selectedTest = null;
let selectedRun = null;
let detailSignature = '';
let historySignature = '';
let fetching = false;
let view = 'overview';
let notifyRun = null;
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const seconds = ms => ms == null ? '—' : ms >= 60_000 ? `${(ms / 60_000).toFixed(1)} m` : `${(ms / 1000).toFixed(1)} s`;
const date = iso => iso ? new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso)) : '—';
const badge = (status, extra = '') => `<span class="status ${escape(status)} ${extra}">${escape(labels[status] || status)}</span>`;

function navigate(next) {
  if (!viewInfo[next]) return;
  view = next;
  for (const name of Object.keys(viewInfo)) $(`view${name[0].toUpperCase()}${name.slice(1)}`).hidden = name !== next;
  document.querySelectorAll('[data-view]').forEach(button => {
    const active = button.dataset.view === next;
    button.classList.toggle('active', active);
    if (active) button.setAttribute('aria-current', 'page'); else button.removeAttribute('aria-current');
  });
  const [crumb, title, subtitle] = viewInfo[next];
  $('crumb').textContent = crumb; $('pageTitle').textContent = title; $('pageSubtitle').textContent = subtitle;
  $('openExecute').hidden = next === 'execute';
  location.hash = { overview: 'ringkasan', execute: 'eksekusi', history: 'riwayat', guide: 'panduan' }[next];
}
function notice(message, error = false) {
  $('notice').textContent = message; $('notice').hidden = !message; $('notice').classList.toggle('error', error);
}
async function api(url, options = {}) {
  const res = await fetch(url, { ...options, headers: { 'Content-Type': 'application/json', 'X-Dashboard-Token': state.token, ...(options.headers || {}) } });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Permintaan gagal.');
  return data;
}
function renderRuns() {
  const signature = JSON.stringify(state.runs);
  if (signature === historySignature) return;
  historySignature = signature;
  const row = run => `<div class="run-row"><div><strong>${escape(suiteNames[run.suite])}</strong><small>${escape(date(run.startedAt))} · ${escape(profileNames[run.profile])}${run.source === 'import' ? ' · laporan awal' : ''}</small></div><span class="run-id">#${escape(run.id.slice(0, 8))}</span>${badge(run.status)}<span class="run-score">${run.summary.passed}/${run.summary.total} lolos</span><button data-run="${escape(run.id)}" aria-label="Lihat hasil ${escape(suiteNames[run.suite])} ${escape(date(run.startedAt))}">Lihat hasil</button></div>`;
  const empty = '<div class="empty">Belum ada eksekusi. Pilih “Eksekusi baru” untuk menjalankan test pertama.</div>';
  $('recentRuns').innerHTML = state.runs.slice(0, 3).map(row).join('') || empty;
  $('historyRuns').innerHTML = state.runs.map(row).join('') || empty;
  $('historyCount').textContent = `${state.runs.length} RUN`;
}
function renderMetrics(run) {
  const s = run.summary;
  const failed = s.failed + s.timedOut;
  const evaluated = s.passed + failed;
  $('metricTotal').textContent = s.total || (run.status === 'running' ? '…' : '0');
  $('metricPassed').textContent = s.passed;
  $('metricFailed').textContent = failed;
  $('metricProfile').textContent = profileNames[run.profile];
  $('metricRate').textContent = evaluated ? `${Math.round(s.passed / evaluated * 100)}% dari test yang selesai` : run.status === 'running' ? 'Menunggu assertion selesai' : 'Tidak ada assertion yang selesai';
  $('metricFailureNote').textContent = s.timedOut ? `${s.timedOut} timeout · ${s.failed} gagal` : failed ? 'Buka detail untuk penyebabnya' : 'Tidak ada kegagalan tercatat';
  $('metricDuration').textContent = seconds(run.duration ?? (run.status === 'running' ? Date.now() - Date.parse(run.startedAt) : null));
  $('metricFinished').textContent = run.endedAt ? `Selesai ${date(run.endedAt)}` : 'Sedang berjalan';
  $('selectedMeta').innerHTML = `<strong>${escape(suiteNames[run.suite])}</strong> · #${escape(run.id.slice(0, 8))} · ${escape(date(run.startedAt))} · ${badge(run.status)}`;
  $('seedNote').hidden = !(run.source === 'import' && run.suite === 'smoke' && s.timedOut);
  const busy = state.activeId === run.id;
  $('runProgress').hidden = !busy;
  const complete = s.passed + s.failed + s.timedOut + s.skipped + s.interrupted;
    $('progressCount').textContent = s.total ? `${complete} / ${s.total} selesai` : 'Antre / menjalankan Actions';
  $('progress').max = s.total || 1; $('progress').value = complete;
  $('cancel').disabled = !busy;
  $('download').disabled = !run.id;
}
function renderMatrix() {
  if (!selectedRun) return;
  const query = $('search').value.trim().toLowerCase();
  const filter = $('statusFilter').value;
  const groups = new Map();
  for (const test of selectedRun.tests) {
    if (!groups.has(test.title)) groups.set(test.title, []);
    groups.get(test.title).push(test);
  }
  const visible = [...groups].filter(([title, tests]) => title.toLowerCase().includes(query) && (filter === 'all' || tests.some(t => filter === 'failed' ? ['failed', 'timedOut'].includes(t.status) : t.status === filter)));
  $('scenarioCount').textContent = `${visible.length} SKENARIO`;
  const cell = (tests, project) => {
    const test = tests.find(t => t.project === `${project}-chromium`);
    if (!test) return '<div class="cell missing">—</div>';
    return `<div class="cell"><button class="status ${escape(test.status)} ${test.id === selectedTest ? 'selected' : ''}" data-test="${escape(test.id)}" aria-label="Detail ${escape(test.title)}, ${project}, ${escape(labels[test.status])}">${escape(labels[test.status] || test.status)}</button><small>${test.duration ? seconds(test.duration) : ''}</small></div>`;
  };
  $('matrix').innerHTML = visible.map(([title, tests], index) => {
    const type = title.startsWith('MOCK') ? 'MOCK' : 'LIVE';
    const cleanTitle = title.replace(/^(?:LIVE AUTH|LIVE|MOCK):\s*/, '');
    return `<div class="scenario-row"><div><div class="scenario-title">${escape(cleanTitle)}</div><div class="scenario-meta"><span class="type-tag ${type === 'MOCK' ? 'mock' : ''}">${type}</span><span>${selectedRun.suite === 'auth' ? '12 LANGKAH · END-TO-END' : 'LOGIN · CHROMIUM'}</span></div></div>${cell(tests, 'desktop')}${cell(tests, 'mobile')}</div>`;
  }).join('') || `<div class="empty">${selectedRun.status === 'running' && !selectedRun.tests.length ? 'Playwright menyiapkan browser dan daftar test…' : 'Tidak ada skenario yang cocok dengan filter.'}</div>`;
}
function renderDetail() {
  if (!selectedRun) return;
  const test = selectedRun.tests.find(t => t.id === selectedTest);
  if (!test) { $('testDetail').innerHTML = '<div class="empty">Pilih status desktop atau mobile untuk melihat detail.</div>'; return; }
  const steps = test.steps?.length ? `<div class="detail-label">LANGKAH EKSEKUSI</div><ol class="steps">${test.steps.map(step => `<li><span class="step-dot ${escape(step.status)}">${step.status === 'passed' ? '✓' : step.status === 'failed' ? '!' : '·'}</span><span>${escape(step.title)}</span><small>${step.duration ? seconds(step.duration) : ''}</small></li>`).join('')}</ol>` : '';
  const result = test.error ? `<div class="detail-label">PENYEBAB KEGAGALAN</div><pre class="detail-error">${escape(test.error)}</pre>` : `<div class="detail-ok">${test.status === 'passed' ? '<strong>✓ Assertion terpenuhi.</strong>Hasil sesuai ekspektasi pada cakupan skenario ini.' : test.status === 'running' ? 'Playwright sedang memeriksa skenario ini. Hasil akan diperbarui otomatis.' : 'Test belum selesai. Tidak ada hasil assertion yang dapat disimpulkan.'}</div>`;
  const logs = (selectedRun.logs || []).slice(-20).map(line => `${new Date(line.at).toLocaleTimeString('id-ID')}  ${line.message}`).join('\n');
  $('testDetail').innerHTML = `<div class="detail-title">${escape(test.title.replace(/^(?:LIVE AUTH|LIVE|MOCK):\s*/, ''))}</div><div class="detail-meta">${badge(test.status)}<span>${test.project === 'desktop-chromium' ? 'Desktop' : 'Mobile'}</span><span>${seconds(test.duration)}</span></div>${result}${steps ? `<div class="steps-block">${steps}</div>` : ''}<details class="log-details"><summary>Log runner · ${selectedRun.logs?.length || 0} event</summary><div class="log-lines">${escape(logs || 'Tidak ada log untuk laporan impor.')}</div></details>`;
}
async function refresh() {
  if (fetching) return;
  fetching = true;
  try {
    state = await api('/api/state');
    $('runnerState').textContent = state.activeId ? 'Runner aktif' : state.runnerAvailable ? 'Runner tersedia' : 'Runner belum terpasang';
    $('runnerState').className = `status ${state.activeId ? 'running' : state.runnerAvailable ? 'passed' : 'failed'}`;
    $('runSubmit').disabled = Boolean(state.activeId) || !state.runnerAvailable;
    $('runSubmit').innerHTML = state.activeId ? 'Tunggu eksekusi aktif selesai' : '<svg><use href="#i-play"/></svg>Jalankan pengujian';
    renderRuns();
    if (notifyRun) {
      const finished = state.runs.find(run => run.id === notifyRun && run.status !== 'running');
      if (finished) {
        const message = finished.status === 'cancelled' ? 'Eksekusi dihentikan. Hasil yang sudah selesai tetap tersimpan.' : `Pengujian selesai: ${finished.summary.passed} lolos, ${finished.summary.failed + finished.summary.timedOut} gagal / timeout. Hasil tersimpan di riwayat.`;
        notice(message); notifyRun = null;
      }
    }
    if (!selectedId || !state.runs.some(r => r.id === selectedId)) selectedId = state.activeId || state.runs.find(r => r.summary.total > 0)?.id || state.runs[0]?.id;
    if (selectedId) {
      const id = selectedId;
      const run = await api(`/api/runs/${encodeURIComponent(id)}`);
      if (selectedId !== id) return;
      selectedRun = run;
      renderMetrics(run);
      const signature = JSON.stringify(run);
      if (detailSignature !== signature) {
        detailSignature = signature;
        if (!run.tests.some(t => t.id === selectedTest)) selectedTest = run.tests.find(t => ['failed', 'timedOut'].includes(t.status))?.id || run.tests[0]?.id;
        renderMatrix(); renderDetail();
      }
    }
  } catch (error) { notice(`Dashboard belum dapat diperbarui: ${error.message}`, true); }
  finally { fetching = false; }
}
function credentialsChanged() {
  const auth = $('runForm').elements.suite.value === 'auth';
  $('credentials').hidden = !auth;
  for (const id of ['username', 'password']) { $(id).disabled = true; $(id).required = false; }
  $('confirmAuth').disabled = !auth; $('confirmAuth').required = auth;
  if (!auth) { $('password').value = ''; $('confirmAuth').checked = false; }
}
document.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click', () => navigate(button.dataset.view)));
$('openExecute').addEventListener('click', () => { navigate('execute'); $('runForm').elements.suite[0].focus(); });
$('allHistory').addEventListener('click', () => navigate('history'));
$('refresh').addEventListener('click', () => { notice(''); refresh(); });
$('search').addEventListener('input', renderMatrix);
$('statusFilter').addEventListener('change', renderMatrix);
document.querySelectorAll('input[name="suite"]').forEach(input => input.addEventListener('change', credentialsChanged));
document.addEventListener('click', async event => {
  const testButton = event.target.closest('[data-test]');
  if (testButton) { selectedTest = testButton.dataset.test; renderMatrix(); renderDetail(); }
  const runButton = event.target.closest('[data-run]');
  if (runButton) { selectedId = runButton.dataset.run; selectedTest = null; detailSignature = ''; navigate('overview'); await refresh(); }
});
$('runForm').addEventListener('submit', async event => {
  event.preventDefault();
  if (state.activeId) return notice('Masih ada test berjalan. Tunggu atau hentikan test aktif.', true);
  const form = event.currentTarget;
  const suite = form.elements.suite.value;
  const payload = { suite, profile: form.elements.profile.value };
  if (suite === 'auth') payload.confirmAuth = $('confirmAuth').checked;
  $('runSubmit').disabled = true; notice('');
  try {
    const run = await api('/api/runs', { method: 'POST', body: JSON.stringify(payload) });
    notifyRun = run.id;
    selectedId = run.id; selectedTest = null; detailSignature = ''; navigate('overview');
    notice('Pengujian dimulai. Hasil diperbarui otomatis; Anda dapat menghentikan eksekusi aktif.');
    await refresh();
  } catch (error) { notice(error.message, true); }
  finally { $('password').value = ''; payload.password = ''; $('confirmAuth').checked = false; $('runSubmit').disabled = Boolean(state.activeId); }
});
$('cancel').addEventListener('click', async () => {
  if (!state.activeId || !confirm('Hentikan eksekusi ini? Test yang belum selesai akan ditandai terputus.')) return;
  $('cancel').disabled = true;
  try { await api(`/api/runs/${state.activeId}/cancel`, { method: 'POST', body: '{}' }); notice('Permintaan penghentian dikirim. Menunggu browser ditutup…'); }
  catch (error) { notice(error.message, true); }
  await refresh();
});
$('download').addEventListener('click', async () => {
  if (!selectedId) return;
  const data = await api(`/api/runs/${encodeURIComponent(selectedId)}`);
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a'); link.href = url; link.download = `universe-run-${selectedId.slice(-8)}.json`; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
function hashView() { navigate({ '#eksekusi': 'execute', '#riwayat': 'history', '#panduan': 'guide' }[location.hash] || 'overview'); }
window.addEventListener('hashchange', hashView);
credentialsChanged(); hashView(); refresh();
setInterval(refresh, 1200);

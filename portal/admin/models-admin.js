'use strict';
// 3D model management for the admin dashboard:
// GLB check, upload field (add form + edit modal), model overview and bulk upload.
// Uses helpers from portal.js (uploadModelFile, adminSetModelUrl, deleteProductFile)
// and from the admin page itself (_all, esc, toast, loadTable).

const MODEL_MAX_MB = 50; // Supabase free plan limit per file

// ── GLB check ─────────────────────────────────────────────────
// Reads header + JSON chunk, so broken or unsupported files are refused before the upload.
async function checkGLB(file) {
  const name = file.name.toLowerCase();
  if (/\.(stp|step|igs|iges|sldprt|sldasm|x_t|stl|obj|fbx|3mf|dwg|dxf)$/.test(name)) {
    return { ok: false, error: 'Dieses Format kann der Browser nicht anzeigen. Bitte als GLB exportieren. CAD-Dateien wie STEP gehören in „Download-Datei“.' };
  }
  if (name.endsWith('.gltf')) return { ok: false, error: 'Bitte als einzelne .glb-Datei exportieren (nicht .gltf).' };
  if (!name.endsWith('.glb')) return { ok: false, error: 'Nur .glb-Dateien sind möglich.' };
  if (file.size > MODEL_MAX_MB * 1048576) return { ok: false, error: `Datei ist zu groß (${fmtMB(file.size)}, maximal ${MODEL_MAX_MB} MB).` };

  try {
    const head = new DataView(await file.slice(0, 20).arrayBuffer());
    if (head.byteLength < 20 || head.getUint32(0, true) !== 0x46546C67) return { ok: false, error: 'Das ist keine gültige GLB-Datei.' };
    if (head.getUint32(4, true) !== 2) return { ok: false, error: 'Nur GLB-Version 2 wird unterstützt.' };
    if (head.getUint32(8, true) !== file.size) return { ok: false, error: 'Die Datei ist unvollständig oder beschädigt.' };
    const json = JSON.parse(await file.slice(20, 20 + head.getUint32(12, true)).text());

    const required = json.extensionsRequired || [];
    if (required.some(x => /draco|basisu|meshopt/i.test(x))) {
      return { ok: false, error: 'Die Datei ist komprimiert (Draco/Meshopt/KTX2). Bitte ohne Kompression exportieren.' };
    }
    const external = [...(json.buffers || []), ...(json.images || [])].some(x => x.uri && !x.uri.startsWith('data:'));
    if (external) return { ok: false, error: 'Das Modell verweist auf externe Dateien. Bitte alles in eine GLB-Datei einbetten.' };

    let triangles = 0;
    for (const mesh of json.meshes || []) for (const p of mesh.primitives || []) {
      const acc = json.accessors?.[p.indices ?? p.attributes?.POSITION];
      if (acc) triangles += Math.floor(acc.count / 3);
    }
    if (!triangles) return { ok: false, error: 'Die Datei enthält keine 3D-Geometrie.' };
    return { ok: true, triangles };
  } catch {
    return { ok: false, error: 'Die Datei konnte nicht gelesen werden.' };
  }
}

function fmtMB(bytes) {
  return bytes < 1048576 ? Math.ceil(bytes / 1024) + ' KB' : (bytes / 1048576).toFixed(1).replace('.', ',') + ' MB';
}
function urlFileName(url) {
  try { return decodeURIComponent(url.split('/').pop().split('?')[0]).replace(/^\d{13}_/, ''); } catch { return url; }
}

// Deletes the old file only when no other product still points to it.
async function cleanupOldModel(url, productId) {
  if (!url || _all.some(p => p.id !== productId && (p.model_url === url || p.download_url === url))) return;
  await deleteProductFile(url);
}

// ── Upload field (add form + edit modal) ──────────────────────
// The URL input stays the single source of truth, so the save functions do not change.
function createModelField(rootId, urlInputId, getProductId) {
  const root = document.getElementById(rootId);
  const urlInput = document.getElementById(urlInputId);
  root.innerHTML = `
    <div class="model-field">
      <div class="model-preview" hidden></div>
      <div class="model-drop" tabindex="0" role="button">
        <strong>GLB-Datei auswählen</strong> oder hierher ziehen
        <small>max. ${MODEL_MAX_MB} MB</small>
      </div>
      <div class="file-actions">
        <span class="file-progress" role="status"></span>
        <button type="button" class="file-upload-btn" data-act="pick" hidden>↑ Ersetzen</button>
        <button type="button" class="file-remove-btn" data-act="remove" hidden>✕ Entfernen</button>
      </div>
      <input type="file" accept=".glb" class="hidden-file">
    </div>`;
  const q = s => root.querySelector(s);
  const drop = q('.model-drop'), preview = q('.model-preview'), status = q('.file-progress'), input = q('input[type=file]');
  let busy = false, token = 0;

  function show(url, label) {
    preview.hidden = !url;
    preview.innerHTML = url ? '<model-viewer camera-controls auto-rotate shadow-intensity="1" environment-image="neutral"></model-viewer>' : '';
    if (url) preview.firstChild.setAttribute('src', url);
    drop.hidden = !!url;
    q('[data-act=pick]').hidden = q('[data-act=remove]').hidden = !url;
    status.classList.remove('is-error');
    status.textContent = label || (url ? urlFileName(url) : '');
  }
  function fail(msg) { status.classList.add('is-error'); status.textContent = msg; }

  async function take(file) {
    if (!file || busy) return;
    const my = ++token;
    const check = await checkGLB(file);
    if (my !== token) return;
    if (!check.ok) { fail(check.error); return; }
    busy = true;
    const before = urlInput.value;
    const blobUrl = URL.createObjectURL(file);
    show(blobUrl, 'Wird hochgeladen …');
    const res = await uploadModelFile(file, getProductId());
    busy = false;
    if (my !== token) return; // field was reset while uploading
    if (!res.ok) { show(before); fail('Upload fehlgeschlagen: ' + res.error); return; }
    urlInput.value = res.url;
    show(blobUrl, `${file.name} · ${fmtMB(file.size)} · ${check.triangles.toLocaleString('de-DE')} Dreiecke — wird mit „Speichern“ übernommen`);
  }

  drop.onclick = q('[data-act=pick]').onclick = () => input.click();
  drop.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } };
  input.onchange = () => { take(input.files[0]); input.value = ''; };
  q('[data-act=remove]').onclick = () => { token++; busy = false; urlInput.value = ''; show(''); };
  root.ondragover = e => { e.preventDefault(); root.classList.add('dragover'); };
  root.ondragleave = () => root.classList.remove('dragover');
  root.ondrop = e => { e.preventDefault(); root.classList.remove('dragover'); take(e.dataTransfer.files[0]); };
  urlInput.onchange = () => show(urlInput.value.trim());

  return {
    set(url) { token++; busy = false; urlInput.value = url || ''; show(url || ''); },
    isBusy: () => busy,
  };
}

// ── Model overview ────────────────────────────────────────────
function renderModelsTab() {
  const q = document.getElementById('mdl-search').value.trim().toLowerCase();
  const filter = document.getElementById('mdl-filter').value;
  const withModel = _all.filter(p => p.model_url).length;
  document.getElementById('mdl-stats').textContent = `${withModel} von ${_all.length} Produkten haben ein 3D-Modell`;

  const list = _all.filter(p =>
    (filter === 'all' || (filter === 'with') === !!p.model_url) &&
    (!q || [p.id, p.name, p.category].some(v => String(v).toLowerCase().includes(q))));
  document.getElementById('mdl-tbody').innerHTML = list.length ? list.map(p => `
    <tr data-id="${esc(p.id)}">
      <td class="td-id">${esc(p.id)}</td>
      <td class="td-clip">${esc(p.name)}</td>
      <td class="td-clip">${esc(p.category)}</td>
      <td class="td-clip">${p.model_url ? `<span class="chip-yes">✓</span> ${esc(urlFileName(p.model_url))}` : '<span class="chip-no">kein Modell</span>'}</td>
      <td><div class="tbl-actions">
        ${p.model_url ? '<button class="btn-icon" data-act="view">Ansehen</button>' : ''}
        <button class="btn-icon" data-act="upload">${p.model_url ? 'Ersetzen' : '↑ Hochladen'}</button>
        ${p.model_url ? '<button class="btn-icon danger" data-act="remove">Entfernen</button>' : ''}
      </div></td>
    </tr>`).join('') : '<tr class="empty-row"><td colspan="5">Keine Produkte gefunden.</td></tr>';
}

async function setProductModel(product, file) {
  const check = await checkGLB(file);
  if (!check.ok) return check;
  const up = await uploadModelFile(file, product.id);
  if (!up.ok) return up;
  const res = await adminSetModelUrl(product.id, up.url);
  if (!res.ok) { await deleteProductFile(up.url); return res; }
  const old = product.model_url;
  product.model_url = up.url;
  await cleanupOldModel(old, product.id);
  return { ok: true };
}

function openModelViewer(product) {
  document.getElementById('view-title').textContent = `${product.id} — ${product.name}`;
  const box = document.getElementById('view-box');
  box.innerHTML = '<model-viewer camera-controls auto-rotate shadow-intensity="1" environment-image="neutral"></model-viewer>';
  box.firstChild.addEventListener('error', () => { box.innerHTML = '<p class="view-error">Das Modell konnte nicht geladen werden. Bitte neu hochladen.</p>'; });
  box.firstChild.setAttribute('src', product.model_url);
  document.getElementById('view-modal').classList.remove('hidden');
}
function closeModelViewer() {
  document.getElementById('view-modal').classList.add('hidden');
  document.getElementById('view-box').innerHTML = '';
}

// ── Bulk upload: file name = product ID ───────────────────────
let _bulk = [], _bulkRunning = false;
const normId = s => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');

async function addBulkFiles(files) {
  if (_bulkRunning) return;
  for (const file of files) {
    const base = normId(file.name.replace(/\.[^.]+$/, ''));
    const hits = _all.filter(p => normId(p.id) === base);
    const check = await checkGLB(file);
    _bulk.push({ file, id: hits.length === 1 ? hits[0].id : '', state: check.ok ? '' : 'error', msg: check.ok ? '' : check.error });
  }
  renderBulk();
}

function renderBulk() {
  document.getElementById('bulk-box').hidden = !_bulk.length;
  const options = _all.map(p => `<option value="${esc(p.id)}">${esc(p.id)} — ${esc(p.name)}</option>`).join('');
  document.getElementById('bulk-tbody').innerHTML = _bulk.map((b, i) => {
    const p = _all.find(x => x.id === b.id);
    const msg = b.msg || (!p ? 'Bitte Produkt zuordnen' : p.model_url ? 'ersetzt das vorhandene Modell' : 'bereit');
    return `<tr data-i="${i}">
      <td class="td-clip" title="${esc(b.file.name)}">${esc(b.file.name)}</td>
      <td>${fmtMB(b.file.size)}</td>
      <td>${b.state === 'error' && !p ? '—' : `<select class="input-sm" ${b.state === 'done' || _bulkRunning ? 'disabled' : ''}><option value="">— Produkt wählen —</option>${options}</select>`}</td>
      <td class="bulk-msg ${b.state}">${esc(msg)}</td>
      <td>${b.state === 'done' || _bulkRunning ? '' : '<button class="btn-icon" data-act="drop">✕</button>'}</td>
    </tr>`;
  }).join('');
  document.querySelectorAll('#bulk-tbody tr').forEach(tr => { const s = tr.querySelector('select'); if (s) s.value = _bulk[tr.dataset.i].id; });
  const ready = bulkReady().length;
  const btn = document.getElementById('bulk-start');
  btn.disabled = !ready || _bulkRunning;
  btn.textContent = _bulkRunning ? 'Wird hochgeladen …' : `${ready} ${ready === 1 ? 'Modell' : 'Modelle'} hochladen`;
}

const bulkReady = () => _bulk.filter(b => b.id && b.state === '');

async function startBulk() {
  const jobs = bulkReady();
  const ids = jobs.map(b => b.id);
  const dup = ids.find((id, i) => ids.indexOf(id) !== i);
  if (dup) { toast(`Für ${dup} sind mehrere Dateien ausgewählt`, true); return; }
  const replace = jobs.filter(b => _all.find(p => p.id === b.id)?.model_url).length;
  if (replace && !confirm(`${replace} vorhandene 3D-Modelle werden ersetzt. Fortfahren?`)) return;

  _bulkRunning = true;
  let done = 0;
  for (const b of jobs) {
    b.msg = 'Wird hochgeladen …'; renderBulk();
    const res = await setProductModel(_all.find(p => p.id === b.id), b.file);
    b.state = res.ok ? 'done' : 'error';
    b.msg = res.ok ? 'Hochgeladen ✓' : 'Fehler: ' + res.error;
    if (res.ok) done++;
  }
  _bulkRunning = false;
  renderBulk(); renderModelsTab(); renderTable(_all);
  toast(`${done} von ${jobs.length} Modellen hochgeladen`, done < jobs.length);
}

// ── Wiring ────────────────────────────────────────────────────
const addModelField  = createModelField('add-model-field', 'f-model', () => document.getElementById('f-id').value.trim() || 'misc');
const editModelField = createModelField('modal-model-field', 'm-model', () => document.getElementById('m-id').value || 'misc');

(() => {
  const $ = id => document.getElementById(id);
  let rowTarget = null;

  $('mdl-tbody').onclick = async e => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (!act) return;
    const product = _all.find(p => p.id === e.target.closest('tr').dataset.id);
    if (act === 'view') openModelViewer(product);
    if (act === 'upload') { rowTarget = product; $('mdl-row-input').click(); }
    if (act === 'remove') {
      if (!confirm(`3D-Modell von ${product.id} entfernen? Die Datei wird gelöscht.`)) return;
      const old = product.model_url;
      const res = await adminSetModelUrl(product.id, null);
      if (!res.ok) { toast('Fehler: ' + res.error, true); return; }
      product.model_url = null;
      await cleanupOldModel(old, product.id);
      toast('3D-Modell entfernt'); renderModelsTab(); renderTable(_all);
    }
  };
  $('mdl-row-input').onchange = async e => {
    const file = e.target.files[0]; e.target.value = '';
    if (!file || !rowTarget) return;
    toast('Wird hochgeladen …');
    const res = await setProductModel(rowTarget, file);
    toast(res.ok ? '3D-Modell hochgeladen ✓' : res.error, !res.ok);
    if (res.ok) { renderModelsTab(); renderTable(_all); }
  };

  const drop = $('bulk-drop');
  drop.onclick = () => $('bulk-input').click();
  drop.ondragover = e => { e.preventDefault(); drop.classList.add('dragover'); };
  drop.ondragleave = () => drop.classList.remove('dragover');
  drop.ondrop = e => { e.preventDefault(); drop.classList.remove('dragover'); addBulkFiles([...e.dataTransfer.files]); };
  $('bulk-input').onchange = e => { const f = [...e.target.files]; e.target.value = ''; addBulkFiles(f); };
  $('bulk-tbody').onchange = e => { const b = _bulk[e.target.closest('tr').dataset.i]; b.id = e.target.value; renderBulk(); };
  $('bulk-tbody').onclick = e => { if (e.target.dataset.act === 'drop') { _bulk.splice(e.target.closest('tr').dataset.i, 1); renderBulk(); } };
  $('bulk-start').onclick = startBulk;
  $('bulk-clear').onclick = () => { if (!_bulkRunning) { _bulk = []; renderBulk(); } };
  $('mdl-search').oninput = $('mdl-filter').onchange = renderModelsTab;
})();

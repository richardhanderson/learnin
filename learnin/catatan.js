// ===== Catatan =====
// Guest  : disimpan sementara di browser (sessionStorage), hilang saat tab ditutup.
// Login  : disimpan permanen di Supabase (tabel notes dan topics).

const GUEST_KEY = 'learnin_catatan';
const guestStore = window.sessionStorage;
const $ = (id) => document.getElementById(id);
const el = {
  list: $('list'), listEmpty: $('list-empty'),
  editorBox: $('editor-box'), editorEmpty: $('editor-empty'),
  title: $('title'), body: $('body'), status: $('status'),
  search: $('search'), topics: $('topics'), topicSelect: $('topic-select'), topicWrap: $('topic-wrap'),
  topicForm: $('topic-form'), topicInput: $('topic-input'), btnDelTopic: $('btn-del-topic'), btnEditTopic: $('btn-edit-topic'), topicSubmit: $('topic-submit'), toolbar: $('toolbar'), imgInput: $('img-input'),
  flash: $('flash'), recent: $('recent-list')
};

let user = null;          // null = guest
let notes = [];
let topics = [];
let activeId = null;
let activeTopic = 'all';  // 'all' | 'none' | id topik
let query = '';
let timer = null;
let dirty = null;         // catatan yang belum tersimpan

const nowISO = () => new Date().toISOString();
const getActive = () => notes.find((n) => n.id === activeId);
const setStatus = (t) => { el.status.textContent = t; };

function formatDate(iso) {
  return new Date(iso).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}
function showFlash(text) {
  el.flash.textContent = text;
  el.flash.hidden = false;
  setTimeout(() => { el.flash.hidden = true; }, 7000);
}

// ---------- Guest ----------
function normalize(n) {
  const t = n.updated_at || new Date(n.updated || Date.now()).toISOString();
  return { id: String(n.id), title: n.title || '', content: n.content ?? n.body ?? '', topic_id: null, created_at: n.created_at || t, updated_at: t };
}
function guestLoad() {
  try { return (JSON.parse(guestStore.getItem(GUEST_KEY)) || []).map(normalize); }
  catch { return []; }
}
function guestSave() {
  try { guestStore.setItem(GUEST_KEY, JSON.stringify(notes)); } catch { /* abaikan */ }
}

// ---------- Memuat data ----------
async function loadAll() {
  if (!user) { notes = guestLoad(); topics = []; return; }
  const [t, n] = await Promise.all([
    sb.from('topics').select('*').order('created_at'),
    sb.from('notes').select('*').order('updated_at', { ascending: false })
  ]);
  if (t.error || n.error) throw (t.error || n.error);
  topics = t.data;
  notes = n.data;
  await importGuestNotes();
}

// Catatan sementara (guest) dipindahkan ke akun saat pertama kali masuk
async function importGuestNotes() {
  const g = guestLoad().filter((n) => n.title.trim() || textOf(n.content));
  if (!g.length) return;
  const rows = g.map((n) => ({ title: n.title, content: n.content, updated_at: n.updated_at }));
  const { data, error } = await sb.from('notes').insert(rows).select();
  if (error) return;
  guestStore.removeItem(GUEST_KEY);
  notes = [...data, ...notes];
  showFlash(g.length + ' catatan sementara sudah dipindahkan ke akunmu.');
}

// ---------- Tampilan ----------
function visibleNotes() {
  const q = query.trim().toLowerCase();
  return notes
    .filter((n) => {
      const okTopic = activeTopic === 'all' || (activeTopic === 'none' ? !n.topic_id : n.topic_id === activeTopic);
      const okQuery = !q || (n.title + ' ' + textOf(n.content)).toLowerCase().includes(q);
      return okTopic && okQuery;
    })
    .sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at));
}

function renderList() {
  const items = visibleNotes();
  el.list.textContent = '';
  el.listEmpty.hidden = items.length > 0;
  el.listEmpty.textContent = notes.length ? 'Tidak ada catatan yang cocok.' : 'Belum ada catatan. Klik Catatan baru untuk mulai.';

  items.forEach((note) => {
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'note-item' + (note.id === activeId ? ' active' : '');

    const title = document.createElement('strong');
    title.textContent = note.title.trim() || 'Tanpa judul';
    const preview = document.createElement('span');
    preview.textContent = textOf(note.content).slice(0, 60) || 'Catatan kosong';
    const date = document.createElement('small');
    date.textContent = formatDate(note.updated_at);
    const topic = topics.find((t) => t.id === note.topic_id);
    if (topic) {
      const tag = document.createElement('em');
      tag.className = 'tag';
      tag.textContent = topic.name;
      date.append(tag);
    }
    btn.append(title, preview, date);
    btn.addEventListener('click', () => openNote(note.id, true));
    li.append(btn);
    el.list.append(li);
  });
  renderRecent();
}

function renderTopics() {
  el.topics.textContent = '';
  const addChip = (label, value) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip' + (activeTopic === value ? ' active' : '');
    b.textContent = label;
    b.setAttribute('aria-pressed', String(activeTopic === value));
    b.addEventListener('click', () => setTopic(value));
    el.topics.append(b);
  };
  addChip('Semua', 'all');
  if (user) {
    addChip('Tanpa topik', 'none');
    topics.forEach((t) => addChip(t.name, t.id));
  }
  const plus = document.createElement('button');
  plus.type = 'button';
  plus.className = 'chip add';
  if (user) {
    plus.textContent = '+ Topik';
    plus.addEventListener('click', () => openTopicForm('add'));
  } else {
    plus.innerHTML = '+ Topik <svg class="lock"><use href="#i-lock"/></svg>';
    plus.dataset.locked = 'fitur Topik';
  }
  el.topics.append(plus);
  const topicSelected = user && topics.some((t) => t.id === activeTopic);
  el.btnDelTopic.hidden = !topicSelected;
  el.btnEditTopic.hidden = !topicSelected;

  // pilihan topik di editor
  el.topicWrap.hidden = !user;
  el.topicSelect.textContent = '';
  el.topicSelect.add(new Option('Tanpa topik', ''));
  topics.forEach((t) => el.topicSelect.add(new Option(t.name, t.id)));
  const n = getActive();
  el.topicSelect.value = (n && n.topic_id) || '';
}

function renderEditor() {
  const note = getActive();
  el.editorBox.hidden = !note;
  el.editorEmpty.hidden = !!note;
  if (note) {
    el.title.value = note.title;
    el.body.innerHTML = toEditorHtml(note.content);
    setStatus('Tersimpan');
  }
  renderTopics();
}

function setupSearch() {
  el.search.value = '';
  if (user) {
    el.search.readOnly = false;
    el.search.placeholder = 'Cari judul atau isi catatan';
    delete el.search.dataset.locked;
  } else {
    el.search.readOnly = true;
    el.search.placeholder = 'Cari catatan (masuk dulu untuk memakai pencarian)';
    el.search.dataset.locked = 'pencarian catatan';
  }
}

// ---------- Terakhir dibuka ----------
const MAX_RECENT = 5;

function recentNotes() {
  return notes
    .filter((n) => n.last_opened_at)
    .sort((a, b) => new Date(b.last_opened_at) - new Date(a.last_opened_at))
    .slice(0, MAX_RECENT);
}

function renderRecent() {
  el.recent.textContent = '';
  if (!user) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'recent-empty';
    b.dataset.locked = 'catatan terakhir dibuka';
    b.innerHTML = 'Masuk untuk melihat catatan yang terakhir kamu buka <svg class="lock"><use href="#i-lock"/></svg>';
    el.recent.append(b);
    return;
  }
  const items = recentNotes();
  if (!items.length) {
    const p = document.createElement('p');
    p.className = 'recent-empty';
    p.textContent = 'Catatan yang kamu buka akan muncul di sini, jadi mudah dibuka lagi.';
    el.recent.append(p);
    return;
  }
  items.forEach((note) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'recent-card' + (note.id === activeId ? ' active' : '');
    const title = document.createElement('strong');
    title.textContent = note.title.trim() || 'Tanpa judul';
    const preview = document.createElement('span');
    preview.textContent = textOf(note.content).slice(0, 50) || 'Catatan kosong';
    const when = document.createElement('small');
    when.textContent = 'Dibuka ' + formatDate(note.last_opened_at);
    b.append(title, preview, when);
    b.addEventListener('click', () => openFromRecent(note.id));
    el.recent.append(b);
  });
}

function recordOpen(id) {
  const note = notes.find((n) => n.id === id);
  if (!note || !user) return;
  const top = recentNotes()[0];
  if (top && top.id === id) return;           // sudah yang terbaru
  note.last_opened_at = nowISO();
  renderRecent();
  sb.from('notes').update({ last_opened_at: note.last_opened_at }).eq('id', id).then(() => {});
}

function openFromRecent(id) {
  // pastikan catatannya terlihat di daftar (hapus filter/pencarian bila perlu)
  if (!visibleNotes().some((n) => n.id === id)) {
    activeTopic = 'all';
    query = '';
    el.search.value = '';
  }
  openNote(id, true);
}

// ---------- Aksi catatan ----------
function openNote(id, record = false) {
  flush();
  activeId = id;
  if (record && id) {
    recordOpen(id);
    // di layar kecil editor ada di bawah daftar, jadi geser ke sana
    if (window.matchMedia('(max-width:860px)').matches) el.editorBox.scrollIntoView({ block: 'nearest' });
  }
  renderList();
  renderEditor();
}

async function newNote() {
  flush();
  const topic_id = topics.some((t) => t.id === activeTopic) ? activeTopic : null;
  let note;
  if (user) {
    const { data, error } = await sb.from('notes').insert({ title: '', content: '', topic_id, last_opened_at: nowISO() }).select().single();
    if (error) { showFlash('Gagal membuat catatan. Coba lagi.'); return; }
    note = data;
  } else {
    const t = nowISO();
    note = { id: String(Date.now()), title: '', content: '', topic_id: null, created_at: t, updated_at: t, last_opened_at: null };
  }
  notes.unshift(note);
  if (!user) guestSave();
  query = '';
  el.search.value = '';
  openNote(note.id);
  el.title.focus();
}

async function doSave(note) {
  if (!user) { guestSave(); setStatus('Tersimpan'); return; }
  setStatus('Menyimpan…');
  const { error } = await sb.from('notes')
    .update({ title: note.title, content: note.content, topic_id: note.topic_id, updated_at: note.updated_at })
    .eq('id', note.id);
  setStatus(error ? 'Gagal menyimpan. Periksa koneksi.' : 'Tersimpan');
}

function flush() {
  clearTimeout(timer);
  if (!dirty) return Promise.resolve();
  const n = dirty;
  dirty = null;
  return doSave(n);
}

function markEdited(note) {
  note.updated_at = nowISO();
  dirty = note;
  setStatus('Menyimpan…');
  clearTimeout(timer);
  timer = setTimeout(flush, user ? 700 : 150);
  renderList();
}

function onEdit() {
  const note = getActive();
  if (!note) return;
  note.title = el.title.value;
  if (el.body.innerHTML === '<br>' || el.body.innerHTML === '<div><br></div>') el.body.innerHTML = '';
  note.content = sanitize(el.body.innerHTML);
  markEdited(note);
}

async function deleteActive() {
  const note = getActive();
  if (!note) return;
  if (!confirm('Hapus catatan ini? Tindakan ini tidak bisa dibatalkan.')) return;
  clearTimeout(timer);
  dirty = null;
  if (user) {
    const { error } = await sb.from('notes').delete().eq('id', note.id);
    if (error) { showFlash('Gagal menghapus catatan. Coba lagi.'); return; }
  }
  notes = notes.filter((n) => n.id !== note.id);
  if (!user) guestSave();
  activeId = null;
  openNote(null);
}

// ---------- Aksi topik ----------
function setTopic(value) {
  closeTopicForm();
  activeTopic = value;
  renderTopics();
  renderList();
}

async function addTopic(name) {
  name = name.trim();
  if (!name || !user) return;
  const exist = topics.find((t) => t.name.toLowerCase() === name.toLowerCase());
  if (exist) { setTopic(exist.id); return; }
  const { data, error } = await sb.from('topics').insert({ name }).select().single();
  if (error) { showFlash('Gagal membuat topik. Coba lagi.'); return; }
  topics.push(data);
  setTopic(data.id);
}

async function deleteTopic() {
  const topic = topics.find((t) => t.id === activeTopic);
  if (!topic) return;
  if (!confirm('Hapus topik "' + topic.name + '"? Catatan di dalamnya tidak ikut terhapus.')) return;
  const { error } = await sb.from('topics').delete().eq('id', topic.id);
  if (error) { showFlash('Gagal menghapus topik. Coba lagi.'); return; }
  topics = topics.filter((t) => t.id !== topic.id);
  notes.forEach((n) => { if (n.topic_id === topic.id) n.topic_id = null; });
  setTopic('all');
  renderEditor();
}

// ---------- Form topik (tambah / ubah nama) ----------
let topicMode = 'add';

function openTopicForm(mode) {
  topicMode = mode;
  const t = topics.find((x) => x.id === activeTopic);
  el.topicInput.value = mode === 'edit' && t ? t.name : '';
  el.topicSubmit.textContent = mode === 'edit' ? 'Simpan' : 'Tambah';
  el.topicForm.hidden = false;
  el.topicInput.focus();
  el.topicInput.select();
}

function closeTopicForm() {
  topicMode = 'add';
  el.topicInput.value = '';
  el.topicForm.hidden = true;
}

async function renameTopic(name) {
  const topic = topics.find((t) => t.id === activeTopic);
  name = name.trim();
  if (!topic || !name || name === topic.name) return;
  if (topics.some((t) => t.id !== topic.id && t.name.toLowerCase() === name.toLowerCase())) {
    showFlash('Nama topik itu sudah dipakai.');
    return;
  }
  const { error } = await sb.from('topics').update({ name }).eq('id', topic.id);
  if (error) { showFlash('Gagal mengubah nama topik. Coba lagi.'); return; }
  topic.name = name;
  renderTopics();
  renderList();
}

// ---------- Isi catatan: HTML aman + teks biasa ----------
const HTML_HINT = /<\/?(b|i|u|em|strong|div|p|br|span|ul|ol|li|font|h3|img)[\s>\/]/i;
const ALLOWED_TAGS = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'BR', 'P', 'DIV', 'UL', 'OL', 'LI', 'H3']);
const DROP_TAGS = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'LINK', 'META', 'SVG', 'MATH']);
const textCache = new Map();
const IMG_BUCKET = 'note-images';
const IMG_PREFIX = (typeof SUPABASE_URL !== 'undefined' ? SUPABASE_URL : '') + '/storage/v1/object/public/' + IMG_BUCKET + '/';

function escapeHtml(t) {
  return t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// Buang semua tag/atribut yang tidak diizinkan. Hanya stabilo (background-color) yang boleh lewat.
function cleanNode(node) {
  [...node.childNodes].forEach((ch) => {
    if (ch.nodeType === 3) return;
    if (ch.nodeType !== 1) { ch.remove(); return; }
    cleanNode(ch);
    const tag = ch.tagName;
    if (DROP_TAGS.has(tag)) { ch.remove(); return; }
    if (tag === 'IMG') {
      const src = ch.getAttribute('src') || '';
      if (!src.startsWith(IMG_PREFIX)) { ch.remove(); return; }
      [...ch.attributes].forEach((a) => ch.removeAttribute(a.name));
      ch.setAttribute('src', src);
      ch.setAttribute('alt', 'Gambar catatan');
      ch.setAttribute('loading', 'lazy');
      return;
    }
    if (tag === 'SPAN' || tag === 'FONT') {
      const bg = (ch.style && ch.style.backgroundColor) || '';
      if (bg && bg !== 'transparent' && /^(rgb|#)/i.test(bg)) {
        const span = document.createElement('span');
        span.style.backgroundColor = bg;
        span.append(...ch.childNodes);
        ch.replaceWith(span);
      } else {
        ch.replaceWith(...ch.childNodes);
      }
      return;
    }
    if (!ALLOWED_TAGS.has(tag)) { ch.replaceWith(...ch.childNodes); return; }
    [...ch.attributes].forEach((a) => ch.removeAttribute(a.name));
  });
}

function sanitize(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  cleanNode(doc.body);
  return doc.body.innerHTML;
}

function toEditorHtml(content) {
  if (!content) return '';
  if (HTML_HINT.test(content)) return sanitize(content);
  return escapeHtml(content).replace(/\n/g, '<br>');   // catatan lama (teks biasa)
}

// Teks polos untuk pratinjau dan pencarian
function textOf(content) {
  if (!content) return '';
  if (textCache.has(content)) return textCache.get(content);
  let t;
  if (HTML_HINT.test(content)) {
    const spaced = content.replace(/<\/(div|p|li|h3)>|<br\s*\/?>/gi, ' ');
    t = new DOMParser().parseFromString(spaced, 'text/html').body.textContent;
  } else {
    t = content;
  }
  t = t.replace(/\s+/g, ' ').trim();
  if (!t && /<img/i.test(content)) t = '[Gambar]';
  if (textCache.size > 500) textCache.clear();
  textCache.set(content, t);
  return t;
}

// ---------- Toolbar format teks ----------
const HL_COLOR = '#FFE066';
const CMD = { bold: 'bold', italic: 'italic', underline: 'underline', ul: 'insertUnorderedList', ol: 'insertOrderedList' };

function isHighlighted() {
  const v = (document.queryCommandValue('hiliteColor') || document.queryCommandValue('backColor') || '').replace(/\s/g, '').toLowerCase();
  return v === 'rgb(255,224,102)' || v === '#ffe066';
}

function setupToolbar() {
  el.toolbar.classList.toggle('locked', !user);
  el.toolbar.querySelectorAll('[data-fmt]').forEach((b) => {
    if (user) delete b.dataset.locked;
    else b.dataset.locked = b.dataset.fmt === 'image' ? 'sisipkan gambar' : 'format teks';
  });
}

function updateToolbar() {
  el.toolbar.querySelectorAll('[data-fmt]').forEach((b) => {
    let on = false;
    try { on = b.dataset.fmt === 'highlight' ? isHighlighted() : document.queryCommandState(CMD[b.dataset.fmt]); } catch { /* abaikan */ }
    b.setAttribute('aria-pressed', String(on));
  });
}

function applyFormat(fmt) {
  if (fmt === 'image') { pickImage(); return; }
  el.body.focus();
  document.execCommand('styleWithCSS', false, false);
  if (fmt === 'highlight') {
    const value = isHighlighted() ? 'transparent' : HL_COLOR;
    document.execCommand('styleWithCSS', false, true);
    if (!document.execCommand('hiliteColor', false, value)) document.execCommand('backColor', false, value);
    document.execCommand('styleWithCSS', false, false);
  } else {
    document.execCommand(CMD[fmt]);
  }
  onEdit();
  updateToolbar();
}

// ---------- Sisipkan gambar (Supabase Storage) ----------
let savedRange = null;

function pickImage() {
  const sel = document.getSelection();
  savedRange = sel.rangeCount && el.body.contains(sel.anchorNode) ? sel.getRangeAt(0).cloneRange() : null;
  el.imgInput.click();
}

// Kecilkan gambar (maks. 1400 px) dan ubah ke JPEG supaya hemat penyimpanan
async function compressImage(file, maxSide = 1400) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('gagal'))), 'image/jpeg', 0.85));
}

function insertImageUrl(url) {
  el.body.focus();
  const sel = document.getSelection();
  sel.removeAllRanges();
  if (savedRange) sel.addRange(savedRange);
  else {
    const r = document.createRange();
    r.selectNodeContents(el.body);
    r.collapse(false);
    sel.addRange(r);
  }
  document.execCommand('insertImage', false, url);
  onEdit();
}

async function uploadImage(file) {
  if (!user || !file) return;
  if (!file.type.startsWith('image/')) { showFlash('File harus berupa gambar.'); return; }
  if (file.size > 15 * 1024 * 1024) { showFlash('Gambar terlalu besar. Maksimal 15 MB.'); return; }
  setStatus('Mengunggah gambar…');
  try {
    const blob = await compressImage(file);
    const path = user.id + '/' + crypto.randomUUID() + '.jpg';
    const { error } = await sb.storage.from(IMG_BUCKET).upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000' });
    if (error) throw error;
    const { data } = sb.storage.from(IMG_BUCKET).getPublicUrl(path);
    insertImageUrl(data.publicUrl);
  } catch {
    setStatus('Gagal mengunggah gambar');
    showFlash('Gagal mengunggah gambar. Pastikan bucket note-images sudah dibuat di Supabase, lalu coba lagi.');
  }
}

// ---------- Event ----------
$('btn-new').addEventListener('click', newNote);
$('btn-delete').addEventListener('click', deleteActive);
el.title.addEventListener('input', onEdit);
el.body.addEventListener('input', onEdit);
el.search.addEventListener('input', () => { if (user) { query = el.search.value; renderList(); } });
el.topicSelect.addEventListener('change', () => {
  const note = getActive();
  if (!note) return;
  note.topic_id = el.topicSelect.value || null;
  markEdited(note);
});
el.topicForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = el.topicInput.value;
  if (topicMode === 'edit') await renameTopic(name);
  else await addTopic(name);
  closeTopicForm();
});
$('topic-cancel').addEventListener('click', closeTopicForm);
el.btnEditTopic.addEventListener('click', () => openTopicForm('edit'));
el.btnDelTopic.addEventListener('click', deleteTopic);
el.imgInput.addEventListener('change', () => {
  const file = el.imgInput.files[0];
  el.imgInput.value = '';
  uploadImage(file);
});
el.toolbar.addEventListener('mousedown', (e) => { if (e.target.closest('[data-fmt]')) e.preventDefault(); });
el.toolbar.addEventListener('click', (e) => {
  const b = e.target.closest('[data-fmt]');
  if (b && user) applyFormat(b.dataset.fmt);
});
el.body.addEventListener('keydown', (e) => {
  if (!user && (e.ctrlKey || e.metaKey) && ['b', 'i', 'u'].includes(e.key.toLowerCase())) e.preventDefault();
});
el.body.addEventListener('paste', (e) => {      // tempel sebagai teks biasa agar bersih
  e.preventDefault();
  const t = (e.clipboardData || window.clipboardData).getData('text/plain');
  document.execCommand('insertText', false, t);
});
el.body.addEventListener('drop', (e) => e.preventDefault());
document.addEventListener('selectionchange', () => {
  if (!user || el.editorBox.hidden) return;
  const sel = document.getSelection();
  if (sel.anchorNode && el.body.contains(sel.anchorNode)) updateToolbar();
});
window.addEventListener('pagehide', flush);
document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });

// ---------- Mulai ----------
async function init() {
  activeId = null; activeTopic = 'all'; query = ''; dirty = null;
  closeTopicForm();
  setupToolbar();
  el.listEmpty.hidden = false;
  el.listEmpty.textContent = 'Memuat catatan…';
  el.list.textContent = '';
  setupSearch();
  try { await loadAll(); }
  catch { notes = []; topics = []; showFlash('Gagal memuat catatan. Muat ulang halaman.'); }
  renderTopics();
  openNote(null);   // sengaja tidak membuka catatan otomatis
}

(async function boot() {
  if (window.sb) {
    const { data } = await sb.auth.getSession();
    user = (data.session && data.session.user) || null;
    sb.auth.onAuthStateChange((_event, session) => {
      const u = (session && session.user) || null;
      if ((u && u.id) === (user && user.id)) return;   // tidak ada perubahan akun
      user = u;
      setTimeout(init, 0);
    });
  }
  init();
})();

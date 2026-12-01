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
  topicForm: $('topic-form'), topicInput: $('topic-input'), btnDelTopic: $('btn-del-topic'),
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
  const g = guestLoad().filter((n) => n.title.trim() || n.content.trim());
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
      const okQuery = !q || (n.title + ' ' + n.content).toLowerCase().includes(q);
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
    preview.textContent = note.content.trim().slice(0, 60) || 'Catatan kosong';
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
    plus.addEventListener('click', () => { el.topicForm.hidden = false; el.topicInput.focus(); });
  } else {
    plus.innerHTML = '+ Topik <svg class="lock"><use href="#i-lock"/></svg>';
    plus.dataset.locked = 'fitur Topik';
  }
  el.topics.append(plus);
  el.btnDelTopic.hidden = !(user && topics.some((t) => t.id === activeTopic));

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
    el.body.value = note.content;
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
    preview.textContent = note.content.trim().slice(0, 50) || 'Catatan kosong';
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
  note.content = el.body.value;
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
  const next = visibleNotes()[0];
  activeId = null;
  openNote(next ? next.id : null);
}

// ---------- Aksi topik ----------
function setTopic(value) {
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
  await addTopic(el.topicInput.value);
  el.topicInput.value = '';
  el.topicForm.hidden = true;
});
$('topic-cancel').addEventListener('click', () => { el.topicInput.value = ''; el.topicForm.hidden = true; });
el.btnDelTopic.addEventListener('click', deleteTopic);
window.addEventListener('pagehide', flush);
document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });

// ---------- Mulai ----------
async function init() {
  activeId = null; activeTopic = 'all'; query = ''; dirty = null;
  el.topicForm.hidden = true;
  el.listEmpty.hidden = false;
  el.listEmpty.textContent = 'Memuat catatan…';
  el.list.textContent = '';
  setupSearch();
  try { await loadAll(); }
  catch { notes = []; topics = []; showFlash('Gagal memuat catatan. Muat ulang halaman.'); }
  renderTopics();
  const first = visibleNotes()[0];
  openNote(first ? first.id : null);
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

// ====== Pengaturan penyimpanan ======
// sessionStorage = hilang saat tab ditutup (sesuai "penyimpanan sementara").
// Kalau ingin bertahan walau browser ditutup, ganti menjadi: window.localStorage
const storage = window.sessionStorage;
const KEY = 'learnin_catatan';

// ====== Elemen halaman ======
const $ = (id) => document.getElementById(id);
const listEl = $('list'), listEmpty = $('list-empty');
const editorBox = $('editor-box'), editorEmpty = $('editor-empty');
const titleEl = $('title'), bodyEl = $('body'), statusEl = $('status');

// ====== Data ======
let notes = loadNotes();   // daftar semua catatan
let activeId = null;       // id catatan yang sedang dibuka

function loadNotes() {
  try { return JSON.parse(storage.getItem(KEY)) || []; }
  catch { return []; }
}
function saveNotes() {
  try { storage.setItem(KEY, JSON.stringify(notes)); }
  catch { statusEl.textContent = 'Gagal menyimpan'; }
}
const getActive = () => notes.find((n) => n.id === activeId);

function formatDate(ms) {
  return new Date(ms).toLocaleString('id-ID', {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'
  });
}

// ====== Tampilan ======
function renderList() {
  listEl.textContent = '';
  listEmpty.hidden = notes.length > 0;

  notes.forEach((note) => {
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'note-item' + (note.id === activeId ? ' active' : '');

    const title = document.createElement('strong');
    title.textContent = note.title.trim() || 'Tanpa judul';
    const preview = document.createElement('span');
    preview.textContent = note.body.trim().slice(0, 60) || 'Catatan kosong';
    const date = document.createElement('small');
    date.textContent = formatDate(note.updated);

    btn.append(title, preview, date);
    btn.addEventListener('click', () => openNote(note.id));
    li.append(btn);
    listEl.append(li);
  });
}

function renderEditor() {
  const note = getActive();
  editorBox.hidden = !note;
  editorEmpty.hidden = !!note;
  if (note) {
    titleEl.value = note.title;
    bodyEl.value = note.body;
    statusEl.textContent = 'Tersimpan';
  }
}

// ====== Aksi ======
function openNote(id) {
  activeId = id;
  renderList();
  renderEditor();
}

function newNote() {
  const note = { id: String(Date.now()), title: '', body: '', updated: Date.now() };
  notes.unshift(note);          // taruh di paling atas
  saveNotes();
  openNote(note.id);
  titleEl.focus();
}

function updateActive() {
  const note = getActive();
  if (!note) return;
  note.title = titleEl.value;
  note.body = bodyEl.value;
  note.updated = Date.now();
  saveNotes();
  statusEl.textContent = 'Tersimpan';
  renderList();
}

function deleteActive() {
  if (!getActive()) return;
  if (!confirm('Hapus catatan ini? Tindakan ini tidak bisa dibatalkan.')) return;
  notes = notes.filter((n) => n.id !== activeId);
  saveNotes();
  openNote(notes.length ? notes[0].id : null);
}

// ====== Pasang tombol & ketikan ======
$('btn-new').addEventListener('click', newNote);
$('btn-delete').addEventListener('click', deleteActive);
titleEl.addEventListener('input', updateActive);
bodyEl.addEventListener('input', updateActive);

// ====== Mulai ======
openNote(notes.length ? notes[0].id : null);

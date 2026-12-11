// Halaman Tryout dan Tryout saya.
// Semua aturan (waktu, urutan subtes, penilaian) dijalankan di server lewat fungsi database.
(function () {
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const LETTERS = ['A', 'B', 'C', 'D', 'E'];
  const IMG_PREFIX = (typeof SUPABASE_URL !== 'undefined' ? SUPABASE_URL : '') + '/storage/v1/object/public/content-images/';
  const view = $('view');
  const page = document.body.dataset.page;          // 'tryout' atau 'tryout-saya'
  const MODE_TEXT = {
    langsung: 'Subtes berjalan berurutan tanpa jeda, seperti UTBK asli.',
    jeda: 'Ada waktu istirahat di antara subtes.',
    fleksibel: 'Tiap subtes punya tombol Mulai sendiri. Boleh dikerjakan kapan saja, bebas urutan.'
  };
  const TIMER_WARN = {
    langsung: 'Pewaktu akan langsung berjalan dan tidak bisa dihentikan sampai waktu subtes habis atau kamu mengumpulkannya. Subtes berikutnya langsung dimulai setelahnya.',
    jeda: 'Begitu sebuah subtes dimulai, pewaktunya berjalan dan tidak bisa dihentikan sampai waktu habis atau kamu mengumpulkannya. Menutup halaman tidak menghentikan waktu.',
    fleksibel: 'Pewaktu sebuah subtes berjalan setelah subtes itu dimulai. Kamu bisa menekan "Simpan dan keluar" untuk menjeda waktu dan melanjutkannya kapan saja.'
  };
  const TYPE_LABEL = { pilihan_ganda: 'Pilihan ganda', pg_kompleks: 'Pilihan ganda kompleks', isian: 'Isian singkat' };
  const setExam = (on) => {
    document.body.classList.toggle('exam-mode', on);
    if (!on && document.fullscreenElement) document.exitFullscreen().catch(() => {});
  };
  let user = null, lastUid, timers = [];

  const fmtDate = (iso) => new Date(iso).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const clock = (sec) => {
    sec = Math.max(0, Math.floor(sec));
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    const mm = String(m).padStart(2, '0'), ss = String(s).padStart(2, '0');
    return h ? h + ':' + mm + ':' + ss : mm + ':' + ss;
  };
  const clearTimers = () => { timers.forEach(clearInterval); timers = []; };
  const every = (fn, ms) => { timers.push(setInterval(fn, ms)); };
  const msg = (e) => (e && e.message) || 'Terjadi kendala. Coba lagi.';
  const rpc = (name, args) => sb.rpc(name, args).then((r) => { if (r.error) throw r.error; return r.data; });
  const percent = (c, t) => (t ? Math.round((c / t) * 100) : 0);

  function backBtn(label, fn) {
    const b = el('button', 'btn btn-ghost back', label);
    b.type = 'button';
    b.addEventListener('click', fn);
    return b;
  }
  const toList = () => { clearTimers(); location.hash = ''; };

  function gateCard() {
    const c = el('div', 'gate-card');
    c.append(el('h2', '', 'Masuk untuk membuka Tryout'),
      el('p', '', 'Cukup masuk agar skor dan riwayat tryoutmu tersimpan dan bisa kamu lihat lagi kapan saja.'));
    [['Masuk', 'masuk', 'btn btn-solid btn-lg'], ['Daftar', 'daftar', 'btn btn-outline btn-lg']].forEach(([t, a, cls]) => {
      const l = el('a', cls, t); l.href = '#'; l.dataset.auth = a; c.append(l);
    });
    return c;
  }

  const windowState = (t) => {
    const now = Date.now();
    if (now < new Date(t.starts_at)) return ['soon', 'Akan dibuka'];
    if (now > new Date(t.ends_at)) return ['done', 'Sudah ditutup'];
    return ['open', 'Sedang dibuka'];
  };

  function tryoutCard(t, extra) {
    const [cls, label] = windowState(t);
    const card = el('article', 'tcard');
    const info = el('div', 'tinfo');
    info.append(el('span', 'status ' + cls, label),
      el('span', 'status ' + (t.access === 'berbayar' ? 'paid' : 'free'), t.access === 'berbayar' ? 'Berbayar' : 'Gratis'),
      el('h2', '', t.title));
    if (t.description) info.append(el('p', '', t.description));
    info.append(el('p', '', 'Bisa dikerjakan ' + fmtDate(t.starts_at) + ' sampai ' + fmtDate(t.ends_at)));
    if (extra) info.append(el('p', 'extra', extra));
    const open = el('a', 'btn btn-solid', 'Buka');
    open.href = 'tryout.html#' + t.id;
    card.append(info, open);
    return card;
  }

  async function balanceBar() {
    try {
      const b = await rpc('get_my_balance');
      const bar = el('div', 'bal');
      const parts = (b.tokens || []).map((x) => 'Token ' + x.name + ': ' + x.balance + ' (berlaku sampai ' + fmtDate(x.ends_at) + ')');
      if (b.video_until) parts.push('Akses video sampai ' + fmtDate(b.video_until));
      bar.append(el('span', '', parts.length ? parts.join('   |   ') : 'Kamu belum punya token atau akses video.'));
      const l = el('a', 'btn btn-ghost', 'Lihat paket'); l.href = 'paket.html';
      bar.append(l);
      return bar;
    } catch (e) { return null; }
  }

  // ---------- Daftar ----------
  async function renderCatalog() {
    const bar = await balanceBar();
    if (bar) view.append(bar);
    const { data, error } = await sb.from('tryouts').select('*').eq('published', true).order('starts_at');
    if (error) throw error;
    if (!data.length) { view.append(el('p', 'info', 'Belum ada tryout yang dijadwalkan. Pantau terus ya!')); return; }
    const grid = el('div', 'tgrid');
    data.forEach((t) => grid.append(tryoutCard(t)));
    view.append(grid);
  }

  async function renderMine() {
    const bar = await balanceBar();
    if (bar) view.append(bar);
    const [tr, at, en] = await Promise.all([
      sb.from('tryouts').select('*').eq('published', true).order('starts_at'),
      sb.from('tryout_attempts').select('tryout_id, status, correct, total'),
      sb.from('entitlements').select('item_id').eq('item_type', 'tryout')
    ]);
    if (tr.error) throw tr.error;
    const att = new Map((at.data || []).map((a) => [a.tryout_id, a]));
    const own = new Set((en.data || []).map((e) => e.item_id));
    const mine = tr.data.filter((t) => t.access === 'gratis' || own.has(t.id) || att.has(t.id));
    if (!mine.length) { view.append(el('p', 'info', 'Belum ada tryout di sini. Tryout gratis dan yang kamu beli akan muncul di halaman ini.')); return; }
    const grid = el('div', 'tgrid');
    mine.forEach((t) => {
      const a = att.get(t.id);
      const note = !a ? 'Belum dikerjakan'
        : a.status === 'selesai' ? 'Selesai: benar ' + a.correct + ' dari ' + a.total + ' (' + percent(a.correct, a.total) + '%)'
        : 'Sedang dikerjakan';
      grid.append(tryoutCard(t, note));
    });
    view.append(grid);
  }

  // ---------- Detail ----------
  async function showTryout(id) {
    const { data: t, error } = await sb.from('tryouts').select('*').eq('id', id).maybeSingle();
    if (error || !t) throw new Error('Tryout tidak ditemukan.');
    const { data: att } = await sb.from('tryout_attempts').select('id').eq('tryout_id', id).maybeSingle();
    if (att) return showState(t, att.id);
    return showIntro(t);
  }

  async function showIntro(t) {
    setExam(false);
    view.textContent = '';
    view.append(backBtn('← Semua tryout', toList));
    const card = el('div', 'tcard intro');
    const info = el('div', 'tinfo');
    info.append(el('h2', '', t.title));
    if (t.description) info.append(el('p', '', t.description));
    info.append(el('p', '', MODE_TEXT[t.mode]));
    info.append(el('p', '', 'Bisa dikerjakan ' + fmtDate(t.starts_at) + ' sampai ' + fmtDate(t.ends_at)));
    card.append(info);
    view.append(card);
    const warn = el('div', 'warn');
    warn.append(el('strong', '', 'Perhatian tentang pewaktu'), el('p', '', TIMER_WARN[t.mode]));
    view.append(warn);

    const { data: secs } = await sb.from('tryout_sections').select('*').eq('tryout_id', t.id).order('position');
    const list = el('ul', 'sec-list');
    (secs || []).forEach((s) => {
      const li = el('li');
      li.append(el('strong', '', s.title), el('span', '', s.duration_minutes + ' menit'));
      list.append(li);
    });
    if (secs && secs.length) view.append(list);

    let blocked = '', cost = 0, needPaket = false;
    const [cls] = windowState(t);
    if (cls === 'soon') blocked = 'Tryout ini belum dibuka.';
    else if (cls === 'done') blocked = 'Tryout ini sudah ditutup.';
    else if (t.access === 'berbayar') {
      const { data: ent } = await sb.from('entitlements').select('id').eq('item_type', 'tryout').eq('item_id', t.id).maybeSingle();
      if (!ent) {
        cost = t.token_cost;
        let have = 0;
        try {
          const b = await rpc('get_my_balance');
          const m = (b.tokens || []).find((x) => x.season_id === t.season_id);
          have = m ? m.balance : 0;
        } catch (e) { /* abaikan */ }
        info.append(el('p', 'extra', 'Tryout ini memakai ' + cost + ' token. Token kamu untuk musim ini: ' + have + '.'));
        if (have < cost) { blocked = 'Token belum cukup untuk memulai tryout ini.'; needPaket = true; }
      }
    }
    const start = el('button', 'btn btn-solid btn-lg', 'Mulai tryout');
    start.type = 'button';
    start.disabled = !!blocked;
    start.addEventListener('click', async () => {
      const lines = [];
      if (t.mode === 'langsung') lines.push(TIMER_WARN.langsung);
      if (cost) lines.push('Tryout ini akan memakai ' + cost + ' token.');
      if (lines.length && !confirm(lines.join('\n\n') + '\n\nLanjutkan?')) return;
      start.disabled = true;
      try {
        const attemptId = await rpc('start_tryout', { p_tryout: t.id });
        await showState(t, attemptId);
      } catch (e) { start.disabled = false; alert(msg(e)); }
    });
    view.append(start);
    if (blocked) view.append(el('p', 'note', blocked));
    if (needPaket) { const l = el('a', 'btn btn-outline', 'Lihat paket token'); l.href = 'paket.html'; view.append(l); }
  }

  // ---------- Status pengerjaan ----------
  async function showState(t, attemptId) {
    clearTimers();
    setExam(false);
    const st = await rpc('get_attempt_state', { p_attempt: attemptId });
    const offset = Date.parse(st.server_now) - Date.now();
    const now = () => Date.now() + offset;

    const running = st.sections.find((s) => s.started_at && !s.submitted_at);
    if (running && st.status === 'berjalan' && st.mode === 'langsung') return enterExam(t, attemptId, running, st.mode);

    view.textContent = '';
    view.append(backBtn('← Semua tryout', toList));
    view.append(el('h2', 'state-title', st.title));
    if (st.status === 'selesai') {
      const sum = el('div', 'gate-card result');
      sum.append(el('h2', '', 'Tryout selesai'),
        el('p', '', 'Benar ' + st.correct + ' dari ' + st.total + ' soal (' + percent(st.correct, st.total) + '%).'));
      view.append(sum);
    } else {
      view.append(el('p', 'info', MODE_TEXT[st.mode]));
      const warn = el('div', 'warn');
      warn.append(el('strong', '', 'Perhatian tentang pewaktu'), el('p', '', TIMER_WARN[st.mode]));
      view.append(warn);
    }

    const waits = [];
    const grid = el('div', 'tgrid');
    st.sections.forEach((s) => {
      const card = el('article', 'tcard');
      const info = el('div', 'tinfo');
      info.append(el('h2', '', s.title), el('p', '', s.question_count + ' soal, ' + s.duration_minutes + ' menit'));
      const act = el('div', 'sec-act');

      if (s.submitted_at) {
        info.append(el('p', 'extra', 'Selesai: benar ' + s.correct + ' dari ' + s.total));
        const rv = el('button', 'btn btn-ghost', 'Pembahasan');
        rv.type = 'button';
        rv.addEventListener('click', () => showReview(t, attemptId, s).catch((e) => alert(msg(e))));
        act.append(rv);
      } else if (st.status !== 'berjalan') {
        info.append(el('p', 'extra', 'Tidak dikerjakan'));
      } else if (s.started_at) {
        const left = el('span', 'extra');
        if (s.paused) left.textContent = 'Dijeda, sisa waktu ' + clock(s.remaining_seconds);
        else {
          const upd = () => { left.textContent = 'Sisa waktu ' + clock((Date.parse(s.deadline) - now()) / 1000); };
          upd(); every(upd, 500);
        }
        const go = el('button', 'btn btn-solid', 'Lanjutkan');
        go.type = 'button';
        go.addEventListener('click', () => enterExam(t, attemptId, s, st.mode).catch((e) => alert(msg(e))));
        act.append(left, go);
      } else {
        const go = el('button', 'btn btn-solid', 'Mulai');
        go.type = 'button';
        const begin = async () => {
          if (!confirm(TIMER_WARN[st.mode] + '\n\nMulai subtes "' + s.title + '" sekarang?')) return;
          go.disabled = true;
          try {
            await rpc('start_section', { p_attempt: attemptId, p_section: s.id });
            await enterExam(t, attemptId, s, st.mode);
          } catch (e) { go.disabled = false; alert(msg(e)); }
        };
        go.addEventListener('click', begin);
        if (st.mode !== 'fleksibel' && !s.prev_done) {
          go.disabled = true; go.textContent = 'Selesaikan subtes sebelumnya';
        } else if (st.mode === 'jeda' && s.available_at && now() < Date.parse(s.available_at)) {
          go.disabled = true;
          waits.push({ go, at: Date.parse(s.available_at) });
        }
        act.append(go);
      }
      card.append(info, act);
      grid.append(card);
    });
    view.append(grid);

    if (waits.length) {
      const tick = () => waits.forEach((w) => {
        const left = (w.at - now()) / 1000;
        if (left > 0) w.go.textContent = 'Jeda ' + clock(left);
        else { w.go.disabled = false; w.go.textContent = 'Mulai'; }
      });
      tick(); every(tick, 500);
    }

    if (st.status === 'berjalan') {
      const fin = el('button', 'btn btn-ghost', 'Selesaikan tryout sekarang');
      fin.type = 'button';
      fin.addEventListener('click', async () => {
        if (!confirm('Selesaikan tryout? Subtes yang belum dikerjakan dihitung 0.')) return;
        try { await rpc('finish_attempt', { p_attempt: attemptId }); await showState(t, attemptId); }
        catch (e) { alert(msg(e)); }
      });
      view.append(fin);
    }
  }

  // ---------- Mengerjakan satu subtes ----------
  async function enterExam(t, attemptId, sec, mode) {
    clearTimers();
    const data = await rpc('get_section', { p_attempt: attemptId, p_section: sec.id });
    setExam(true);
    const offset = Date.parse(data.server_now) - Date.now();
    const deadline = Date.parse(data.deadline);
    const qs = data.questions;
    const answers = new Map();
    qs.forEach((q) => { if (q.saved !== null && q.saved !== undefined) answers.set(q.id, q.saved); });
    let idx = 0, done = false;
    const dirty = new Set();
    let saveTimer;

    view.textContent = '';
    const bar = el('div', 'exam-bar');
    const timer = el('span', 'exam-timer');
    const saveState = el('span', 'save-state', '');
    const fs = el('button', 'btn btn-ghost bar-btn', 'Layar penuh');
    fs.type = 'button';
    fs.addEventListener('click', () => {
      if (document.fullscreenElement) document.exitFullscreen();
      else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
    });
    bar.append(el('strong', '', sec.title), timer, saveState, fs);
    if (mode === 'fleksibel') {
      const out = el('button', 'btn btn-outline bar-btn', 'Simpan dan keluar');
      out.type = 'button';
      out.addEventListener('click', saveExit);
      bar.append(out);
    }
    const main = el('div', 'exam-main');
    const qBox = el('div', 'exam-q');
    const nav = el('div', 'exam-nav');
    main.append(qBox, nav);
    const foot = el('div', 'exam-foot');
    const prev = el('button', 'btn btn-ghost', 'Sebelumnya');
    const next = el('button', 'btn btn-ghost', 'Berikutnya');
    const submit = el('button', 'btn btn-solid', 'Kumpulkan subtes');
    [prev, next, submit].forEach((b) => { b.type = 'button'; });
    foot.append(prev, next, submit);
    view.append(bar, main, foot);

    const remaining = () => (deadline - (Date.now() + offset)) / 1000;

    async function flush() {
      clearTimeout(saveTimer);
      const ids = [...dirty];
      dirty.clear();
      if (!ids.length) return;
      saveState.textContent = 'Menyimpan…';
      try {
        await Promise.all(ids.map((id) => {
          const v = answers.has(id) ? answers.get(id) : null;
          return rpc('save_answer', { p_attempt: attemptId, p_question: id, p_answer: v });
        }));
        saveState.textContent = 'Tersimpan';
      } catch (e) { ids.forEach((i) => dirty.add(i)); saveState.textContent = 'Gagal menyimpan, mencoba lagi…'; }
    }
    const touch = (id) => { dirty.add(id); clearTimeout(saveTimer); saveTimer = setTimeout(flush, 600); drawNav(); };

    function drawNav() {
      nav.textContent = '';
      qs.forEach((q, i) => {
        const b = el('button', 'nav-n' + (i === idx ? ' cur' : '') + (answers.has(q.id) ? ' ans' : ''), String(i + 1));
        b.type = 'button';
        b.setAttribute('aria-label', 'Soal ' + (i + 1) + (answers.has(q.id) ? ', sudah dijawab' : ''));
        b.addEventListener('click', () => { idx = i; draw(); });
        nav.append(b);
      });
    }

    function draw() {
      const q = qs[idx];
      qBox.textContent = '';
      qBox.append(el('p', 'exam-no', 'Soal ' + (idx + 1) + ' dari ' + qs.length), el('p', 'qtext', q.question));
      if (q.image_url && q.image_url.startsWith(IMG_PREFIX)) {
        const img = el('img', 'qimg'); img.src = q.image_url; img.alt = 'Gambar soal'; qBox.append(img);
      }
      const hint = { pilihan_ganda: 'Pilih satu jawaban.', pg_kompleks: 'Pilih semua jawaban yang benar.', isian: 'Ketik jawabanmu.' }[q.qtype];
      qBox.append(el('p', 'type-hint', hint));
      const box = el('div', 'choices');
      if (q.qtype === 'isian') {
        const f = el('input', 'fill');
        f.type = 'text'; f.autocomplete = 'off'; f.setAttribute('aria-label', 'Jawabanmu');
        f.value = typeof answers.get(q.id) === 'string' ? answers.get(q.id) : '';
        f.addEventListener('input', () => { const v = f.value.trim(); if (v) answers.set(q.id, v); else answers.delete(q.id); touch(q.id); });
        box.append(f);
      } else {
        const cur = new Set(Array.isArray(answers.get(q.id)) ? answers.get(q.id) : []);
        const btns = [];
        (q.options || []).forEach((opt, i) => {
          const b = el('button', 'choice-btn' + (cur.has(i) ? ' picked' : ''));
          b.type = 'button';
          b.setAttribute('aria-pressed', String(cur.has(i)));
          b.append(el('span', 'letter', LETTERS[i]), el('span', '', opt));
          b.addEventListener('click', () => {
            if (q.qtype === 'pilihan_ganda') cur.clear();
            if (cur.has(i)) cur.delete(i); else cur.add(i);
            btns.forEach((x, j) => { x.classList.toggle('picked', cur.has(j)); x.setAttribute('aria-pressed', String(cur.has(j))); });
            if (cur.size) answers.set(q.id, [...cur].sort((a, b2) => a - b2)); else answers.delete(q.id);
            touch(q.id);
          });
          btns.push(b); box.append(b);
        });
      }
      qBox.append(box);
      prev.disabled = idx === 0;
      next.disabled = idx === qs.length - 1;
      drawNav();
    }

    async function finish(auto) {
      if (done) return;
      if (!auto) {
        const left = qs.filter((q) => !answers.has(q.id)).length;
        if (!confirm((left ? left + ' soal belum dijawab. ' : '') + 'Kumpulkan subtes ini? Jawaban tidak bisa diubah lagi.')) return;
      }
      done = true; clearTimers();
      submit.disabled = prev.disabled = next.disabled = true;
      saveState.textContent = 'Mengumpulkan…';
      try {
        await flush();
        await rpc('submit_section', { p_attempt: attemptId, p_section: sec.id });
        if (mode === 'langsung') {
          const st = await rpc('get_attempt_state', { p_attempt: attemptId });
          const nextSec = st.sections.find((s) => !s.started_at && s.prev_done);
          if (st.status === 'berjalan' && nextSec) {
            await rpc('start_section', { p_attempt: attemptId, p_section: nextSec.id });
            return enterExam(t, attemptId, nextSec, mode);
          }
        }
      } catch (e) { /* waktu habis: server sudah menilai sendiri */ }
      return showState(t, attemptId);
    }

    async function saveExit() {
      if (done) return;
      done = true; clearTimers();
      saveState.textContent = 'Menyimpan…';
      try {
        await flush();
        if (dirty.size) throw new Error('Jawaban belum tersimpan. Periksa koneksimu lalu coba lagi.');
        await rpc('pause_section', { p_attempt: attemptId, p_section: sec.id });
      } catch (e) {
        alert(msg(e));
        return enterExam(t, attemptId, sec, mode);
      }
      return showState(t, attemptId);
    }

    prev.addEventListener('click', () => { idx = Math.max(0, idx - 1); draw(); });
    next.addEventListener('click', () => { idx = Math.min(qs.length - 1, idx + 1); draw(); });
    submit.addEventListener('click', () => finish(false));
    every(() => {
      const r = remaining();
      timer.textContent = 'Sisa waktu ' + clock(r);
      timer.classList.toggle('low', r < 300);
      if (r <= 0) finish(true);
    }, 250);
    every(() => { if (dirty.size) flush(); }, 5000);
    if (!qs.length) qBox.append(el('p', 'info', 'Subtes ini belum punya soal.'));
    else draw();
  }

  // ---------- Pembahasan ----------
  async function showReview(t, attemptId, sec) {
    const rows = await rpc('get_review', { p_attempt: attemptId, p_section: sec.id });
    clearTimers();
    setExam(false);
    view.textContent = '';
    view.append(backBtn('← Kembali', () => showState(t, attemptId)));
    const answered = (q) => q.yours !== null && q.yours !== undefined;
    const bar = el('div', 'exam-bar review-bar');
    bar.append(el('strong', '', 'Pembahasan: ' + sec.title),
      el('span', 'exam-timer', 'Benar ' + rows.filter((q) => q.ok).length + ' dari ' + rows.length));
    const main = el('div', 'exam-main');
    const qBox = el('div', 'exam-q');
    const nav = el('div', 'exam-nav review');
    main.append(qBox, nav);
    const foot = el('div', 'exam-foot');
    const prev = el('button', 'btn btn-ghost', 'Sebelumnya');
    const next = el('button', 'btn btn-ghost', 'Berikutnya');
    [prev, next].forEach((b) => { b.type = 'button'; });
    foot.append(prev, next);
    view.append(bar, main, foot);
    let idx = 0;

    const fmtAns = (q, v) => {
      if (v === null || v === undefined) return 'Tidak dijawab';
      if (q.qtype === 'isian') return String(v);
      return (v || []).map((i) => LETTERS[i] + '. ' + (q.options[i] || '')).join('; ') || 'Tidak dijawab';
    };

    function drawNav() {
      nav.textContent = '';
      rows.forEach((q, i) => {
        const state = answered(q) ? (q.ok ? ' ok' : ' bad') : '';
        const b = el('button', 'nav-n' + state + (i === idx ? ' cur' : ''), String(i + 1));
        b.type = 'button';
        b.setAttribute('aria-label', 'Soal ' + (i + 1) + (answered(q) ? (q.ok ? ', benar' : ', salah') : ', tidak dijawab'));
        b.addEventListener('click', () => { idx = i; draw(); });
        nav.append(b);
      });
    }

    function draw() {
      const q = rows[idx];
      qBox.textContent = '';
      const meta = el('div', 'qmeta');
      meta.append(el('span', 'tag', TYPE_LABEL[q.qtype] || 'Pilihan ganda'));
      if (q.topic) meta.append(el('span', 'tag', q.topic));
      if (q.subtopic) meta.append(el('span', 'tag', q.subtopic));
      qBox.append(meta, el('p', 'exam-no', 'Soal ' + (idx + 1) + ' dari ' + rows.length), el('p', 'qtext', q.question));
      if (q.image_url && q.image_url.startsWith(IMG_PREFIX)) {
        const img = el('img', 'qimg'); img.src = q.image_url; img.alt = 'Gambar soal'; qBox.append(img);
      }
      const box = el('div', 'choices');
      if (q.qtype === 'isian') {
        box.append(el('p', '', 'Jawabanmu: ' + fmtAns(q, q.yours)), el('p', '', 'Jawaban yang benar: ' + (q.answer_keys || []).join(' atau ')));
      } else {
        const mine = new Set(Array.isArray(q.yours) ? q.yours : []);
        const want = new Set(q.qtype === 'pilihan_ganda' ? [q.answer] : (q.answer_keys || []));
        (q.options || []).forEach((opt, i) => {
          const b = el('button', 'choice-btn');
          b.type = 'button'; b.disabled = true;
          b.append(el('span', 'letter', LETTERS[i]), el('span', '', opt));
          if (want.has(i) && (mine.has(i) || q.qtype === 'pilihan_ganda')) b.classList.add('right');
          else if (want.has(i)) b.classList.add('missed');
          else if (mine.has(i)) b.classList.add('wrong');
          box.append(b);
        });
      }
      qBox.append(box);
      const verdict = !answered(q) ? ['', 'Tidak dijawab.'] : q.ok ? ['ok', 'Jawabanmu benar.'] : ['no', 'Jawabanmu belum tepat.'];
      qBox.append(el('p', 'verdict ' + verdict[0], verdict[1]));
      const ex = el('div', 'explain');
      ex.append(el('b', '', 'Pembahasan'), document.createTextNode(q.explanation || 'Belum ada pembahasan untuk soal ini.'));
      qBox.append(ex);
      prev.disabled = idx === 0;
      next.disabled = idx === rows.length - 1;
      drawNav();
    }

    prev.addEventListener('click', () => { idx = Math.max(0, idx - 1); draw(); });
    next.addEventListener('click', () => { idx = Math.min(rows.length - 1, idx + 1); draw(); });
    if (rows.length) draw();
    else qBox.append(el('p', 'info', 'Subtes ini tidak punya soal.'));
  }

  // ---------- Jalur halaman ----------
  async function route() {
    clearTimers();
    setExam(false);
    view.textContent = '';
    if (!user) { view.append(gateCard()); return; }
    const id = page === 'tryout' ? decodeURIComponent(location.hash.slice(1)) : '';
    document.querySelectorAll('.page-title, .lead').forEach((e) => { e.hidden = !!id; });
    try {
      if (id) await showTryout(id);
      else if (page === 'tryout-saya') await renderMine();
      else await renderCatalog();
    } catch (e) { view.textContent = ''; view.append(el('p', 'info', msg(e))); }
  }

  if (!window.sb) { view.append(gateCard()); return; }
  window.addEventListener('hashchange', route);
  sb.auth.onAuthStateChange((_e, session) => {
    user = session && session.user ? session.user : null;
    const uid = user ? user.id : null;
    if (uid === lastUid) return;
    lastUid = uid;
    setTimeout(route, 0);
  });
})();

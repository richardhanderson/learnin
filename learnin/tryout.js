// Halaman Tryout dan Tryout saya.
// Semua aturan (waktu, urutan subtes, penilaian, kapan pembahasan terbuka) dijalankan di server.
(function () {
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const LETTERS = ['A', 'B', 'C', 'D', 'E'];
  const IMG_PREFIX = (typeof SUPABASE_URL !== 'undefined' ? SUPABASE_URL : '') + '/storage/v1/object/public/content-images/';
  const view = $('view');
  const page = document.body.dataset.page;          // 'tryout' atau 'tryout-saya'
  const MODE_TEXT = {
    langsung: 'Subtes berjalan berurutan tanpa jeda, seperti UTBK asli.',
    jeda: 'Subtes berjalan berurutan seperti UTBK asli, dengan waktu istirahat di antara subtes.',
    fleksibel: 'Tiap subtes punya tombol Mulai sendiri. Boleh dikerjakan kapan saja, bebas urutan.'
  };
  const TIMER_WARN = {
    langsung: 'Pewaktu akan langsung berjalan dan tidak bisa dihentikan sampai waktu subtes habis atau kamu mengumpulkannya. Subtes berikutnya langsung dimulai setelahnya.',
    jeda: 'Pewaktu subtes pertama langsung berjalan dan tidak bisa dihentikan sampai waktu habis atau kamu mengumpulkannya. Di antara subtes ada waktu istirahat; kamu boleh melanjutkan lebih cepat.',
    fleksibel: 'Pewaktu sebuah subtes berjalan setelah subtes itu dimulai. Kamu bisa menekan "Simpan dan keluar" untuk menjeda waktu dan melanjutkannya kapan saja.'
  };
  const TYPE_LABEL = { pilihan_ganda: 'Pilihan ganda', pg_kompleks: 'Pilihan ganda kompleks', isian: 'Isian singkat', benar_salah: 'Benar–salah', lemah_kuat: 'Memperlemah–memperkuat' };
  const TF = { benar_salah: ['Benar', 'Salah'], lemah_kuat: ['Memperlemah', 'Memperkuat'] };
  const isTF = (t) => t === 'benar_salah' || t === 'lemah_kuat';
  const tfWant = (q) => {
    const keys = (q.answer_keys || []).map(Number);
    return (q.options || []).map((_, i) => (keys.includes(i) ? 0 : 1));
  };
  const fmtHtml = (node, text) => (window.MathFmt ? MathFmt.set(node, text) : (node.textContent = text || '', node));
  const imgPanel = (url, alt) => (window.MathFmt ? MathFmt.imagePanel(url, alt) : (() => { const i = el('img', 'qimg'); i.src = url; i.alt = alt; return i; })());
  const imgPos = (p) => (p === 'atas' || p === 'bawah' ? p : 'tengah');
  const STATUS_OPTS = [['Berlangsung', 'open'], ['Berlalu', 'done'], ['Akan datang', 'soon']];
  let statusPick = 'Berlangsung';

  let user = null, lastUid, timers = [], cleanups = [];
  let examActive = false, examHash = '', examMode = '', skipNext = false;

  const setExam = (on) => {
    document.body.classList.toggle('exam-mode', on);
    examActive = on;
    if (!on && document.fullscreenElement) document.exitFullscreen().catch(() => {});
  };
  const fmtDate = (iso) => new Date(iso).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const clock = (sec) => {
    sec = Math.max(0, Math.floor(sec));
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    const mm = String(m).padStart(2, '0'), ss = String(s).padStart(2, '0');
    return h ? h + ':' + mm + ':' + ss : mm + ':' + ss;
  };
  const clearTimers = () => {
    timers.forEach(clearInterval); timers = [];
    cleanups.forEach((fn) => fn()); cleanups = [];
  };
  const every = (fn, ms) => { timers.push(setInterval(fn, ms)); };
  const msg = (e) => (e && e.message) || 'Terjadi kendala. Coba lagi.';
  const rpc = (name, args) => sb.rpc(name, args).then((r) => { if (r.error) throw r.error; return r.data; });
  const percent = (c, t) => (t ? Math.round((c / t) * 100) : 0);
  const fmtScore = (n) => (n === null || n === undefined ? '-' : Number(n).toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));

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

  function guestBar() {
    const c = el('div', 'gate-card');
    c.append(el('h2', '', 'Ingin ikut tryout?'),
      el('p', '', 'Kamu bisa melihat semua tryout di bawah ini. Untuk mendaftar dan mengerjakan, masuk atau buat akun terlebih dahulu.'));
    [['Masuk', 'masuk', 'btn btn-solid'], ['Daftar', 'daftar', 'btn btn-outline']].forEach(([t, a, cls]) => {
      const l = el('a', cls, t); l.href = '#'; l.dataset.auth = a; c.append(l);
    });
    return c;
  }

  const windowState = (t) => {
    const now = Date.now();
    if (now < new Date(t.starts_at)) return ['soon', 'Akan datang'];
    if (now > new Date(t.ends_at)) return ['done', 'Berlalu'];
    return ['open', 'Berlangsung'];
  };

  // ---------- Saldo token ----------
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

  // ---------- Daftar tryout dengan pilihan status ----------
  function tryoutCard(t, att, reg) {
    const [cls, label] = windowState(t);
    const done = att && att.status === 'selesai';
    const card = el('article', 'tcard' + (done ? ' taken' : ''));
    const info = el('div', 'tinfo');
    const badges = el('div', 'badges');
    badges.append(el('span', 'status ' + cls, label),
      el('span', 'status ' + (t.access === 'berbayar' ? 'paid' : 'free'), t.access === 'berbayar' ? 'Berbayar' : 'Gratis'));
    if (att) badges.append(el('span', 'status ' + (done ? 'taken' : 'going'), done ? 'Sudah dikerjakan' : 'Sedang dikerjakan'));
    else if (reg) badges.append(el('span', 'status taken', 'Terdaftar'));
    info.append(badges, el('h2', '', t.title));
    if (t.description) info.append(el('p', '', t.description));
    info.append(el('p', '', 'Bisa dikerjakan ' + fmtDate(t.starts_at) + ' sampai ' + fmtDate(t.ends_at)));
    if (done) info.append(el('p', 'extra', 'Skor ' + fmtScore(att.score) + ' dari 1000 (benar ' + att.correct + ' dari ' + att.total + ')'));

    let action;
    if (att || cls !== 'done') {
      action = el('a', 'btn btn-solid', done ? 'Lihat hasil' : att ? 'Lanjutkan' : reg ? 'Buka' : 'Lihat dan daftar');
      action.href = 'tryout.html#' + t.id;
    } else {
      action = el('button', 'btn btn-solid', 'Sudah berlalu');
      action.type = 'button';
      action.disabled = true;
    }
    card.append(info, action);
    return card;
  }

  function renderFiltered(all, att, regs, emptyAll) {
    if (!all.length) { view.append(el('p', 'info', emptyAll)); return; }
    const bar = el('div', 'filters one');
    const cb = makeCombo('Status', 'Semua status');
    cb.setOptions(STATUS_OPTS.map((o) => o[0]));
    cb.setValue(statusPick);
    const out = el('div');
    const order = {
      open: (a, b) => new Date(a.ends_at) - new Date(b.ends_at),
      soon: (a, b) => new Date(a.starts_at) - new Date(b.starts_at),
      done: (a, b) => new Date(b.ends_at) - new Date(a.ends_at)
    };
    function draw() {
      const hit = STATUS_OPTS.find((o) => o[0] === cb.value);
      const key = hit ? hit[1] : '';
      const items = all.filter((t) => !key || windowState(t)[0] === key)
        .sort(key ? order[key] : order.open);
      out.textContent = '';
      if (!items.length) {
        out.append(el('p', 'info', 'Tidak ada tryout dengan status "' + cb.value + '". Pilih status lain di atas.'));
        return;
      }
      out.append(el('p', 'info', items.length + ' tryout'));
      const grid = el('div', 'tgrid');
      items.forEach((t) => grid.append(tryoutCard(t, att.get(t.id), regs.has(t.id))));
      out.append(grid);
    }
    cb.onChange = (v) => { statusPick = v; draw(); };
    bar.append(cb.el);
    view.append(bar, out);
    draw();
  }

  async function myAttempts() {
    const { data } = await sb.from('tryout_attempts').select('tryout_id, status, correct, total, score');
    return new Map((data || []).map((a) => [a.tryout_id, a]));
  }
  async function myRegs() {
    const { data } = await sb.from('tryout_registrations').select('tryout_id');
    const set = new Set((data || []).map((r) => r.tryout_id));
    // Tryout yang ada di akun siswa: dari admin, kuota gratis tahunan, atau link.
    const acc = await sb.from('tryout_access').select('tryout_id, status');
    (acc.data || []).forEach((a) => { if (a.status !== 'ditolak') set.add(a.tryout_id); });
    return set;
  }

  async function renderCatalog() {
    let att = new Map(), regs = new Set();
    if (user) {
      const bar = await balanceBar();
      if (bar) view.append(bar);
      await rpc('ensure_tahunan_access').catch(() => {});
      [att, regs] = await Promise.all([myAttempts(), myRegs()]);
    } else {
      view.append(guestBar());
    }
    const tr = await sb.from('tryouts').select('*').eq('published', true).eq('visibility', 'publik').order('starts_at');
    if (tr.error) throw tr.error;
    renderFiltered(tr.data, att, regs, 'Belum ada tryout yang dijadwalkan. Pantau terus ya!');
  }

  async function renderMine() {
    const bar = await balanceBar();
    if (bar) view.append(bar);
    await rpc('ensure_tahunan_access').catch(() => {});
    const [att, regs] = await Promise.all([myAttempts(), myRegs()]);
    const ids = [...new Set([...regs, ...att.keys()])];
    let data = [];
    if (ids.length) {
      const tr = await sb.from('tryouts').select('*').eq('published', true).in('id', ids).order('starts_at');
      if (tr.error) throw tr.error;
      data = tr.data;
    }
    renderFiltered(data, att, regs, 'Belum ada tryout di sini. Buka menu Tryout, pilih tryout, lalu tekan Daftar.');
  }

  // ---------- Detail ----------
  async function showTryout(id, key) {
    let claimNote = '';
    if (key && user) {
      // Link tryout tersembunyi berfungsi seperti admin yang menambahkan tryout ke akun siswa.
      try {
        await rpc('claim_tryout_link', { p_tryout: id, p_token: key });
        claimNote = 'Link berhasil dipakai. Tryout ini sudah ditambahkan ke akunmu dan tercatat di menu Tryout saya. Status: menunggu verifikasi admin.';
        history.replaceState(null, '', location.pathname + location.search + '#' + id);
      } catch (e) { alert('Link tidak bisa dipakai: ' + msg(e)); }
    }
    const { data: t, error } = await sb.from('tryouts').select('*').eq('id', id).maybeSingle();
    if (error || !t) throw new Error('Tryout tidak ditemukan.');
    if (user) {
      const { data: att } = await sb.from('tryout_attempts').select('id').eq('tryout_id', id).maybeSingle();
      if (att) return showState(t, att.id);
    }
    return showIntro(t, claimNote);
  }

  async function showIntro(t, justRegistered) {
    setExam(false);
    view.textContent = '';
    view.append(backBtn('← Semua tryout', toList));
    const [cls] = windowState(t);
    let reg = null, access = null;
    if (user) {
      const regRes = await sb.from('tryout_registrations').select('tryout_id').eq('tryout_id', t.id).maybeSingle();
      reg = regRes.data;
      const accRes = await sb.from('tryout_access').select('status, source').eq('tryout_id', t.id).maybeSingle();
      access = accRes.data && accRes.data.status !== 'ditolak' ? accRes.data : null;
    }

    const card = el('div', 'tcard intro');
    const info = el('div', 'tinfo');
    const badges = el('div', 'badges');
    badges.append(el('span', 'status ' + cls, windowState(t)[1]),
      el('span', 'status ' + (t.access === 'berbayar' ? 'paid' : 'free'), t.access === 'berbayar' ? 'Berbayar' : 'Gratis'));
    if (reg || access) badges.append(el('span', 'status ' + (access && access.status === 'menunggu' ? 'going' : 'taken'),
      access && access.status === 'menunggu' && !reg ? 'Menunggu verifikasi' : 'Terdaftar'));
    info.append(badges, el('h2', '', t.title));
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

    if (justRegistered) view.append(el('p', 'ok-note', typeof justRegistered === 'string' ? justRegistered : 'Berhasil terdaftar. Tryout ini sekarang ada di menu Tryout saya.'));

    if (!user) {
      const gate = el('div', 'gate-card');
      gate.append(el('h2', '', 'Masuk untuk mendaftar'),
        el('p', '', 'Kamu bisa melihat detail tryout ini. Untuk mendaftar dan mengerjakan, masuk atau buat akun terlebih dahulu.'));
      [['Masuk', 'masuk', 'btn btn-solid btn-lg'], ['Daftar', 'daftar', 'btn btn-outline btn-lg']].forEach(([label, act, cls2]) => {
        const l = el('a', cls2, label); l.href = '#'; l.dataset.auth = act; gate.append(l);
      });
      view.append(gate);
      return;
    }

    let note = '', needPaket = false;
    const btn = el('button', 'btn btn-solid btn-lg');
    btn.type = 'button';
    if (!reg && !access) {
      let cost = 0, canRegister = cls !== 'done';
      if (!canRegister) note = 'Tryout ini sudah berlalu.';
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
          info.append(el('p', 'extra', 'Mendaftar memakai ' + cost + ' token. Token kamu untuk musim ini: ' + have + '.'));
          if (have < cost) { canRegister = false; note = 'Token belum cukup untuk mendaftar.'; needPaket = true; }
        }
      }
      btn.textContent = cost ? 'Daftar (' + cost + ' token)' : 'Daftar';
      btn.disabled = !canRegister;
      btn.addEventListener('click', async () => {
        const text = cost ? 'Mendaftar tryout ini akan memakai ' + cost + ' token. Lanjutkan?' : 'Daftar tryout ini?';
        if (!confirm(text)) return;
        btn.disabled = true;
        try {
          await rpc('register_tryout', { p_tryout: t.id });
          await showIntro(t, true);
        } catch (e) { btn.disabled = false; alert(msg(e)); }
      });
    } else {
      btn.textContent = 'Mulai tryout';
      if (cls !== 'open') { btn.disabled = true; note = cls === 'soon' ? 'Tryout bisa dimulai pada ' + fmtDate(t.starts_at) + '.' : 'Tryout ini sudah berlalu.'; }
      btn.addEventListener('click', async () => {
        if (t.mode !== 'fleksibel' && !confirm(TIMER_WARN[t.mode] + '\n\nMulai sekarang?')) return;
        btn.disabled = true;
        try {
          // Akses dari admin/link tetapi belum punya pendaftaran: buat pendaftaran gratis dulu.
          if (!reg && access) await sb.rpc('register_tryout', { p_tryout: t.id });
          const attemptId = await rpc('start_tryout', { p_tryout: t.id });
          await showState(t, attemptId);
        } catch (e) { btn.disabled = false; alert(msg(e)); }
      });
    }
    view.append(btn);
    if (note) view.append(el('p', 'note', note));
    if (needPaket) { const l = el('a', 'btn btn-outline', 'Lihat paket token'); l.href = 'paket.html'; view.append(l); }
  }

  // ---------- Status pengerjaan ----------
  async function showState(t, attemptId) {
    clearTimers();
    setExam(false);
    const st = await rpc('get_attempt_state', { p_attempt: attemptId });
    const offset = Date.parse(st.server_now) - Date.now();
    const now = () => Date.now() + offset;

    if (st.status === 'berjalan' && st.mode !== 'fleksibel') {
      const running = st.sections.find((s) => s.started_at && !s.submitted_at);
      if (running) return enterExam(t, attemptId, running, st.mode);
      const next = st.sections.find((s) => !s.started_at);
      if (st.mode === 'jeda' && next && next.available_at) return showBreak(t, attemptId, next, offset);
    }

    view.textContent = '';
    view.append(backBtn('← Semua tryout', toList));
    view.append(el('h2', 'state-title', st.title));
    if (st.status === 'selesai') {
      const sum = el('div', 'gate-card result');
      sum.append(el('h2', '', 'Tryout selesai'),
        el('p', 'score-big', 'Skor tryout: ' + fmtScore(st.score) + ' dari 1000'),
        el('p', '', 'Benar ' + st.correct + ' dari ' + st.total + ' soal. Skor tryout adalah rata-rata skor semua subtes.'));
      view.append(sum);
    } else {
      view.append(el('p', 'info', MODE_TEXT[st.mode]));
      const warn = el('div', 'warn');
      warn.append(el('strong', '', 'Perhatian tentang pewaktu'), el('p', '', TIMER_WARN[st.mode]));
      view.append(warn);
      view.append(el('p', 'info', 'Pembahasan akan terbuka setelah semua subtes dalam paket ini selesai dikerjakan.'));
    }

    const grid = el('div', 'tgrid');
    st.sections.forEach((s) => {
      const card = el('article', 'tcard');
      const info = el('div', 'tinfo');
      info.append(el('h2', '', s.title), el('p', '', s.question_count + ' soal, ' + s.duration_minutes + ' menit'));
      const act = el('div', 'sec-act');

      if (s.submitted_at) {
        if (st.status === 'selesai') info.append(el('p', 'extra', 'Skor ' + fmtScore(s.score) + ' dari 1000 (benar ' + s.correct + ' dari ' + s.total + ')'));
        else info.append(el('p', 'extra', 'Sudah dikumpulkan. Skor tampil setelah semua subtes selesai.'));
        const rv = el('button', 'btn btn-ghost', 'Pembahasan');
        rv.type = 'button';
        if (st.status === 'selesai') rv.addEventListener('click', () => showReview(t, attemptId, s).catch((e) => alert(msg(e))));
        else { rv.disabled = true; rv.title = 'Terbuka setelah semua subtes selesai'; }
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
        go.addEventListener('click', async () => {
          if (!confirm(TIMER_WARN[st.mode] + '\n\nMulai subtes "' + s.title + '" sekarang?')) return;
          go.disabled = true;
          try {
            await rpc('start_section', { p_attempt: attemptId, p_section: s.id });
            await enterExam(t, attemptId, s, st.mode);
          } catch (e) { go.disabled = false; alert(msg(e)); }
        });
        if (st.mode !== 'fleksibel' && !s.prev_done) { go.disabled = true; go.textContent = 'Selesaikan subtes sebelumnya'; }
        act.append(go);
      }
      card.append(info, act);
      grid.append(card);
    });
    view.append(grid);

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

  // ---------- Istirahat di antara subtes (mode jeda) ----------
  function showBreak(t, attemptId, next, offset) {
    clearTimers();
    setExam(true);
    examActive = false;                       // saat istirahat, menutup halaman tidak merugikan
    view.textContent = '';
    const box = el('div', 'break-screen');
    const label = el('p', 'break-label', 'Waktunya istirahat');
    const big = el('p', 'break-clock');
    const help = el('p', 'break-help');
    const card = el('div', 'break-next');
    card.append(el('span', 'tag', 'Subtes berikutnya'), el('h2', '', next.title),
      el('p', '', next.question_count + ' soal, ' + next.duration_minutes + ' menit'));
    const go = el('button', 'btn btn-solid btn-lg', 'Lanjut sekarang');
    go.type = 'button';
    box.append(label, big, help, card, go);
    view.append(box);

    const endAt = Date.parse(next.available_at);
    let started = false;
    async function begin() {
      if (started) return;
      started = true; clearTimers();
      go.disabled = true;
      try {
        await rpc('start_section', { p_attempt: attemptId, p_section: next.id });
        await enterExam(t, attemptId, next, 'jeda');
      } catch (e) { alert(msg(e)); await showState(t, attemptId); }
    }
    go.addEventListener('click', begin);

    const left0 = (endAt - (Date.now() + offset)) / 1000;
    if (left0 <= 0) {
      label.textContent = 'Istirahat selesai';
      big.textContent = '00:00';
      help.textContent = 'Mulai subtes berikutnya kapan kamu siap. Pewaktu baru berjalan setelah kamu menekan tombol.';
      go.textContent = 'Mulai subtes berikutnya';
      return;
    }
    help.textContent = 'Subtes berikutnya dimulai otomatis saat istirahat selesai, atau kamu bisa melanjutkan lebih cepat.';
    const tick = () => {
      const left = (endAt - (Date.now() + offset)) / 1000;
      big.textContent = clock(left);
      if (left <= 0) begin();
    };
    tick(); every(tick, 250);
  }

  // ---------- Mengerjakan satu subtes ----------
  async function enterExam(t, attemptId, sec, mode) {
    clearTimers();
    const data = await rpc('get_section', { p_attempt: attemptId, p_section: sec.id });
    setExam(true);
    examHash = location.hash; examMode = mode;
    const offset = Date.parse(data.server_now) - Date.now();
    const deadline = Date.parse(data.deadline);
    const qs = data.questions;
    const answers = new Map();
    qs.forEach((q) => { if (q.saved !== null && q.saved !== undefined) answers.set(q.id, q.saved); });
    let idx = 0, done = false, timerHidden = false;
    const dirty = new Set();
    let saveTimer;

    // tanda soal disimpan di perangkat
    const markKey = 'learnin_ragu_' + attemptId;
    const marks = new Set();
    try { JSON.parse(localStorage.getItem(markKey) || '[]').forEach((id) => marks.add(id)); } catch (e) { /* abaikan */ }
    const saveMarks = () => { try { localStorage.setItem(markKey, JSON.stringify([...marks])); } catch (e) { /* abaikan */ } };
    const BOOKMARK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12v18l-6-4-6 4z"/></svg>';

    view.textContent = '';
    const root = el('div', 'ex');

    // --- bar atas: judul subtes | pewaktu | menu ---
    const top = el('header', 'ex-top');
    const row = el('div', 'ex-row');
    const saveState = el('small', 'save-state', '');
    const titleBox = el('div', 'ex-titlebox');
    titleBox.append(el('strong', 'ex-title', sec.title), saveState);

    const timerBox = el('div', 'ex-timerbox');
    const timerVal = el('span', 'ex-time');
    const clockBtn = el('button', 'clock-mini');
    clockBtn.type = 'button';
    clockBtn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M9 2h6"/></svg>';
    timerBox.append(timerVal, clockBtn);

    const menuWrap = el('div', 'ex-menuwrap');
    const menuBtn = el('button', 'menu-btn');
    menuBtn.type = 'button';
    menuBtn.setAttribute('aria-haspopup', 'true');
    menuBtn.setAttribute('aria-expanded', 'false');
    menuBtn.setAttribute('aria-label', 'Menu');
    menuBtn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>';
    const menu = el('div', 'ex-menu');
    menu.hidden = true;
    menu.setAttribute('role', 'menu');
    const closeMenu = () => { menu.hidden = true; menuBtn.setAttribute('aria-expanded', 'false'); };
    const addItem = (label, fn, cls) => {
      const b = el('button', 'ex-menu-item' + (cls ? ' ' + cls : ''), label);
      b.type = 'button';
      b.setAttribute('role', 'menuitem');
      b.addEventListener('click', () => { closeMenu(); fn(); });
      menu.append(b);
    };
    addItem('Kumpulkan subtes', () => finish(false), 'strong');
    addItem('Laporkan soal ini', () => reportCurrent());
    if (mode === 'fleksibel') addItem('Simpan dan keluar', () => saveExit());
    if (document.documentElement.requestFullscreen) {
      addItem('Layar penuh', () => {
        if (document.fullscreenElement) document.exitFullscreen();
        else document.documentElement.requestFullscreen().catch(() => {});
      });
    }
    menuBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      menu.hidden = !menu.hidden;
      menuBtn.setAttribute('aria-expanded', String(!menu.hidden));
    });
    const onDocClick = (ev) => { if (!menu.contains(ev.target)) closeMenu(); };
    const onKey = (ev) => { if (ev.key === 'Escape') closeMenu(); };
    document.addEventListener('click', onDocClick);
    document.addEventListener('keydown', onKey);
    cleanups.push(() => { document.removeEventListener('click', onDocClick); document.removeEventListener('keydown', onKey); });
    menuWrap.append(menuBtn, menu);

    row.append(titleBox, timerBox, menuWrap);
    const navRow = el('div', 'ex-navrow');
    top.append(row, navRow);

    // --- isi ---
    const body = el('div', 'ex-body');
    const qBox = el('div', 'exam-q');
    const side = el('aside', 'ex-side');
    const submitSide = el('button', 'btn btn-solid', 'Kumpulkan subtes');
    const navSide = el('div', 'exam-nav');
    const legend = el('p', 'legend', 'Biru: sudah dijawab. Kuning: ditandai. Putih: belum dijawab.');
    side.append(submitSide, navSide, legend);
    body.append(qBox, side);

    // --- bar bawah: < | Tandai | > (atau Kumpulkan di soal terakhir) ---
    const bottom = el('footer', 'ex-bottom');
    const prev = el('button', 'btn btn-ghost ex-step');
    prev.innerHTML = '<span class="chev">&lt;</span><span class="txt">Sebelumnya</span>';
    prev.setAttribute('aria-label', 'Soal sebelumnya');
    const markBtn = el('button', 'btn mark-btn');
    markBtn.innerHTML = BOOKMARK + '<span>Tandai</span>';
    const next = el('button', 'btn btn-solid ex-step');
    next.innerHTML = '<span class="txt">Berikutnya</span><span class="chev">&gt;</span>';
    next.setAttribute('aria-label', 'Soal berikutnya');
    const submitBottom = el('button', 'btn btn-solid ex-step');
    submitBottom.innerHTML = '<span class="lg">Kumpulkan subtes</span><span class="sm">Kumpulkan</span>';
    const rightWrap = el('div', 'ex-right');
    [clockBtn, submitSide, prev, markBtn, next, submitBottom].forEach((b) => { b.type = 'button'; });
    rightWrap.append(next, submitBottom);
    bottom.append(prev, markBtn, rightWrap);
    root.append(top, body, bottom);
    view.append(root);

    const measure = () => {
      root.style.setProperty('--ex-top', top.offsetHeight + 'px');
      root.style.setProperty('--ex-bottom', bottom.offsetHeight + 'px');
    };

    // --- pewaktu: satu saja, menyatu dengan bar atas ---
    const remaining = () => (deadline - (Date.now() + offset)) / 1000;
    function paintTimer() {
      const r = remaining();
      const last5 = r <= 300;
      if (last5) timerHidden = false;                 // 5 menit terakhir: pewaktu wajib terlihat
      clockBtn.hidden = last5;
      timerVal.hidden = timerHidden;
      timerVal.textContent = clock(r);
      timerBox.classList.toggle('low', r < 300);
      clockBtn.setAttribute('aria-pressed', String(timerHidden));
      const lbl = timerHidden ? 'Tampilkan pewaktu' : 'Sembunyikan pewaktu';
      clockBtn.title = lbl; clockBtn.setAttribute('aria-label', lbl);
      return r;
    }
    clockBtn.addEventListener('click', () => { timerHidden = !timerHidden; paintTimer(); });

    // --- simpan jawaban ke server ---
    async function flush() {
      clearTimeout(saveTimer);
      const ids = [...dirty];
      dirty.clear();
      if (!ids.length) return;
      saveState.textContent = 'Menyimpan…';
      try {
        await Promise.all(ids.map((id) => rpc('save_answer', { p_attempt: attemptId, p_question: id, p_answer: answers.has(id) ? answers.get(id) : null })));
        saveState.textContent = 'Tersimpan';
      } catch (e) { ids.forEach((i) => dirty.add(i)); saveState.textContent = 'Gagal menyimpan, mencoba lagi…'; }
    }
    const touch = (id) => { dirty.add(id); clearTimeout(saveTimer); saveTimer = setTimeout(flush, 600); drawNav(); };

    // --- tandai soal (tombol bawah dan tombol di soal berbagi status yang sama) ---
    const markInline = el('button', 'mark-inline');
    markInline.type = 'button';
    markInline.innerHTML = BOOKMARK + '<span>Tandai soal</span>';
    function paintMark() {
      const on = marks.has(qs[idx].id);
      markBtn.setAttribute('aria-pressed', String(on));
      markInline.setAttribute('aria-pressed', String(on));
    }
    function toggleMark() {
      const id = qs[idx].id;
      if (marks.has(id)) marks.delete(id); else marks.add(id);
      saveMarks(); paintMark(); drawNav();
    }
    markBtn.addEventListener('click', toggleMark);
    markInline.addEventListener('click', toggleMark);

    // --- navigasi nomor (panel kanan di desktop, satu baris geser di HP) ---
    function drawNav() {
      [navSide, navRow].forEach((box) => {
        box.textContent = '';
        qs.forEach((q, i) => {
          const b = el('button', 'nav-n' + (i === idx ? ' cur' : '') + (answers.has(q.id) ? ' ans' : '') + (marks.has(q.id) ? ' doubt' : ''), String(i + 1));
          b.type = 'button';
          b.setAttribute('aria-label', 'Soal ' + (i + 1) + (answers.has(q.id) ? ', sudah dijawab' : '') + (marks.has(q.id) ? ', ditandai' : ''));
          b.addEventListener('click', () => { idx = i; draw(); });
          box.append(b);
        });
      });
      const cur = navRow.querySelector('.cur');
      if (cur) navRow.scrollLeft = cur.offsetLeft - navRow.clientWidth / 2 + cur.offsetWidth / 2;
    }

    function draw() {
      const q = qs[idx];
      qBox.textContent = '';
      const head = el('div', 'exam-qhead');
      head.append(el('p', 'exam-no', 'Soal ' + (idx + 1) + ' dari ' + qs.length), markInline);
      qBox.append(head);
      const qImg = q.image_url && q.image_url.startsWith(IMG_PREFIX) ? imgPanel(q.image_url, 'Gambar soal') : null;
      const qPos = imgPos(q.image_pos);
      if (qImg && qPos === 'atas') qBox.append(qImg);
      qBox.append(fmtHtml(el('div', 'qtext'), q.question));
      if (qImg && qPos === 'tengah') qBox.append(qImg);
      const hint = isTF(q.qtype)
        ? 'Tentukan ' + TF[q.qtype].join(' atau ') + ' untuk tiap pernyataan.'
        : ({ pilihan_ganda: 'Pilih satu jawaban.', pg_kompleks: 'Pilih semua jawaban yang benar.', isian: 'Ketik jawabanmu.' }[q.qtype] || 'Pilih satu jawaban.');
      qBox.append(el('p', 'type-hint', hint));
      const box = el('div', 'choices');
      if (q.qtype === 'isian') {
        const f = el('input', 'fill');
        f.type = 'text'; f.autocomplete = 'off'; f.setAttribute('aria-label', 'Jawabanmu');
        f.value = typeof answers.get(q.id) === 'string' ? answers.get(q.id) : '';
        f.addEventListener('input', () => { const v = f.value.trim(); if (v) answers.set(q.id, v); else answers.delete(q.id); touch(q.id); });
        box.append(f);
      } else if (isTF(q.qtype)) {
        const labels = TF[q.qtype], n = (q.options || []).length;
        let arr = Array.isArray(answers.get(q.id)) ? answers.get(q.id).map(Number) : [];
        if (arr.length !== n) arr = new Array(n).fill(-1);
        const rows = el('div', 'tf-list');
        (q.options || []).forEach((opt, i) => {
          const row = el('div', 'tf-row');
          row.append(fmtHtml(el('span'), opt));
          const wrap = el('div', 'tf-opts');
          const bs = [];
          labels.forEach((lb, k) => {
            const b = el('button', 'tf-btn' + (arr[i] === k ? ' picked' : ''), lb);
            b.type = 'button';
            b.setAttribute('aria-pressed', String(arr[i] === k));
            b.addEventListener('click', () => {
              arr[i] = k;
              bs.forEach((x, j) => { x.classList.toggle('picked', j === k); x.setAttribute('aria-pressed', String(j === k)); });
              if (arr.every((v) => v === 0 || v === 1)) answers.set(q.id, arr.slice());
              else answers.delete(q.id);
              touch(q.id);
            });
            bs.push(b); wrap.append(b);
          });
          row.append(wrap); rows.append(row);
        });
        box.append(rows);
      } else {
        const cur = new Set(Array.isArray(answers.get(q.id)) ? answers.get(q.id) : []);
        const btns = [];
        (q.options || []).forEach((opt, i) => {
          const b = el('button', 'choice-btn' + (cur.has(i) ? ' picked' : ''));
          b.type = 'button';
          b.setAttribute('aria-pressed', String(cur.has(i)));
          b.append(el('span', 'letter', LETTERS[i]), fmtHtml(el('span'), opt));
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
      if (qImg && qPos === 'bawah') qBox.append(qImg);
      qBox.append(el('small', 'qcode', 'Kode soal: ' + q.code));
      const last = idx === qs.length - 1;
      prev.disabled = idx === 0;
      next.hidden = last;                      // di soal terakhir, ">" diganti "Kumpulkan"
      submitBottom.hidden = !last;
      paintMark();
      drawNav();
      measure();
      window.scrollTo(0, 0);
    }

    // --- laporkan soal ---
    function reportCurrent() {
      const q = qs[idx];
      const dlg = document.createElement('dialog');
      dlg.className = 'report-dialog';
      const form = el('form', 'report-form');
      form.noValidate = true;
      form.append(el('h2', '', 'Laporkan soal'),
        el('p', 'hint', 'Soal nomor ' + (idx + 1) + ', kode ' + q.code + '. Pewaktu tetap berjalan selama kamu menulis laporan.'));
      const sel = document.createElement('select');
      sel.setAttribute('aria-label', 'Jenis masalah');
      [['salah_ketik', 'Ada salah ketik atau kalimat tidak jelas'], ['kunci_salah', 'Kunci jawaban diduga salah'],
        ['gambar', 'Gambar tidak muncul atau tidak jelas'], ['lainnya', 'Lainnya']].forEach(([v, l]) => sel.add(new Option(l, v)));
      const note = document.createElement('textarea');
      note.rows = 4; note.maxLength = 500; note.placeholder = 'Ceritakan masalahnya (opsional)'; note.setAttribute('aria-label', 'Catatan');
      const status = el('p', 'hint', '');
      status.setAttribute('role', 'status');
      const acts = el('div', 'actions');
      const cancel = el('button', 'btn btn-ghost', 'Batal'); cancel.type = 'button';
      const send = el('button', 'btn btn-solid', 'Kirim laporan'); send.type = 'submit';
      acts.append(cancel, send);
      form.append(sel, note, status, acts);
      dlg.append(form);
      document.body.append(dlg);
      dlg.addEventListener('close', () => dlg.remove());
      cancel.addEventListener('click', () => dlg.close());
      form.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        send.disabled = true;
        status.textContent = 'Mengirim…';
        try {
          await rpc('report_question', { p_attempt: attemptId, p_question: q.id, p_reason: sel.value, p_note: note.value.trim() });
          status.textContent = 'Terima kasih, laporanmu sudah terkirim.';
          setTimeout(() => dlg.close(), 1200);
        } catch (e) { status.textContent = msg(e); send.disabled = false; }
      });
      dlg.showModal();
    }

    // --- mengumpulkan / menyimpan dan keluar ---
    async function finish(auto) {
      if (done) return;
      if (!auto) {
        const left = qs.filter((q) => !answers.has(q.id)).length;
        const flagged = qs.filter((q) => marks.has(q.id)).length;
        if (!confirm((left ? left + ' soal belum dijawab. ' : '') + (flagged ? flagged + ' soal masih ditandai. ' : '') + 'Kumpulkan subtes ini? Jawaban tidak bisa diubah lagi.')) return;
      }
      done = true; clearTimers();
      [submitSide, submitBottom, prev, next, markBtn, menuBtn].forEach((b) => { b.disabled = true; });
      saveState.textContent = 'Mengumpulkan…';
      try {
        await flush();
        await rpc('submit_section', { p_attempt: attemptId, p_section: sec.id });
        const st = await rpc('get_attempt_state', { p_attempt: attemptId });
        const offset2 = Date.parse(st.server_now) - Date.now();
        const nextSec = st.sections.find((s) => !s.started_at);
        if (st.status === 'berjalan' && nextSec && mode !== 'fleksibel') {
          if (mode === 'jeda' && sec.break_seconds > 0 && nextSec.available_at) return showBreak(t, attemptId, nextSec, offset2);
          await rpc('start_section', { p_attempt: attemptId, p_section: nextSec.id });
          return enterExam(t, attemptId, nextSec, mode);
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
    [submitSide, submitBottom].forEach((b) => b.addEventListener('click', () => finish(false)));

    window.addEventListener('resize', measure);
    cleanups.push(() => window.removeEventListener('resize', measure));

    every(() => { if (paintTimer() <= 0) finish(true); }, 250);
    every(() => { if (dirty.size) flush(); }, 5000);
    paintTimer();
    if (!qs.length) qBox.append(el('p', 'info', 'Subtes ini belum punya soal.'));
    else draw();
    measure();
  }

  // ---------- Pembahasan (terbuka setelah semua subtes selesai) ----------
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
      if (isTF(q.qtype)) {
        const labels = TF[q.qtype];
        if (!Array.isArray(v)) return 'Tidak dijawab';
        return (q.options || []).map((_, i) => LETTERS[i] + ' ' + (labels[Number(v[i])] || '-')).join('; ');
      }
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
      qBox.append(meta, el('p', 'exam-no', 'Soal ' + (idx + 1) + ' dari ' + rows.length));
      const qImg = q.image_url && q.image_url.startsWith(IMG_PREFIX) ? imgPanel(q.image_url, 'Gambar soal') : null;
      const qPos = imgPos(q.image_pos);
      if (qImg && qPos === 'atas') qBox.append(qImg);
      qBox.append(fmtHtml(el('div', 'qtext'), q.question));
      if (qImg && qPos === 'tengah') qBox.append(qImg);
      const box = el('div', 'choices');
      if (q.qtype === 'isian') {
        box.append(el('p', '', 'Jawabanmu: ' + fmtAns(q, q.yours)), el('p', '', 'Jawaban yang benar: ' + (q.answer_keys || []).join(' atau ')));
      } else if (isTF(q.qtype)) {
        const labels = TF[q.qtype], wantArr = tfWant(q);
        const mine = Array.isArray(q.yours) ? q.yours.map(Number) : [];
        const rows = el('div', 'tf-list');
        (q.options || []).forEach((opt, i) => {
          const row = el('div', 'tf-row');
          row.append(fmtHtml(el('span'), opt));
          const wrap = el('div', 'tf-opts');
          labels.forEach((lb, k) => {
            const b = el('button', 'tf-btn', lb);
            b.type = 'button'; b.disabled = true;
            if (k === wantArr[i] && mine[i] === k) b.classList.add('right');
            else if (k === wantArr[i]) b.classList.add('missed');
            else if (mine[i] === k) b.classList.add('wrong');
            wrap.append(b);
          });
          row.append(wrap); rows.append(row);
        });
        box.append(rows);
      } else {
        const mine = new Set(Array.isArray(q.yours) ? q.yours : []);
        const want = new Set(q.qtype === 'pilihan_ganda' ? [q.answer] : (q.answer_keys || []));
        (q.options || []).forEach((opt, i) => {
          const b = el('button', 'choice-btn');
          b.type = 'button'; b.disabled = true;
          b.append(el('span', 'letter', LETTERS[i]), fmtHtml(el('span'), opt));
          if (want.has(i) && (mine.has(i) || q.qtype === 'pilihan_ganda')) b.classList.add('right');
          else if (want.has(i)) b.classList.add('missed');
          else if (mine.has(i)) b.classList.add('wrong');
          box.append(b);
        });
      }
      qBox.append(box);
      if (qImg && qPos === 'bawah') qBox.append(qImg);
      const verdict = !answered(q) ? ['', 'Tidak dijawab.'] : q.ok ? ['ok', 'Jawabanmu benar.'] : ['no', 'Jawabanmu belum tepat.'];
      qBox.append(el('p', 'verdict ' + verdict[0], verdict[1]));
      const ex = el('div', 'explain');
      ex.append(el('b', '', 'Pembahasan'), fmtHtml(el('span'), q.explanation || 'Belum ada pembahasan untuk soal ini.'));
      qBox.append(ex, el('small', 'qcode', 'Kode soal: ' + q.code));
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
    const raw = page === 'tryout' ? decodeURIComponent(location.hash.slice(1)) : '';
    const [id, query] = raw.split('?');
    const key = new URLSearchParams(query || '').get('k') || '';
    document.querySelectorAll('.page-title, .lead').forEach((e) => { e.hidden = !!id; });
    if (!user && page !== 'tryout') { view.append(gateCard()); return; }
    try {
      if (id) await showTryout(id, key);
      else if (page === 'tryout-saya') await renderMine();
      else await renderCatalog();
    } catch (e) { view.textContent = ''; view.append(el('p', 'info', msg(e))); }
  }

  // ---------- Peringatan bila peserta meninggalkan tryout yang sedang berjalan ----------
  window.addEventListener('beforeunload', (e) => {
    if (examActive) { e.preventDefault(); e.returnValue = ''; }
  });
  window.addEventListener('hashchange', () => {
    if (skipNext) { skipNext = false; return; }
    if (examActive && location.hash !== examHash) {
      const text = examMode === 'fleksibel'
        ? 'Kamu sedang mengerjakan subtes. Meninggalkan halaman ini TIDAK menjeda pewaktu. Gunakan tombol "Simpan dan keluar" bila ingin berhenti.\n\nTetap tinggalkan halaman ini?'
        : 'Kamu sedang mengerjakan tryout. Waktu tetap berjalan walaupun kamu meninggalkan halaman ini.\n\nTetap tinggalkan halaman ini?';
      if (!confirm(text)) { skipNext = true; location.hash = examHash; return; }
    }
    route();
  });

  if (!window.sb) { view.append(gateCard()); return; }
  sb.auth.onAuthStateChange((_e, session) => {
    user = session && session.user ? session.user : null;
    const uid = user ? user.id : null;
    if (uid === lastUid) return;
    lastUid = uid;
    setTimeout(route, 0);
  });
})();

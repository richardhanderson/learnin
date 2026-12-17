// Dashboard untuk pengguna yang sudah masuk (halaman Home).
(function () {
  if (!window.sb) return;
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const SUBTES = ['Penalaran Umum', 'Pengetahuan & Pemahaman Umum', 'Pemahaman Bacaan & Menulis',
    'Pengetahuan Kuantitatif', 'Literasi Bahasa Indonesia', 'Literasi Bahasa Inggris', 'Penalaran Matematika'];
  const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const fmtDate = (iso) => new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
  const shortDate = (iso) => new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
  const pct = (c, t) => (t ? Math.round((c / t) * 100) : 0);
  const link = (href, text, cls) => { const a = el('a', cls || '', text); a.href = href; return a; };
  const svg = (tag, attrs) => { const n = document.createElementNS('http://www.w3.org/2000/svg', tag); Object.keys(attrs || {}).forEach((k) => n.setAttribute(k, attrs[k])); return n; };
  let lastUid;

  sb.auth.onAuthStateChange((_e, session) => {
    const u = session && session.user ? session.user : null;
    const uid = u ? u.id : null;
    if (uid === lastUid) return;
    lastUid = uid;
    if (u) setTimeout(() => render(u), 0);
  });

  async function render(user) {
    $('dash-title').textContent = 'Halo, ' + ((user.user_metadata && user.user_metadata.name) || user.email);
    const [bal, att, sec, tr, reg] = await Promise.all([
      sb.rpc('get_my_balance'),
      sb.from('tryout_attempts').select('id, tryout_id, status, started_at, finished_at, correct, total, score, tryouts(title)').order('started_at', { ascending: false }).limit(50),
      sb.from('attempt_sections').select('attempt_id, correct, total, score, tryout_sections(title)').not('submitted_at', 'is', null).limit(500),
      sb.from('tryouts').select('id, title, starts_at, ends_at').eq('published', true).eq('visibility', 'publik'),
      sb.from('tryout_registrations').select('tryout_id')
    ]);
    const attempts = att.data || [];
    const done = attempts.filter((a) => a.status === 'selesai');
    // Skor subtes hanya dipakai setelah seluruh subtes selesai dikumpulkan.
    const doneIds = new Set(done.map((a) => a.id));
    const finishedSections = (sec.data || []).filter((r) => doneIds.has(r.attempt_id));
    const sectionStats = subtestStats(finishedSections);
    stats(bal.data, done);
    chart(done, sectionStats, groupSections(finishedSections));
    calendar(tr.data || []);
    history(attempts);
    reco(sectionStats, attempts, tr.data || [], new Set((reg.data || []).map((r) => r.tryout_id)));
  }

  // ----- kartu angka: token, akses video, tryout selesai, rata-rata -----
  function stats(bal, done) {
    const box = $('d-stats');
    box.textContent = '';
    const tile = (value, label, sub, extra) => {
      const d = el('div', 'stat');
      d.append(el('span', '', label), el('b', '', value));
      if (sub) d.append(el('small', '', sub));
      if (extra) d.append(extra);
      box.append(d);
    };
    const tokens = (bal && bal.tokens) || [];
    const total = tokens.reduce((s, x) => s + x.balance, 0);
    tile(String(total), 'Token', tokens.length ? tokens.map((x) => x.name + ': ' + x.balance).join(', ') : 'Belum punya token', link('paket.html', 'Beli paket'));
    tile(bal && bal.video_until ? 'Aktif' : 'Tidak aktif', 'Akses video', bal && bal.video_until ? 'Sampai ' + fmtDate(bal.video_until) : 'Belum ada akses video');
    tile(String(done.length), 'Tryout selesai');
    const avg = done.length ? done.reduce((s, a) => s + scoreOf(a), 0) / done.length : null;
    tile(avg === null ? '-' : fmt1(avg), 'Rata-rata skor', avg === null ? '' : 'dari 1000');
  }

  const scoreOf = (a) => (a.score !== null && a.score !== undefined ? Number(a.score) : pct(a.correct, a.total) * 10);
  const fmt1 = (n) => Number(n).toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const titleOf = (a) => ((Array.isArray(a.tryouts) ? a.tryouts[0] : a.tryouts) || { title: 'Tryout' }).title;

  function subtestStats(rows) {
    const m = new Map();
    rows.forEach((r) => {
      const ts = Array.isArray(r.tryout_sections) ? r.tryout_sections[0] : r.tryout_sections;
      if (!ts || !r.total) return;
      const cur = m.get(ts.title) || { sum: 0, n: 0 };
      cur.sum += scoreOf(r); cur.n++;
      m.set(ts.title, cur);
    });
    return [...m.entries()].map(([title, v]) => ({ title, val: v.sum / v.n })).sort((a, b) => a.val - b.val);
  }
  function groupSections(rows) {
    const m = new Map();
    rows.forEach((r) => {
      const ts = Array.isArray(r.tryout_sections) ? r.tryout_sections[0] : r.tryout_sections;
      if (!ts) return;
      if (!m.has(r.attempt_id)) m.set(r.attempt_id, []);
      m.get(r.attempt_id).push({ title: ts.title, score: scoreOf(r), correct: r.correct, total: r.total });
    });
    return m;
  }

  // ----- grafik progress: skor tryout, klik titik untuk melihat detailnya -----
  function chart(done, bySubtest, perAttempt) {
    const box = $('d-chart');
    box.textContent = '';
    const pts = done.slice().sort((a, b) => new Date(a.finished_at) - new Date(b.finished_at)).slice(-10);
    const detail = el('div', 'cdetail');
    if (!pts.length) box.append(el('p', 'dmuted', 'Grafik muncul setelah kamu menyelesaikan tryout pertamamu.'));
    else {
      const W = 520, H = 200, L = 40, R = 14, T = 12, B = 28;
      const x = (i) => (pts.length === 1 ? (L + W - R) / 2 : L + (i * (W - L - R)) / (pts.length - 1));
      const y = (v) => T + ((1000 - v) * (H - T - B)) / 1000;
      const s = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'group', 'aria-label': 'Grafik skor tryout. Skor terakhir ' + fmt1(scoreOf(pts[pts.length - 1])) + ' dari 1000.' });
      [0, 500, 1000].forEach((v) => {
        s.append(svg('line', { class: 'grid', x1: L, x2: W - R, y1: y(v), y2: y(v) }));
        const t = svg('text', { class: 'axis', x: 4, y: y(v) + 3 }); t.textContent = String(v); s.append(t);
      });
      s.append(svg('polyline', { class: 'line', points: pts.map((p, i) => x(i) + ',' + y(scoreOf(p))).join(' ') }));
      const show = (p, node) => {
        s.querySelectorAll('.dot').forEach((c) => c.classList.remove('on'));
        node.classList.add('on');
        detail.textContent = '';
        detail.append(el('strong', '', titleOf(p)),
          el('p', 'dmuted', fmtDate(p.finished_at) + ': skor ' + fmt1(scoreOf(p)) + ' dari 1000, benar ' + p.correct + ' dari ' + p.total + ' soal.'));
        const secs = perAttempt.get(p.id) || [];
        if (secs.length) {
          const ul = el('ul', 'cd-list');
          secs.forEach((r) => ul.append(el('li', '', r.title + ': ' + fmt1(r.score) + ' (benar ' + r.correct + ' dari ' + r.total + ')')));
          detail.append(ul);
        }
        detail.append(link('tryout.html#' + p.tryout_id, 'Buka tryout', 'cd-link'));
      };
      let lastNode = null, lastP = null;
      pts.forEach((p, i) => {
        const c = svg('circle', { class: 'dot', cx: x(i), cy: y(scoreOf(p)), r: 6, tabindex: 0, role: 'button', 'aria-label': titleOf(p) + ', skor ' + fmt1(scoreOf(p)) });
        const tt = svg('title'); tt.textContent = titleOf(p) + ': ' + fmt1(scoreOf(p)); c.append(tt);
        c.addEventListener('click', () => show(p, c));
        c.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); show(p, c); } });
        s.append(c);
        const lb = svg('text', { class: 'axis', x: x(i), y: H - 8, 'text-anchor': 'middle' }); lb.textContent = shortDate(p.finished_at); s.append(lb);
        lastNode = c; lastP = p;
      });
      const wrap = el('div', 'dchart'); wrap.append(s);
      box.append(wrap, detail);
      show(lastP, lastNode);
    }
    const bars = $('d-bars');
    bars.textContent = '';
    if (bySubtest.length) {
      const w = el('div', 'pbars');
      w.append(el('h3', '', 'Rata-rata skor per subtes'));
      bySubtest.forEach((b) => {
        const row = el('div', 'prow');
        const trk = el('div', 'trk'); const fill = el('i'); fill.style.width = Math.min(100, b.val / 10) + '%'; trk.append(fill);
        row.append(el('span', '', b.title), trk, el('span', '', String(Math.round(b.val))));
        w.append(row);
      });
      bars.append(w);
    }
  }

  // ----- kalender tryout -----
  function calendar(tryouts) {
    const box = $('d-cal');
    const now = new Date();
    let year = now.getFullYear(), month = now.getMonth(), selected = null;

    function onDay(d) {
      const start = new Date(year, month, d), end = new Date(year, month, d, 23, 59, 59);
      return tryouts.filter((t) => new Date(t.starts_at) <= end && new Date(t.ends_at) >= start);
    }
    function draw() {
      box.textContent = '';
      const head = el('div', 'cal-head');
      const prev = el('button', '', '<'); prev.type = 'button'; prev.setAttribute('aria-label', 'Bulan sebelumnya');
      const next = el('button', '', '>'); next.type = 'button'; next.setAttribute('aria-label', 'Bulan berikutnya');
      prev.addEventListener('click', () => { month--; if (month < 0) { month = 11; year--; } selected = null; draw(); });
      next.addEventListener('click', () => { month++; if (month > 11) { month = 0; year++; } selected = null; draw(); });
      head.append(prev, el('span', '', MONTHS[month] + ' ' + year), next);
      const grid = el('div', 'cal-grid');
      ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'].forEach((d) => grid.append(el('div', 'dow', d)));
      const first = (new Date(year, month, 1).getDay() + 6) % 7;
      const days = new Date(year, month + 1, 0).getDate();
      for (let i = 0; i < first; i++) grid.append(el('div'));
      for (let d = 1; d <= days; d++) {
        const list = onDay(d);
        const b = el('button', 'cal-day' + (list.length ? ' has' : '') + (selected === d ? ' sel' : '') +
          (year === now.getFullYear() && month === now.getMonth() && d === now.getDate() ? ' today' : ''), String(d));
        b.type = 'button';
        b.disabled = !list.length;
        if (list.length) b.setAttribute('aria-label', d + ' ' + MONTHS[month] + ', ' + list.length + ' tryout');
        b.addEventListener('click', () => { selected = d; draw(); });
        grid.append(b);
      }
      box.append(head, grid);
      if (selected) {
        const ul = el('div', 'cal-list');
        onDay(selected).forEach((t) => ul.append(link('tryout.html#' + t.id, t.title)));
        box.append(ul);
      } else if (!tryouts.length) box.append(el('p', 'dmuted', 'Belum ada tryout yang dijadwalkan.'));
    }
    draw();
  }

  // ----- riwayat -----
  function history(attempts) {
    const box = $('d-history');
    box.textContent = '';
    if (!attempts.length) { box.append(el('p', 'dmuted', 'Riwayat tryoutmu akan muncul di sini.')); return; }
    const ul = el('ul', 'hist');
    attempts.slice(0, 6).forEach((a) => {
      const t = (Array.isArray(a.tryouts) ? a.tryouts[0] : a.tryouts) || { title: 'Tryout' };
      const li = el('li');
      const l = link('tryout.html#' + a.tryout_id, '');
      l.append(el('span', '', t.title),
        el('small', '', a.status === 'selesai' ? 'Skor ' + fmt1(scoreOf(a)) + ' (' + shortDate(a.finished_at || a.started_at) + ')' : 'Sedang dikerjakan'));
      li.append(l); ul.append(li);
    });
    box.append(ul);
  }

  // ----- rekomendasi (berdasarkan hasil tryoutmu) -----
  function reco(bySubtest, attempts, tryouts, regs) {
    const box = $('d-reco');
    box.textContent = '';
    const list = el('div', 'reco');
    const item = (title, text, links) => {
      const d = el('div', 'reco-item');
      d.append(el('strong', '', title), el('p', '', text));
      const w = el('div', 'links'); links.forEach(([h, t]) => w.append(link(h, t))); d.append(w);
      list.append(d);
    };
    const weak = bySubtest.find((b) => SUBTES.includes(b.title) && b.val < 1000);
    if (weak) item('Perkuat ' + weak.title, 'Rata-rata skormu di subtes ini ' + fmt1(weak.val) + ' dari 1000.', [
      ['bank-soal.html?subtes=' + encodeURIComponent(weak.title), 'Latihan soal'], ['materi.html?subtes=' + encodeURIComponent(weak.title), 'Baca materi']]);
    attempts.filter((a) => a.status === 'berjalan').slice(0, 1).forEach((a) => {
      const t = (Array.isArray(a.tryouts) ? a.tryouts[0] : a.tryouts) || { title: 'tryout' };
      item('Lanjutkan ' + t.title, 'Tryout ini masih berjalan.', [['tryout.html#' + a.tryout_id, 'Buka tryout']]);
    });
    const now = Date.now();
    tryouts.filter((t) => !regs.has(t.id) && new Date(t.ends_at) >= now).sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at)).slice(0, 2)
      .forEach((t) => item('Daftar ' + t.title, 'Dibuka ' + fmtDate(t.starts_at) + ' sampai ' + fmtDate(t.ends_at) + '.', [['tryout.html#' + t.id, 'Lihat tryout']]));
    if (!list.children.length) item('Mulai dari Bank soal', 'Kerjakan beberapa soal untuk membiasakan diri sebelum tryout.', [['bank-soal.html', 'Buka Bank soal'], ['materi.html', 'Buka Materi']]);
    box.append(list);
  }

  // ----- pencarian -----
  $('d-search').addEventListener('submit', async (e) => {
    e.preventDefault();
    const term = $('d-q').value.replace(/[,()%_*\\]/g, ' ').trim();
    const out = $('d-results');
    out.textContent = '';
    if (!term) return;
    out.append(el('p', 'dmuted', 'Mencari…'));
    const like = '%' + term + '%';
    const [m, q, t] = await Promise.all([
      sb.from('materials').select('id, title, subtest').eq('published', true).or('title.ilike.' + like + ',topic.ilike.' + like + ',subtopic.ilike.' + like).limit(5),
      sb.from('questions').select('id, code, question, subtest').eq('published', true).eq('bank', true).or('question.ilike.' + like + ',topic.ilike.' + like + ',subtopic.ilike.' + like + ',code.ilike.' + like).limit(5),
      sb.from('tryouts').select('id, title').eq('published', true).eq('visibility', 'publik').ilike('title', like).limit(5)
    ]);
    out.textContent = '';
    const group = (title, rows, href, text, sub) => {
      if (!rows || !rows.length) return;
      const g = el('div', 'rgroup'); g.append(el('h3', '', title));
      const ul = el('ul');
      rows.forEach((r) => { const li = el('li'); const a = link(href(r), text(r)); if (sub) a.append(' ', el('small', '', sub(r))); li.append(a); ul.append(li); });
      g.append(ul); out.append(g);
    };
    group('Materi', m.data, (r) => 'materi.html#' + r.id, (r) => r.title, (r) => r.subtest);
    group('Soal', q.data, () => 'bank-soal.html?cari=' + encodeURIComponent(term), (r) => '[' + r.code + '] ' + r.question.replace(/\s+/g, ' ').slice(0, 70), (r) => r.subtest);
    group('Tryout', t.data, (r) => 'tryout.html#' + r.id, (r) => r.title);
    if (!out.children.length) out.append(el('p', 'dmuted', 'Tidak ada hasil untuk "' + term + '".'));
  });
})();

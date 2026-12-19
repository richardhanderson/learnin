// Format soal berbahasa komputer: HTML dasar (tebal, miring, tabel), \frac{a}{b} menjadi pecahan bertumpuk,
// a/b menjadi pecahan, * atau &* menjadi kali (×), ^ menjadi pangkat, _ menjadi indeks bawah.
(function (root) {
  const esc = (s) => String(s === null || s === undefined ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  function frac(a, b) {
    return '<span class="mf-frac"><span class="mf-num">' + a + '</span><span class="mf-den">' + b + '</span></span>';
  }
  function sqrtHtml(a) {
    return '<span class="mf-sqrt">√<span class="mf-rad">' + a + '</span></span>';
  }

  // Tag HTML yang boleh tampil di soal/pembahasan (atributnya dibuang, kecuali tabel diberi kelas).
  const ALLOWED = new Set(['P', 'DIV', 'BR', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'DEL', 'SUB', 'SUP',
    'TABLE', 'THEAD', 'TBODY', 'TFOOT', 'TR', 'TD', 'TH', 'UL', 'OL', 'LI', 'H1', 'H2', 'H3', 'H4',
    'BLOCKQUOTE', 'HR', 'SPAN']);
  const BLOCK_TAG = /<(?:table|p|div|ul|ol|h[1-4]|blockquote|hr)\b[^>]*>/i;

  const ENT = {
    amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
    times: '×', divide: '÷', minus: '−', plusmn: '±', middot: '·', bull: '•',
    le: '≤', ge: '≥', ne: '≠', approx: '≈', equiv: '≡', asymp: '≈',
    rarr: '→', larr: '←', harr: '↔', uarr: '↑', darr: '↓', deg: '°',
    hellip: '…', mdash: '—', ndash: '–', ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’',
    sup2: '²', sup3: '³', frac12: '½', frac14: '¼', frac34: '¾', infin: '∞', micro: 'µ'
  };
  function decodeEntities(s) {
    return s.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z][a-zA-Z0-9]*);/g, (m, k) => {
      if (k[0] === '#') {
        const n = k[1] === 'x' || k[1] === 'X' ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10);
        return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
      }
      const v = ENT[k.toLowerCase()];
      return v === undefined ? m : v;
    });
  }

  // Simbol LaTeX yang umum dipakai di soal.
  const SYM = {
    times: '×', cdot: '·', div: '÷', pm: '±', mp: '∓', le: '≤', leq: '≤', ge: '≥', geq: '≥',
    ne: '≠', neq: '≠', approx: '≈', equiv: '≡', sim: '∼', propto: '∝',
    rightarrow: '→', to: '→', longrightarrow: '⟶', leftarrow: '←', leftrightarrow: '↔',
    Rightarrow: '⇒', Leftarrow: '⇐', Leftrightarrow: '⇔', implies: '⇒', iff: '⇔',
    infty: '∞', pi: 'π', alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', theta: 'θ', lambda: 'λ',
    mu: 'µ', sigma: 'σ', phi: 'φ', omega: 'ω', Delta: 'Δ', Sigma: 'Σ', Omega: 'Ω', angle: '∠',
    perp: '⊥', parallel: '∥', in: '∈', notin: '∉', subset: '⊂', subseteq: '⊆', supset: '⊃',
    cup: '∪', cap: '∩', emptyset: '∅', therefore: '∴', because: '∵', sum: '∑', int: '∫',
    ldots: '…', dots: '…', cdots: '⋯', circ: '∘', degree: '°', lbrace: '{', rbrace: '}'
  };

  // Format satu potongan teks biasa (tanpa tag HTML).
  function fmtText(raw) {
    const store = [];
    const put = (h) => { store.push(h); return '\u0001' + (store.length - 1) + '\u0002'; };
    let s = esc(decodeEntities(raw.replace(/\r\n?/g, '\n')));

    // Penanda dolar dan kurung LaTeX: $x$, $$x$$, \(x\), \[x\] -> isinya saja
    s = s.replace(/\$\$([^$]+)\$\$/g, '$1').replace(/\$([^$\n]+)\$/g, '$1');
    s = s.replace(/\\\(|\\\)|\\\[|\\\]/g, '');
    s = s.replace(/\\(?:left|right)\s*/g, '');
    s = s.replace(/\\(?:,|;|:|!|quad|qquad)\s*/g, ' ');
    s = s.replace(/\\%/g, '%');
    // \text{...}, \mathrm{...}, \mathbf{...} -> isinya saja
    s = s.replace(/\\(?:text|textrm|mathrm|mathbf|textbf|textit|operatorname)\s*\{([^{}]*)\}/g, '$1');
    // simbol LaTeX: \times, \le, \pi, dst.
    s = s.replace(/\\([a-zA-Z]+)/g, (m, k) => (SYM[k] !== undefined ? SYM[k] : m));

    // Tebal dan miring gaya Markdown: **tebal**, *miring*, _miring_
    s = s.replace(/\*\*([^*\n]+?)\*\*/g, (_, a) => put('<b>' + a + '</b>'));
    s = s.replace(/(^|[^*\w])\*([A-Za-z][^*\n]*?)\*(?!\*)/g, (_, pre, a) => pre + put('<i>' + a + '</i>'));
    s = s.replace(/(^|[^\w])_([A-Za-z][^_\n]*?)_(?=[^\w]|$)/g, (_, pre, a) => pre + put('<i>' + a + '</i>'));

    // Pangkat dan indeks bawah: ^{...}, ^angka/huruf, _{...}, _angka
    s = s.replace(/\^\{([^{}]*)\}/g, (_, a) => put('<sup>' + a + '</sup>'));
    s = s.replace(/\^(-?\d+|[a-zA-Z])/g, (_, a) => put('<sup>' + a + '</sup>'));
    s = s.replace(/\^\\circ/g, '°');
    s = s.replace(/_\{([^{}]*)\}/g, (_, a) => put('<sub>' + a + '</sub>'));
    s = s.replace(/_(\d+)/g, (_, a) => put('<sub>' + a + '</sub>'));

    // \frac{a}{b}, \dfrac, \tfrac (diulang agar pecahan bertumpuk di dalam pecahan ikut terbaca)
    for (let i = 0; i < 6 && /\\(?:d|t)?frac\s*\{/.test(s); i++) {
      s = s.replace(/\\(?:d|t)?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, (_, a, b) => put(frac(a.trim(), b.trim())));
    }
    // \sqrt{x}, \sqrt(x), sqrt(x)
    s = s.replace(/\\sqrt\s*\{([^{}]*)\}/g, (_, a) => put(sqrtHtml(a)));
    s = s.replace(/\\sqrt\s*\(([^()]*)\)/g, (_, a) => put(sqrtHtml(a)));
    s = s.replace(/\bsqrt\(([^()]*)\)/g, (_, a) => put(sqrtHtml(a)));

    // Perkalian: sisa * menjadi ×
    s = s.replace(/\*/g, '×');

    // Pecahan dengan garis miring: hanya angka, huruf tunggal, atau ekspresi dalam kurung.
    // Kata seperti "liter/hari" atau "ya/tidak" dibiarkan apa adanya.
    let prev;
    do {
      prev = s;
      s = s.replace(/(^|[\s(=+\-−×÷:;,\[])(\([^()\s]+\)|[0-9]+(?:[.,][0-9]+)?[a-zA-Z]?|[a-zA-Z])\s*\/\s*(\([^()\s]+\)|[0-9]+(?:[.,][0-9]+)?[a-zA-Z]?|[a-zA-Z])(?=$|[\s)=+\-−×÷,.;:!?%])/g,
        (_, pre, a, b) => pre + put(frac(a, b)));
    } while (s !== prev);

    // Baris baru menjadi <br> (semua tempat memakai white-space: pre-wrap, jadi ini aman)
    s = s.replace(/\n/g, '<br>');
    // spasi berlebih di awal/akhir baris tidak perlu
    s = s.replace(/[ \t]+<br>/g, '<br>').replace(/<br>[ \t]+/g, '<br>');

    for (let i = 0; i < 8 && /\u0001\d+\u0002/.test(s); i++) {
      s = s.replace(/\u0001(\d+)\u0002/g, (_, n) => store[Number(n)]);
    }
    return s;
  }

  function html(text) {
    const src = String(text === null || text === undefined ? '' : text).replace(/\r\n?/g, '\n');
    const out = [];
    let last = 0;
    const re = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)([^<>]*)>/g;
    let m;
    let skip = '';
    const addText = (t) => {
      if (!t) return;
      // Spasi/baris baru di antara tag HTML tidak perlu ditampilkan sebagai baris kosong.
      if (/^\s+$/.test(t)) { if (!t.includes('\n')) out.push(' '); return; }
      out.push(fmtText(t));
    };
    while ((m = re.exec(src))) {
      const closing = m[1] === '/';
      const name = m[2].toUpperCase();
      if (skip) {
        if (closing && name === skip) { skip = ''; last = re.lastIndex; }
        continue;
      }
      addText(src.slice(last, m.index));
      last = re.lastIndex;
      if (!closing && (name === 'SCRIPT' || name === 'STYLE')) { skip = name; continue; }
      if (!ALLOWED.has(name)) continue;                  // tag lain (img, a, iframe, ...) dibuang, isinya tetap
      if (name === 'BR') { out.push('<br>'); continue; }
      if (name === 'TABLE' && !closing) { out.push('<table class="mf-table">'); continue; }
      out.push('<' + (closing ? '/' : '') + name.toLowerCase() + '>');
    }
    if (!skip) addText(src.slice(last));
    let h = out.join('');
    // Rapikan <br> yang menempel pada tag blok (mis. sebelum/sesudah tabel atau paragraf)
    h = h.replace(/(?:<br>)+(?=<\/(?:p|div|td|th|li|h[1-4]|blockquote)>)/gi, '');
    h = h.replace(/(?:<br>)+(?=<(?:table|p|div|ul|ol|h[1-4]|blockquote)\b)/gi, '');
    h = h.replace(/(<\/(?:table|p|div|ul|ol|h[1-4]|blockquote)>)(?:<br>)+/gi, '$1');
    h = h.replace(/^(?:<br>)+/, '').replace(/(?:<br>)+$/, '');
    // Bersihkan tabel/paragraf yang tertinggal tanpa penutup agar tidak merusak tampilan
    return h;
  }

  // Tampilkan ke elemen: teks biasa diformat, atau dipakai langsung sebagai innerHTML.
  function set(el, text) { el.innerHTML = html(text); return el; }

  // Panel gambar kecil: bisa diperkecil/diperbesar di dalam panel dan dibuka layar penuh.
  function imagePanel(url, alt) {
    const wrap = document.createElement('div');
    wrap.className = 'imgpanel';
    const view = document.createElement('div');
    view.className = 'imgpanel-view';
    const img = document.createElement('img');
    img.src = url; img.alt = alt || 'Gambar soal'; img.loading = 'lazy';
    view.append(img);
    let zoom = 1;
    const apply = () => { img.style.width = Math.round(zoom * 100) + '%'; img.style.maxWidth = 'none'; img.style.maxHeight = 'none'; };
    const bar = document.createElement('div');
    bar.className = 'imgpanel-bar';
    const btn = (label, title, fn) => {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = label; b.title = title; b.setAttribute('aria-label', title);
      b.addEventListener('click', fn);
      bar.append(b);
      return b;
    };
    const pct = document.createElement('span'); pct.className = 'imgpanel-pct';
    const show = () => { pct.textContent = Math.round(zoom * 100) + '%'; };
    const apply2 = () => { apply(); show(); };
    const out = btn('−', 'Perkecil gambar', () => { zoom = Math.max(0.25, zoom - 0.25); apply2(); });
    const inn = btn('+', 'Perbesar gambar', () => { zoom = Math.min(4, zoom + 0.25); apply2(); });
    const full = btn('⛶', 'Lihat layar penuh', () => {
      const dlg = document.createElement('dialog');
      dlg.className = 'imgview-dialog';
      const big = document.createElement('img');
      big.src = url; big.alt = alt || 'Gambar soal';
      const close = document.createElement('button');
      close.type = 'button'; close.className = 'imgview-close'; close.textContent = 'Tutup';
      close.addEventListener('click', () => dlg.close());
      dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
      dlg.addEventListener('close', () => dlg.remove());
      dlg.append(big, close);
      document.body.append(dlg);
      dlg.showModal();
    });
    show();
    wrap.append(view, bar);
    return wrap;
  }

  // Apakah gambar diletakkan sebelum teks (atas), di antara soal dan pilihan (tengah), atau setelah pilihan (bawah).
  const imgPos = (pos) => (pos === 'atas' || pos === 'bawah' ? pos : 'tengah');

  const api = { html, set, imagePanel, imgPos, esc };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MathFmt = api;
})(typeof window !== 'undefined' ? window : globalThis);

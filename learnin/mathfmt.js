// Format soal berbahasa komputer: HTML dasar (tebal, miring, tabel), \frac{a}{b} menjadi pecahan bertumpuk,
// a/b menjadi pecahan, * atau &* menjadi kali (×), ^ menjadi pangkat, _ menjadi indeks bawah.
// Blok :::grafik ... ::: diubah menjadi grafik (batang, batang horizontal, garis, area, lingkaran, donat, titik) beserta tabel datanya.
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

  // ===== Format grafik =====
  // Contoh penulisan di soal, pembahasan, atau materi:
  //   :::grafik batang
  //   judul: Nilai Tryout
  //   Rina: 80
  //   Budi: 90
  //   :::
  // Tipe: batang, batang horizontal, garis, area, lingkaran, donat, titik (scatter).
  // Satu baris satu data: "label: nilai" (boleh juga ; , | atau tab).
  const CH_COLORS = ['#1558FF', '#F58A1F', '#12A150', '#E5484D', '#8B5CF6', '#0891B2', '#B7791F', '#D6409F'];
  const CH_TYPES = {
    batang: 'bar', bar: 'bar', kolom: 'bar', column: 'bar', 'batang vertikal': 'bar', vertikal: 'bar',
    'batang horizontal': 'barh', horizontal: 'barh', barh: 'barh', 'batang mendatar': 'barh', mendatar: 'barh',
    garis: 'line', line: 'line',
    area: 'area', bidang: 'area', 'grafik area': 'area', 'garis area': 'area',
    lingkaran: 'pie', pie: 'pie', pai: 'pie',
    donat: 'donut', donut: 'donut', cincin: 'donut',
    titik: 'scatter', scatter: 'scatter', sebar: 'scatter', 'diagram titik': 'scatter'
  };
  const n2 = (v) => Math.round(v * 100) / 100;
  const numText = (v) => String(n2(v)).replace('.', ',');

  function chartNum(raw) {
    let s = String(raw).replace(/%/g, '').replace(/\s+/g, '');
    if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
    else if (/^-?\d+(,\d+)?$/.test(s)) s = s.replace(',', '.');
    return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
  }
  function parseChart(typeRaw, body) {
    let type = CH_TYPES[String(typeRaw || '').trim().toLowerCase()] || null;
    let title = '';
    const data = [];
    String(body || '').split(/\r?\n/).forEach((line) => {
      const t = line.trim();
      if (!t) return;
      const h = t.match(/^(judul|title|tipe|type)\s*[:=]\s*(.*)$/i);
      if (h) {
        if (/^(judul|title)$/i.test(h[1])) title = h[2].trim();
        else if (CH_TYPES[h[2].trim().toLowerCase()]) type = CH_TYPES[h[2].trim().toLowerCase()];
        return;
      }
      const d = t.match(/^(.*?)\s*[:;,|\t]\s*(-?\d[\d.,\s%]*)$/);
      if (!d || !d[1].trim()) return;
      const v = chartNum(d[2]);
      if (Number.isFinite(v)) data.push({ label: d[1].trim(), value: v });
    });
    return { type: type || 'bar', title, data };
  }

  function niceTop(max) {
    if (!(max > 0)) return 1;
    const p = Math.pow(10, Math.floor(Math.log10(max)));
    const f = max / p;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
  }
  function svgAxes(c, W, H, L, R, T, B) {
    const vals = c.data.map((d) => d.value);
    const top = niceTop(Math.max(0, ...vals) || 1);
    const bottom = Math.min(0, ...vals) < 0 ? -niceTop(-Math.min(0, ...vals)) : 0;
    const range = top - bottom;
    const plotW = W - L - R, plotH = H - T - B;
    const y = (v) => T + plotH * (1 - (v - bottom) / range);
    const grid = [];
    for (let i = 0; i <= 4; i++) {
      const v = bottom + (range * i) / 4;
      const yy = n2(y(v));
      grid.push('<line x1="' + L + '" y1="' + yy + '" x2="' + (W - R) + '" y2="' + yy + '" stroke="#E3E9F6" stroke-width="1"/>');
      grid.push('<text x="' + (L - 8) + '" y="' + n2(yy + 4) + '" text-anchor="end" font-size="11" fill="#5B6785">' + esc(numText(v)) + '</text>');
    }
    return { y, plotW, plotH, grid: grid.join(''), zeroY: n2(y(0)) };
  }
  const ariaOf = (c) => 'Grafik ' + (c.title ? c.title + '. ' : '') + c.data.map((d) => d.label + ' ' + numText(d.value)).join(', ');
  const shortLabel = (label, maxLen) => (label.length > maxLen ? label.slice(0, maxLen - 1) + '…' : label);

  function barSvg(c) {
    const W = 560, H = 300, L = 46, R = 14, T = 20, B = 54;
    const g = svgAxes(c, W, H, L, R, T, B);
    const n = c.data.length, slot = g.plotW / n;
    const bw = Math.max(8, Math.min(64, slot * 0.6));
    const maxLen = Math.max(4, Math.floor(slot / 7));
    let out = '<line x1="' + L + '" y1="' + g.zeroY + '" x2="' + (W - R) + '" y2="' + g.zeroY + '" stroke="#C9D3E8" stroke-width="1.5"/>';
    c.data.forEach((d, i) => {
      const cx = L + slot * (i + 0.5);
      const x = n2(cx - bw / 2);
      const yv = g.y(d.value), y0 = g.y(0);
      const yT = n2(Math.min(yv, y0)), hh = Math.max(2, Math.abs(n2(y0 - yv)));
      out += '<rect x="' + x + '" y="' + yT + '" width="' + n2(bw) + '" height="' + hh + '" rx="4" fill="' + CH_COLORS[0] + '"><title>' + esc(d.label + ': ' + numText(d.value)) + '</title></rect>';
      const ly = d.value >= 0 ? yT - 6 : yT + hh + 14;
      out += '<text x="' + n2(cx) + '" y="' + n2(ly) + '" text-anchor="middle" font-size="12" font-weight="800" fill="#0E1B3D">' + esc(numText(d.value)) + '</text>';
      out += '<text x="' + n2(cx) + '" y="' + (H - B + 20) + '" text-anchor="middle" font-size="12" fill="#5B6785">' + esc(shortLabel(d.label, maxLen)) + '<title>' + esc(d.label) + '</title></text>';
    });
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(ariaOf(c)) + '">' + g.grid + out + '</svg>';
  }

  function lineSvg(c) {
    const W = 560, H = 300, L = 46, R = 14, T = 20, B = 54;
    const g = svgAxes(c, W, H, L, R, T, B);
    const n = c.data.length, slot = g.plotW / n;
    const maxLen = Math.max(4, Math.floor(slot / 7));
    const pts = c.data.map((d, i) => [n2(L + slot * (i + 0.5)), n2(g.y(d.value))]);
    let out = '<polyline points="' + pts.map((p) => p.join(',')).join(' ') + '" fill="none" stroke="' + CH_COLORS[0] + '" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>';
    c.data.forEach((d, i) => {
      const x = pts[i][0], y = pts[i][1];
      out += '<circle cx="' + x + '" cy="' + y + '" r="4.5" fill="#fff" stroke="' + CH_COLORS[0] + '" stroke-width="3"><title>' + esc(d.label + ': ' + numText(d.value)) + '</title></circle>';
      out += '<text x="' + x + '" y="' + n2(y - 10) + '" text-anchor="middle" font-size="12" font-weight="800" fill="#0E1B3D">' + esc(numText(d.value)) + '</text>';
      out += '<text x="' + x + '" y="' + (H - B + 20) + '" text-anchor="middle" font-size="12" fill="#5B6785">' + esc(shortLabel(d.label, maxLen)) + '<title>' + esc(d.label) + '</title></text>';
    });
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(ariaOf(c)) + '">' + g.grid + out + '</svg>';
  }

  function pieSvg(c, donut) {
    const total = c.data.reduce((s, d) => s + d.value, 0);
    const S = 240, cx = 120, cy = 120, r = 96;
    let ang = -Math.PI / 2, out = '';
    const positive = c.data.filter((d) => d.value > 0).length;
    c.data.forEach((d, i) => {
      const a1 = ang + (d.value / total) * Math.PI * 2;
      if (d.value > 0) {
        const x0 = n2(cx + r * Math.cos(ang)), y0 = n2(cy + r * Math.sin(ang));
        const x1 = n2(cx + r * Math.cos(a1)), y1 = n2(cy + r * Math.sin(a1));
        const path = positive === 1
          ? 'M' + (cx - r) + ' ' + cy + ' A' + r + ' ' + r + ' 0 1 1 ' + (cx + r) + ' ' + cy + ' A' + r + ' ' + r + ' 0 1 1 ' + (cx - r) + ' ' + cy + ' Z'
          : 'M' + cx + ' ' + cy + ' L' + x0 + ' ' + y0 + ' A' + r + ' ' + r + ' 0 ' + (a1 - ang > Math.PI ? 1 : 0) + ' 1 ' + x1 + ' ' + y1 + ' Z';
        out += '<path d="' + path + '" fill="' + CH_COLORS[i % CH_COLORS.length] + '" stroke="#fff" stroke-width="2"><title>' + esc(d.label + ': ' + numText(d.value)) + '</title></path>';
      }
      ang = a1;
    });
    if (donut) {
      out += '<circle cx="' + cx + '" cy="' + cy + '" r="54" fill="#fff"/>'
        + '<text x="' + cx + '" y="' + (cy - 2) + '" text-anchor="middle" font-size="11" fill="#5B6785">Total</text>'
        + '<text x="' + cx + '" y="' + (cy + 16) + '" text-anchor="middle" font-size="15" font-weight="800" fill="#0E1B3D">' + esc(numText(total)) + '</text>';
    }
    return '<svg viewBox="0 0 ' + S + ' ' + S + '" role="img" aria-label="' + esc(ariaOf(c)) + '" class="mf-chart-pie">' + out + '</svg>';
  }

  function areaSvg(c) {
    const W = 560, H = 300, L = 46, R = 14, T = 20, B = 54;
    const g = svgAxes(c, W, H, L, R, T, B);
    const n = c.data.length, slot = g.plotW / n;
    const maxLen = Math.max(4, Math.floor(slot / 7));
    const pts = c.data.map((d, i) => [n2(L + slot * (i + 0.5)), n2(g.y(d.value))]);
    const poly = pts.map((p) => p[0] + ',' + p[1]).join(' ');
    const area = 'M' + pts[0][0] + ' ' + g.zeroY + ' L' + pts.map((p) => p[0] + ' ' + p[1]).join(' L') + ' L' + pts[pts.length - 1][0] + ' ' + g.zeroY + ' Z';
    let out = '<line x1="' + L + '" y1="' + g.zeroY + '" x2="' + (W - R) + '" y2="' + g.zeroY + '" stroke="#C9D3E8" stroke-width="1.5"/>'
      + '<path d="' + area + '" fill="' + CH_COLORS[0] + '" fill-opacity="0.18"/>'
      + '<polyline points="' + poly + '" fill="none" stroke="' + CH_COLORS[0] + '" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>';
    c.data.forEach((d, i) => {
      const x = pts[i][0], y = pts[i][1];
      out += '<circle cx="' + x + '" cy="' + y + '" r="4.5" fill="#fff" stroke="' + CH_COLORS[0] + '" stroke-width="3"><title>' + esc(d.label + ': ' + numText(d.value)) + '</title></circle>';
      out += '<text x="' + x + '" y="' + n2(y - 10) + '" text-anchor="middle" font-size="12" font-weight="800" fill="#0E1B3D">' + esc(numText(d.value)) + '</text>';
      out += '<text x="' + x + '" y="' + (H - B + 20) + '" text-anchor="middle" font-size="12" fill="#5B6785">' + esc(shortLabel(d.label, maxLen)) + '<title>' + esc(d.label) + '</title></text>';
    });
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(ariaOf(c)) + '">' + g.grid + out + '</svg>';
  }

  function scatterSvg(c) {
    const W = 560, H = 300, L = 46, R = 14, T = 20, B = 54;
    const g = svgAxes(c, W, H, L, R, T, B);
    const n = c.data.length, slot = g.plotW / n;
    const maxLen = Math.max(4, Math.floor(slot / 7));
    let out = '';
    c.data.forEach((d, i) => {
      const x = n2(L + slot * (i + 0.5)), y = n2(g.y(d.value));
      out += '<circle cx="' + x + '" cy="' + y + '" r="5.5" fill="' + CH_COLORS[0] + '"><title>' + esc(d.label + ': ' + numText(d.value)) + '</title></circle>';
      out += '<text x="' + x + '" y="' + n2(y - 11) + '" text-anchor="middle" font-size="12" font-weight="800" fill="#0E1B3D">' + esc(numText(d.value)) + '</text>';
      out += '<text x="' + x + '" y="' + (H - B + 20) + '" text-anchor="middle" font-size="12" fill="#5B6785">' + esc(shortLabel(d.label, maxLen)) + '<title>' + esc(d.label) + '</title></text>';
    });
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(ariaOf(c)) + '">' + g.grid + out + '</svg>';
  }

  function barhSvg(c) {
    const W = 560, T = 14, R = 58, B = 36;
    const maxName = Math.max(0, ...c.data.map((d) => d.label.length));
    const L = Math.min(170, Math.max(76, maxName * 7 + 14));
    const H = T + B + c.data.length * 40;
    const vals = c.data.map((d) => d.value);
    const top = niceTop(Math.max(0, ...vals) || 1);
    const bottom = Math.min(0, ...vals) < 0 ? -niceTop(-Math.min(0, ...vals)) : 0;
    const range = top - bottom;
    const plotW = W - L - R;
    const x = (v) => L + plotW * ((v - bottom) / range);
    let out = '';
    for (let i = 0; i <= 4; i++) {
      const v = bottom + (range * i) / 4;
      const xx = n2(x(v));
      out += '<line x1="' + xx + '" y1="' + T + '" x2="' + xx + '" y2="' + (H - B) + '" stroke="#E3E9F6" stroke-width="1"/>';
      out += '<text x="' + xx + '" y="' + (H - B + 18) + '" text-anchor="middle" font-size="11" fill="#5B6785">' + esc(numText(v)) + '</text>';
    }
    const zeroX = n2(x(0));
    out += '<line x1="' + zeroX + '" y1="' + T + '" x2="' + zeroX + '" y2="' + (H - B) + '" stroke="#C9D3E8" stroke-width="1.5"/>';
    const bh = 22, rowH = (H - T - B) / c.data.length;
    c.data.forEach((d, i) => {
      const cy = T + rowH * (i + 0.5);
      const y = n2(cy - bh / 2);
      const xv = x(d.value);
      const x0 = n2(Math.min(zeroX, xv));
      const ww = Math.max(2, Math.abs(n2(xv - zeroX)));
      out += '<rect x="' + x0 + '" y="' + y + '" width="' + ww + '" height="' + bh + '" rx="4" fill="' + CH_COLORS[0] + '"><title>' + esc(d.label + ': ' + numText(d.value)) + '</title></rect>';
      out += '<text x="' + (L - 8) + '" y="' + n2(cy + 4) + '" text-anchor="end" font-size="12" fill="#5B6785">' + esc(shortLabel(d.label, Math.max(3, Math.floor((L - 12) / 7)))) + '<title>' + esc(d.label) + '</title></text>';
      out += '<text x="' + n2(d.value >= 0 ? xv + 6 : xv - 6) + '" y="' + n2(cy + 4) + '" text-anchor="' + (d.value >= 0 ? 'start' : 'end') + '" font-size="12" font-weight="800" fill="#0E1B3D">' + esc(numText(d.value)) + '</text>';
    });
    return '<svg viewBox="0 0 ' + W + ' ' + n2(H) + '" role="img" aria-label="' + esc(ariaOf(c)) + '">' + out + '</svg>';
  }

  function chartHtml(typeRaw, body) {
    const c = parseChart(typeRaw, body);
    if (!c.data.length) {
      return '<div class="mf-chart mf-chart-bad"><b>Grafik belum bisa dibaca.</b> Tulis satu data per baris, misalnya <code>Rina: 80</code>.</div>';
    }
    const total = c.data.reduce((s, d) => s + d.value, 0);
    const bulat = c.type === 'pie' || c.type === 'donut';
    if (bulat && (c.data.some((d) => d.value < 0) || !(total > 0))) {
      return '<div class="mf-chart mf-chart-bad"><b>Grafik ' + (c.type === 'donut' ? 'donat' : 'lingkaran') + ' butuh nilai lebih dari 0.</b> Periksa lagi angkanya.</div>';
    }
    const svg = c.type === 'pie' ? pieSvg(c, false)
      : c.type === 'donut' ? pieSvg(c, true)
      : c.type === 'line' ? lineSvg(c)
      : c.type === 'area' ? areaSvg(c)
      : c.type === 'scatter' ? scatterSvg(c)
      : c.type === 'barh' ? barhSvg(c)
      : barSvg(c);
    const legend = bulat
      ? '<ul class="mf-chart-legend">' + c.data.map((d, i) =>
        '<li><span class="mf-ch-dot" style="background:' + CH_COLORS[i % CH_COLORS.length] + '"></span>' + esc(d.label) + ' — ' + esc(numText(d.value)) + ' (' + esc(numText((d.value / total) * 100)) + '%)</li>').join('') + '</ul>'
      : '';
    const rows = c.data.map((d) => '<tr><td>' + esc(d.label) + '</td><td>' + esc(numText(d.value)) + '</td></tr>').join('');
    return '<figure class="mf-chart">'
      + (c.title ? '<figcaption class="mf-chart-title">' + esc(c.title) + '</figcaption>' : '')
      + '<div class="mf-chart-body">' + svg + legend + '</div>'
      + '<table class="mf-table mf-chart-table"><thead><tr><th>Kategori</th><th>Nilai</th></tr></thead><tbody>' + rows + '</tbody></table>'
      + '</figure>';
  }

  function html(text) {
    const charts = [];
    let src = String(text === null || text === undefined ? '' : text).replace(/\r\n?/g, '\n');
    // Ambil blok grafik lebih dulu agar isinya tidak ikut diproses sebagai teks biasa.
    src = src.replace(/:::[ \t]*grafik(?:[ \t]+([^\n]*?))?[ \t]*\n([\s\S]*?):::/gi, (m, type, body) => {
      charts.push(chartHtml(type, body));
      return '\u0003' + (charts.length - 1) + '\u0004';
    });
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
    // Pasang grafik pada tempat penandanya, lalu rapikan baris baru di sekitarnya.
    for (let i = 0; i < charts.length; i++) h = h.split('\u0003' + i + '\u0004').join(charts[i]);
    h = h.replace(/(?:<br>)+(?=<figure class="mf-chart)/gi, '').replace(/(<\/figure>)(?:<br>)+/gi, '$1');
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

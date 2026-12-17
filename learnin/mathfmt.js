// Format soal berbahasa komputer: \frac{a}{b} menjadi pecahan bertumpuk,
// a/b menjadi pecahan, * atau &* menjadi kali (×), ^ menjadi pangkat, _ menjadi indeks bawah.
(function (root) {
  const esc = (s) => String(s === null || s === undefined ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  function frac(a, b) {
    return '<span class="mf-frac"><span class="mf-num">' + a + '</span><span class="mf-den">' + b + '</span></span>';
  }

  function html(text) {
    let s = esc(text);
    const store = [];
    // Semua HTML yang kita buat disimpan dulu sebagai penanda agar tidak ikut diproses aturan teks.
    const put = (h) => { store.push(h); return '\u0001' + (store.length - 1) + '\u0002'; };
    // pangkat: ^{...} atau ^angka/huruf, dan indeks bawah (dulu, agar ikut terbaca di dalam pecahan)
    s = s.replace(/\^\{([^{}]*)\}/g, (_, a) => put('<sup>' + a + '</sup>'));
    s = s.replace(/\^(-?\d+|[a-zA-Z])/g, (_, a) => put('<sup>' + a + '</sup>'));
    s = s.replace(/_\{([^{}]*)\}/g, (_, a) => put('<sub>' + a + '</sub>'));
    s = s.replace(/_(\d+)/g, (_, a) => put('<sub>' + a + '</sub>'));
    // \frac{a}{b} (diulang agar pecahan bertumpuk di dalam pecahan ikut terbaca)
    for (let i = 0; i < 5 && /\\frac\s*\{/.test(s); i++) {
      s = s.replace(/\\frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, (_, a, b) => put(frac(a, b)));
    }
    // \sqrt{x} dan sqrt(x)
    s = s.replace(/\\sqrt\s*\{([^{}]*)\}/g, (_, a) => put('<span class="mf-sqrt">√<span class="mf-rad">' + a + '</span></span>'));
    s = s.replace(/\bsqrt\(([^()]*)\)/g, (_, a) => put('<span class="mf-sqrt">√<span class="mf-rad">' + a + '</span></span>'));
    // perkalian: * atau &* menjadi ×
    s = s.replace(/(?:&amp;)?\*/g, '×');
    // pecahan biasa: 3/4, (x+1)/2, 2/x
    s = s.replace(/(^|[\s(=+\-×÷])(\([^()\s]+\)|[0-9a-zA-Z.]+)\s*\/\s*(\([^()\s]+\)|[0-9a-zA-Z.]+)(?=$|[\s)=+\-×÷,.;:!?])/g,
      (_, pre, a, b) => pre + put(frac(a, b)));
    // sisa garis miring tetap ditampilkan sebagai "per" (÷)
    s = s.replace(/(\S)\s*\/\s*(\S)/g, '$1 ÷ $2');
    // kembalikan HTML dari penanda (beberapa putaran untuk pecahan bertumpuk)
    for (let i = 0; i < 6 && /\u0001\d+\u0002/.test(s); i++) {
      s = s.replace(/\u0001(\d+)\u0002/g, (_, n) => store[Number(n)]);
    }
    return s;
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

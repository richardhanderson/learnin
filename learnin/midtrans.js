// ====== Pembayaran Midtrans Snap ======
// Aktif bila site-config.js berisi SITE.midtrans.clientKey.
// Alur: klik Beli -> fungsi Supabase 'midtrans-order' membuat tagihan -> jendela Snap terbuka
// di halaman yang sama -> Midtrans memanggil 'midtrans-webhook' -> akses masuk otomatis.
(function () {
  const cfg = (window.SITE && window.SITE.midtrans) || {};
  const clientKey = String(cfg.clientKey || '').trim();
  if (!clientKey || !window.sb) return;

  const isProd = !!cfg.production;
  const snapBase = isProd ? 'https://app.midtrans.com' : 'https://app.sandbox.midtrans.com';
  let loading = null;

  function loadSnap() {
    if (window.snap) return Promise.resolve();
    if (loading) return loading;
    loading = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = snapBase + '/snap/snap.js';
      s.setAttribute('data-client-key', clientKey);
      s.onload = () => resolve();
      s.onerror = () => { loading = null; reject(new Error('Gagal memuat Midtrans. Periksa sambungan internet.')); };
      document.head.append(s);
    });
    return loading;
  }

  window.startCheckout = async function (productId, onInfo) {
    const info = typeof onInfo === 'function' ? onInfo : function () {};
    try {
      info('Menyiapkan pembayaran…');
      await loadSnap();
      const { data, error } = await window.sb.functions.invoke('midtrans-order', { body: { product_id: productId } });
      let payload = data;
      if (error && error.context && typeof error.context.json === 'function') {
        try { payload = await error.context.json(); } catch (e) { payload = null; }
      }
      if (error || !payload || !payload.token) {
        throw new Error((payload && payload.error) || 'Gagal membuat tagihan pembayaran. Coba lagi.');
      }
      window.snap.pay(payload.token, {
        onSuccess: function () {
          info('Pembayaran berhasil. Akses masuk otomatis dalam beberapa detik…');
          setTimeout(function () { location.reload(); }, 4000);
        },
        onPending: function () {
          info('Pembayaran menunggu diselesaikan. Ikuti instruksi pembayaran; akses masuk otomatis setelah dibayar.');
        },
        onError: function () {
          info('Pembayaran gagal. Coba lagi atau hubungi halaman Kontak.');
        },
        onClose: function () {
          info('Jendela pembayaran ditutup. Klik Beli lagi untuk melanjutkan pembayaran.');
        },
      });
    } catch (e) {
      info((e && e.message) || 'Pembayaran belum bisa diproses. Coba lagi.');
    }
  };
})();

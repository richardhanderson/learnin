// Kotak pilihan (dropdown) untuk filter Subtes, Topik, Subtopik, Status, dan Tingkat kesulitan.
// Siswa hanya memilih dari daftar yang sudah diinput admin; tidak bisa mengetik bebas.
(function () {
  let seq = 0;
  window.makeCombo = function (label, placeholder) {
    const id = 'cb' + (++seq);
    const wrap = document.createElement('label');
    wrap.className = 'combo';
    const cap = document.createElement('span');
    cap.textContent = label;
    const sel = document.createElement('select');
    sel.id = id;
    sel.autocomplete = 'off';
    const placeholderText = placeholder || 'Semua';
    wrap.append(cap, sel);

    let options = [], value = '';
    const paint = () => {
      sel.textContent = '';
      const first = new Option(value ? placeholderText : placeholderText, '');
      first.disabled = !value;                 // saat kosong, pilihan "Semua …" tampil sebagai info
      sel.add(first);
      options.forEach((o) => sel.add(new Option(o, o)));
      sel.value = value;
    };

    const api = {
      el: wrap, onChange: () => {},
      get value() { return value; },
      setOptions(list) {
        options = (list || []).map(String);
        if (value && !options.includes(value)) value = '';
        paint();
      },
      setValue(v) {
        value = v && options.includes(v) ? v : '';
        paint();
      },
      clear() { value = ''; paint(); },
      setEnabled(on) { sel.disabled = !on; wrap.classList.toggle('off', !on); }
    };
    sel.addEventListener('change', () => {
      value = sel.value;
      api.onChange(value);
    });
    paint();
    return api;
  };
})();

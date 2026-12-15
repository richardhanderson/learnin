// Kotak pilihan yang bisa diketik (untuk filter Subtes, Topik, Subtopik, dan Status).
(function () {
  let seq = 0;
  window.makeCombo = function (label, placeholder) {
    const id = 'cb' + (++seq);
    const wrap = document.createElement('label');
    wrap.className = 'combo';
    const cap = document.createElement('span');
    cap.textContent = label;
    const input = document.createElement('input');
    input.type = 'text'; input.autocomplete = 'off'; input.placeholder = placeholder || '';
    input.setAttribute('list', id + '-l');
    const dl = document.createElement('datalist');
    dl.id = id + '-l';
    wrap.append(cap, input, dl);

    let options = [], value = '';
    const api = {
      el: wrap, onChange: () => {},
      get value() { return value; },
      setOptions(list) {
        options = list; dl.textContent = '';
        list.forEach((o) => { const op = document.createElement('option'); op.value = o; dl.append(op); });
      },
      setValue(v) { value = v; input.value = v; },
      clear() { value = ''; input.value = ''; },
      setEnabled(on) { input.disabled = !on; wrap.classList.toggle('off', !on); }
    };
    const find = (t) => options.find((o) => o.toLowerCase() === t.trim().toLowerCase());
    input.addEventListener('input', () => {
      if (input.value.trim() === '') { if (value !== '') { value = ''; api.onChange(''); } return; }
      const m = find(input.value);
      if (m !== undefined && m !== value) { value = m; api.onChange(m); }
    });
    input.addEventListener('change', () => {            // keluar dari kotak: harus cocok dengan salah satu pilihan
      if (input.value.trim() === '') { input.value = ''; return; }
      const m = find(input.value);
      input.value = m !== undefined ? m : value;
    });
    return api;
  };
})();

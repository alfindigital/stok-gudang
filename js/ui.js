// Pembantu DOM. Semua teks masuk lewat textContent atau text node, tidak pernah lewat HTML.
const isi = (c) => c.flat(9).filter((x) => x !== null && x !== undefined && x !== false && x !== '');
export function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else if (k === 'checked') el.checked = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...isi(children));
  return el;
}
export const fill = (el, ...children) => el.replaceChildren(...isi(children));
export const button = (label, onclick, cls = '', attrs = {}) => h('button', { type: 'button', class: `btn ${cls}`, onclick, ...attrs }, label);
export const link = (label, href, cls = '', attrs = {}) => h('a', { href, class: `btn ${cls}`, ...attrs }, label);
export const hint = (...c) => h('p', { class: 'hint' }, ...c);
export const note = (...c) => h('p', { class: 'note' }, ...c);
export const peringatan = (...c) => h('p', { class: 'problem' }, ...c);
export const actions = (...c) => h('div', { class: 'actions' }, ...c);
export const section = (title, ...c) => h('section', { class: 'block' }, title ? h('h2', {}, title) : null, ...c);
export const judul = (teks, ...c) => h('header', { class: 'kepala' }, h('h1', {}, teks), ...c);

export function field(label, input, ket) {
  if (ket) input.setAttribute('aria-describedby', `${input.id}-ket`);
  return h('div', { class: 'field' }, h('label', { for: input.id }, label), input, ket ? h('p', { class: 'hint', id: `${input.id}-ket` }, ket) : null);
}
// Kotak isian yang menulis langsung ke draf, jadi gambar ulang tidak menghapus ketikan.
export function teks(id, draf, kunci, attrs = {}) {
  const el = h(attrs.rows ? 'textarea' : 'input', { id, type: attrs.rows ? null : attrs.type || 'text', autocomplete: 'off', ...attrs, value: draf[kunci] ?? '' });
  el.addEventListener('input', () => { draf[kunci] = el.value; });
  return el;
}
// Pilihan yang sudah hilang tidak diganti diam-diam dengan pilihan pertama: kosong dan diberi tahu.
export function pilih(id, draf, kunci, options, onubah, attrs = {}) {
  const ada = options.some(([v]) => v === draf[kunci]);
  const semua = ada ? options : [['', draf[kunci] ? '(pilihan tadi sudah tidak ada, pilih lagi)' : '(pilih)'], ...options];
  const el = h('select', { id, ...attrs }, semua.map(([v, label]) => h('option', { value: v }, label)));
  el.value = ada ? draf[kunci] : '';
  el.addEventListener('change', () => { draf[kunci] = el.value; onubah?.(el.value); });
  return el;
}
export function radio(nama, draf, kunci, options, onubah) {
  return h('div', { class: 'radios', role: 'radiogroup' }, options.map(([v, label]) => {
    const input = h('input', { type: 'radio', name: nama, value: v, id: `${nama}-${v}`, checked: draf[kunci] === v });
    input.addEventListener('change', () => { draf[kunci] = v; onubah?.(v); });
    return h('label', { class: 'centang' }, input, h('span', {}, label));
  }));
}
export function centang(id, label, checked, onubah) {
  const input = h('input', { type: 'checkbox', id, checked });
  input.addEventListener('change', () => onubah(input.checked));
  return h('label', { class: 'centang' }, input, h('span', {}, label));
}

// Dialog. tombol: [label, aksi, kelas]. Aksi boleh async; galat tampil di dalam dialog yang tetap terbuka.
export function dialog(title, content, tombol = [], batal = 'Batal') {
  const dlg = document.getElementById('dlg');
  if (dlg.open) dlg.close();
  const asal = document.activeElement?.id;
  const pesan = h('p', { class: 'problem', role: 'alert', hidden: true });
  let sibuk = false;
  fill(dlg, h('h2', { id: 'dlg-judul' }, title), content, pesan, actions(
    button(batal, () => dlg.close()),
    tombol.map(([label, fn, cls]) => button(label, async () => {
      if (sibuk) return;
      sibuk = true;
      pesan.hidden = true;
      try {
        if (await fn() !== false) dlg.close();
      } catch (err) {
        pesan.textContent = err.message;
        pesan.hidden = false;
        pesan.scrollIntoView({ block: 'nearest' });
      }
      sibuk = false;
    }, cls ?? 'btn--primary'))));
  dlg.onclose = () => {
    if (dlg.open) return;
    const el = (asal && document.getElementById(asal)) || document.getElementById('main');
    el.focus({ preventScroll: true });
  };
  dlg.showModal();
}
export const beriTahu = (title, isiTeks) => dialog(title, h('p', {}, isiTeks), [], 'Mengerti');

export function unduh(nama, isiBerkas, type) {
  const url = URL.createObjectURL(new Blob([isiBerkas], { type }));
  const a = h('a', { href: url, download: nama });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

// kelasKolom: kelas per kolom (mis. 'angka' untuk rata kanan).
export const table = (caption, head, rows, kelasKolom = []) => h('div', { class: 'tablewrap', tabindex: '0', role: 'region', 'aria-label': caption },
  h('table', {}, h('caption', {}, caption), h('thead', {}, h('tr', {}, head.map((x, i) => h('th', { scope: 'col', class: kelasKolom[i] }, x)))),
    h('tbody', {}, rows.map((r) => h('tr', {}, r.map((c, i) => h('td', { class: kelasKolom[i] }, c)))))));

// Hanya isi #cetak yang ikut tercetak.
export function cetak(...children) {
  fill(document.getElementById('cetak'), ...children);
  window.print();
}

// Daftar baris barang di formulir (catat, paket, minta).
import { h, fill, button, teks } from './ui.js';
import { bacaJumlah, lengkap } from './angka.js';
import { saldoDi } from './buku.js';
import { pilihBarang } from './pilih-barang.js';
import { hooks, simpanIsian } from './ctx.js';

export function pratinjau(item, isi, saldo) {
  const ada = saldo === null ? '' : ` · tercatat di sini ${lengkap(item, saldo)}`;
  if (!isi.trim()) return `Satuan: ${[item.base, ...item.units.map((u) => u.name)].join(', ')}${ada}`;
  try { return `= ${lengkap(item, bacaJumlah(item, isi).base)}${ada}`; } catch (err) { return err.message; }
}
export const lihatBasis = (item, isi) => { try { return bacaJumlah(item, isi).base; } catch { return undefined; } };

export function daftarBaris(s, lines, { place = '', ket = '', labelJumlah = 'Jumlah', satuBarang = false } = {}) {
  const tambah = (it) => {
    let i = satuBarang ? lines.findIndex((l) => l.item === it.id) : -1;
    if (i < 0) i = lines.push({ item: it.id, text: '', ket: '' }) - 1;
    simpanIsian();
    hooks.render().then(() => document.getElementById(`jml-${i}`)?.focus());
  };
  return h('div', {},
    h('ol', { class: 'baris' }, lines.map((l, i) => {
      const item = s.items.get(l.item);
      const buang = button('Buang baris', () => { lines.splice(i, 1); simpanIsian(); hooks.render(); }, 'btn--small', { id: `buang-${i}`, 'aria-label': `Buang ${item?.name || 'baris'}` });
      if (!item || item.arch) return h('li', {}, h('p', { class: 'problem' }, item ? `${item.name} sudah diarsipkan.` : 'Barang di baris ini sudah tidak ada.'), buang);
      const saldo = place && s.places.has(place) ? saldoDi(s.buku, item.id, place) : null;
      const info = h('p', { class: 'hint', id: `info-${i}`, 'aria-live': 'polite' }, pratinjau(item, l.text, saldo));
      const input = teks(`jml-${i}`, l, 'text', { maxlength: '80', inputmode: item.units.length ? 'text' : 'decimal', enterkeyhint: 'done', 'aria-describedby': `info-${i}`,
        placeholder: item.units.length ? `3 ${item.units[0].name} + 2 ${item.base}` : item.base });
      input.addEventListener('input', () => { fill(info, pratinjau(item, l.text, saldo)); });
      return h('li', {},
        h('div', { class: 'baris__kepala' }, h('strong', {}, item.name), buang),
        h('label', { for: `jml-${i}` }, labelJumlah), input, info,
        ket ? h('div', { class: 'field' }, h('label', { for: `ket-${i}` }, ket), teks(`ket-${i}`, l, 'ket', { maxlength: '100' })) : null);
    })),
    pilihBarang(s, 'tambah-barang', lines.length ? 'Tambah barang lain' : 'Barang', tambah));
}

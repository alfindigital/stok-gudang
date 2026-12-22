// Cari barang lewat nama atau kode. Pemindai barcode USB mengetik kode lalu Enter.
import { h, fill, button } from './ui.js';
import { kunci, lengkap } from './angka.js';
import { cocokCari } from './ekspor.js';

export function pilihBarang(s, id, label, onpilih) {
  const aktif = [...s.items.values()].filter((i) => !i.arch);
  const hasil = h('div', { class: 'saran', id: `${id}-hasil` });
  const status = h('p', { class: 'hint', role: 'status' });
  const input = h('input', { id, type: 'search', autocomplete: 'off', enterkeyhint: 'search', placeholder: 'Nama, kode, atau pindai barcode' });
  const pakai = (it) => { input.value = ''; fill(hasil); status.textContent = ''; onpilih(it); };
  const tepat = () => {
    const k = kunci(input.value);
    return aktif.find((i) => kunci(i.code) === k) || aktif.find((i) => kunci(i.name) === k);
  };
  const tampil = () => {
    const q = input.value.trim();
    const cocok = q ? aktif.filter((i) => cocokCari(i, q)) : [];
    fill(hasil, cocok.slice(0, 6).map((it) => button(`${it.name} · ${it.code}`, () => pakai(it), 'btn--saran')));
    status.textContent = !q ? '' : !cocok.length ? 'Tidak ada barang yang cocok.' : cocok.length > 6 ? `${cocok.length} cocok, ketik lebih lengkap.` : '';
  };
  input.addEventListener('input', tampil);
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (e.repeat || !input.value.trim()) return;
    const it = tepat();
    const cocok = aktif.filter((i) => cocokCari(i, input.value));
    // hanya kalau jelas: kode atau nama persis, atau satu-satunya yang cocok
    if (it) pakai(it); else if (cocok.length === 1) pakai(cocok[0]); else tampil();
  });
  return h('div', { class: 'field' }, h('label', { for: id }, label), input, hasil, status);
}
export const stokRingkas = (it, n) => lengkap(it, n);

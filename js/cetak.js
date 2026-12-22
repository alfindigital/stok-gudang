// Lembar cetak: berita acara, label titipan, paket hadiah. Nama orang sengaja dibiarkan garis kosong.
import { h, button, actions, field, teks, section, cetak } from './ui.js';
import { app, aksi, draf, simpanIsian } from './ctx.js';
import { tulisDasar, tulisParts } from './angka.js';
import { namaLokasi, namaBarang } from './ekspor.js';
import { tulisHari } from './tanggal.js';

const tabel = (kepala, rows) => h('table', {}, h('thead', {}, h('tr', {}, kepala.map((k) => h('th', {}, k)))), h('tbody', {}, rows.map((r) => h('tr', {}, r.map((c) => h('td', {}, c))))));
const ttd = (...peran) => h('div', { class: 'ttd' }, peran.map((p) => h('div', {}, h('p', {}, p), h('div', { class: 'ttd__ruang' }), h('p', {}, '(................................)'))));
// Yang diketik, ditambah total satuan dasar kalau berbeda.
const jumlah = (s, l) => {
  const ketik = tulisParts(l.parts);
  const dasar = s.items.has(l.item) ? tulisDasar(s.items.get(l.item), l.base) : ketik;
  return ketik === dasar ? ketik : `${ketik} (${dasar})`;
};

export function cetakBeritaAcara(s, d, c) {
  const lembar = (untuk) => h('section', { class: 'lembar' },
    h('p', { class: 'lembar__untuk' }, `Lembar untuk ${untuk}`),
    h('h1', {}, 'Berita acara serah terima barang'),
    h('p', {}, `Catatan #${d.no} · ${tulisHari(d.day)}`),
    h('p', {}, `Dari: ${namaLokasi(s, d.place)} · Ke: ${namaLokasi(s, d.to)}${c.due ? ` · Kembali paling lambat: ${tulisHari(c.due)}` : ''}`),
    d.note ? h('p', {}, d.note) : null,
    tabel(['No.', 'Barang', 'Kode', 'Jumlah', 'Kondisi', 'Keterangan'], d.lines.map((l, i) => [i + 1, namaBarang(s, l.item), s.items.get(l.item)?.code || '', jumlah(s, l), c.baris[i]?.kondisi || '', c.baris[i]?.ket || ''])),
    h('p', {}, 'Barang di atas sudah diperiksa dan diserahterimakan.'),
    ttd('Yang menyerahkan', 'Yang menerima'));
  cetak(lembar('yang menyerahkan'), lembar('yang menerima'));
}

export function cetakLabel(s, d, c) {
  const n = /^\d{1,2}$/.test(c.label) && Number(c.label) >= 1 ? Number(c.label) : 1;
  cetak(h('section', { class: 'lembar labels' }, d.lines.flatMap((l) => Array.from({ length: n }, () => h('div', { class: 'label' },
    h('strong', {}, s.items.get(l.item)?.code || ''), h('p', {}, namaBarang(s, l.item)), h('p', {}, `Titipan · catatan #${d.no}`), h('p', {}, c.due ? `Kembali: ${tulisHari(c.due)}` : 'Kembali: ................'))))));
}

export const kodePaket = (d) => Array.from({ length: d.paket.n }, (_, i) => `H${d.no}-${String(i + 1).padStart(String(d.paket.n).length < 2 ? 2 : String(d.paket.n).length, '0')}`);

export function cetakPaket(s, d) {
  const kartu = draf('kartu', () => ({ teks: s.kv.kartu || 'Selamat menikmati. Semoga berkenan.' }));
  const isi = d.paket.isi.map((l) => `${namaBarang(s, l.item)} ${tulisParts(l.parts)}`).join(', ');
  const nama = d.paket.label || 'Paket hadiah';
  const kode = kodePaket(d);
  const kotak = teks('kartu-teks', kartu, 'teks', { rows: '3', maxlength: '300' });
  kotak.addEventListener('change', () => aksi(() => app.repo.kartuUcapan(kartu.teks)));
  return section('Cetak paket',
    field('Teks kartu ucapan', kotak),
    actions(
      button('Daftar paket', () => cetak(h('section', { class: 'lembar' }, h('h1', {}, `Daftar ${nama}`), h('p', {}, `Catatan #${d.no} · ${tulisHari(d.day)} · ${d.paket.n} paket`), h('p', {}, `Isi tiap paket: ${isi}`),
        tabel(['Kode paket', 'Diserahkan', 'Keterangan'], kode.map((k) => [k, '', ''])))), '', { id: 'cetak-daftar' }),
      button('Kartu ucapan', () => cetak(h('section', { class: 'lembar kartus' }, kode.map((k) => h('div', { class: 'kartu' }, h('p', { class: 'kartu__teks' }, kartu.teks), h('p', {}, k))))), '', { id: 'cetak-kartu-ucapan' }),
      button('Tanda terima', () => cetak(h('section', { class: 'lembar' }, h('h1', {}, `Tanda terima ${nama}`), h('p', {}, `Catatan #${d.no} · ${tulisHari(d.day)} · isi tiap paket: ${isi}`),
        tabel(['Kode paket', 'Tanggal terima', 'Tanda tangan penerima'], kode.map((k) => [k, '', h('div', { class: 'ttd__kotak' })])))), '', { id: 'cetak-tanda' })));
}

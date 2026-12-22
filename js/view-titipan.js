// Titipan gerai: kartu per gerai dan barang, laporan gerai, setoran. Semuanya jumlah barang, bukan uang.
import { h, button, link, hint, note, actions, section, judul, field, teks, pilih } from './ui.js';
import { app, hooks, draf, gantiDraf, buangDraf, idBaru, pergi } from './ctx.js';
import { campuran, lengkap, bacaJumlah } from './angka.js';
import { kartuTitipan, saldoDi } from './buku.js';
import { namaBarang, namaLokasi } from './ekspor.js';
import { tulisHari } from './tanggal.js';
import { opsiLokasi, awalCatat, isianTanggal, hariIsian, formulir, tersimpan } from './view-catat.js';
import { lokasiKembali } from './aturan.js';

export function viewTitipan(s) {
  const gerai = [...s.places.values()].filter((p) => p.type === 'titipan' && !p.arch);
  const kartu = kartuTitipan(s.buku, s.places, app.repo.hariIni());
  if (!gerai.length) {
    return [judul('Titipan'), h('div', { class: 'kosong' }, h('p', {}, 'Belum ada gerai titipan. Gerai titipan adalah tempat orang lain yang memajang barangmu.'), link('Tambah gerai di menu Data', '#/data', 'btn--primary'))];
  }
  const titip = (p) => () => {
    const d = draf('catat:pindah', awalCatat);
    gantiDraf('catat:pindah', { ...d, to: p.id, mode: d.mode || 'langsung' });
    pergi('#/tulis/pindah');
  };
  return [
    judul('Titipan'),
    hint('Angka di sini jumlah barang, bukan uang. Penjualan, pengembalian, dan setoran dianggap mengurangi titipan paling lama lebih dulu.'),
    gerai.map((p) => {
      const isi = kartu.filter((c) => c.place === p.id).sort((a, b) => namaBarang(s, a.item).localeCompare(namaBarang(s, b.item), 'id'));
      return section(p.name,
        actions(button('Titip barang', titip(p), 'btn--small', { id: `titip-${p.id}` }), link('Laporan gerai', `#/lapor/${p.id}`, 'btn--small btn--primary', { id: `lapor-${p.id}` }), link('Catat setoran', `#/setor/${p.id}`, 'btn--small', { id: `setor-${p.id}` })),
        isi.length ? h('ul', { class: 'daftar' }, isi.map((c) => {
          const it = s.items.get(c.item);
          const n = (x) => campuran(it, x);
          const angka = [['Dititip', c.titip], ['Terjual', c.jual], ['Dikembalikan', c.kembali], ['Rusak', c.rusak], ['Sudah disetor', c.setor]];
          if (c.selisih) angka.push(['Selisih hitung fisik', c.selisih]);
          return h('li', { class: 'kartu-baris' },
            h('h3', {}, h('a', { href: `#/barang/${it.id}` }, it.name)),
            c.telat.length ? h('p', { class: 'problem' }, `Lewat tanggal kembali (${tulisHari(c.telat.map((l) => l.due).sort()[0])}), masih ada ${n(c.telat.reduce((a, l) => a + l.sisa, 0))}.`) : c.due ? h('p', { class: 'hint' }, `Kembali paling lambat ${tulisHari(c.due)}.`) : null,
            h('div', { class: 'pokok' }, h('p', {}, 'Sisa di gerai', h('strong', {}, n(c.sisa))), h('p', {}, 'Belum disetor', h('strong', {}, n(c.belum)))),
            h('dl', { class: 'angka-titip' }, angka.map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, n(v))))));
        })) : hint('Belum ada titipan di gerai ini.'));
    }),
  ];
}

const gerai = (s, id) => { const p = s.places.get(id); return p && p.type === 'titipan' && !p.arch ? p : null; };
const tidakAda = () => [judul('Gerai tidak ada'), link('Ke Titipan', '#/titipan', 'btn--primary')];
const AKSI = [['jual', 'Terjual'], ['kembali', 'Dikembalikan'], ['rusak', 'Rusak']];

export function viewLapor(s, [id]) {
  const p = gerai(s, id);
  if (!p) return tidakAda();
  const nama = `lapor:${id}`;
  const d = draf(nama, () => ({ key: idBaru(), day: '', to: '', note: '', nilai: {} }));
  const barang = [...s.items.values()].filter((i) => saldoDi(s.buku, i.id, id) || Object.values(d.nilai[i.id] || {}).some(Boolean));
  if (!barang.length) return [judul(`Laporan ${p.name}`), note('Tidak ada sisa barang di gerai ini.'), link('Ke Titipan', '#/titipan', 'btn--primary')];
  // tanpa bawaan: barang yang kembali tidak boleh diam-diam masuk ke lokasi yang tidak dipilih
  const lokasi = lokasiKembali([...s.places.values()]).map((q) => [q.id, q.name]);
  return [
    judul(`Laporan ${p.name}`),
    hint('Isi yang ada saja. Kotak kosong tidak dicatat.'),
    formulir(async () => {
      const lines = Object.entries(d.nilai).flatMap(([item, v]) => AKSI.filter(([a]) => String(v[a] || '').trim()).map(([aksi]) => ({ item, aksi, text: v[aksi] })));
      const hasil = await app.repo.catat({ key: d.key, type: 'lapor', day: hariIsian(d), note: d.note, place: id, to: d.to, lines });
      buangDraf(nama);
      tersimpan(hasil);
    }, 'Simpan laporan',
    barang.map((it) => {
      const v = (d.nilai[it.id] ||= {});
      return h('fieldset', {}, h('legend', {}, it.name), h('p', { class: 'hint' }, `Sisa di gerai ${lengkap(it, saldoDi(s.buku, it.id, id))}`),
        h('div', { class: 'tiga' }, AKSI.map(([a, label]) => field(label, teks(`l-${a}-${it.id}`, v, a, { maxlength: '60', 'aria-label': `${label} ${it.name}` })))));
    }),
    field('Yang dikembalikan masuk ke', pilih('kembali-ke', d, 'to', lokasi)),
    isianTanggal(d),
    field('Keterangan (boleh kosong)', teks('ket', d, 'note', { maxlength: '200' }))),
    actions(button('Buang isian ini', () => { buangDraf(nama); pergi('#/titipan'); }, 'btn--small', { id: 'buang-isian' })),
  ];
}

export function viewSetor(s, [id]) {
  const p = gerai(s, id);
  if (!p) return tidakAda();
  const nama = `setor:${id}`;
  const d = draf(nama, () => ({ key: idBaru(), day: '', note: '', jml: {} }));
  const kartu = kartuTitipan(s.buku, s.places, app.repo.hariIni()).filter((c) => c.place === id && (c.belum > 0 || d.jml[c.item]));
  if (!kartu.length) return [judul(`Setoran ${p.name}`), note('Tidak ada penjualan yang belum disetor di gerai ini.'), link('Ke Titipan', '#/titipan', 'btn--primary')];
  return [
    judul(`Setoran ${p.name}`),
    hint('Catat jumlah barang terjual yang sudah disetor gerai. Bukan jumlah uang.'),
    formulir(async () => {
      const lines = Object.entries(d.jml).filter(([, v]) => String(v).trim()).map(([item, text]) => ({ item, text }));
      const hasil = await app.repo.setor({ key: d.key, place: id, day: hariIsian(d), note: d.note, lines });
      buangDraf(nama);
      tersimpan(hasil);
    }, 'Simpan setoran',
    kartu.map((c) => field(`${s.items.get(c.item).name}: belum disetor ${lengkap(s.items.get(c.item), c.belum)}`, teks(`s-${c.item}`, d.jml, c.item, { maxlength: '60' }))),
    isianTanggal(d),
    field('Keterangan (boleh kosong)', teks('ket', d, 'note', { maxlength: '200' }))),
    actions(button('Buang isian ini', () => { buangDraf(nama); pergi('#/titipan'); }, 'btn--small', { id: 'buang-isian' })),
  ];
}

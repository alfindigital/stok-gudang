// Halaman Stok: daftar, kartu barang, isian barang, daftar belanja.
import { h, fill, button, link, hint, note, peringatan, actions, section, judul, field, teks, pilih, centang, dialog, table, unduh, cetak } from './ui.js';
import { app, aksi, dalamDialog, hooks, draf, gantiDraf, buangDraf, idBaru, pergi, mulaiContoh } from './ctx.js';
import { campuran, tulisDasar, lengkap, isiAngka, tulisAngka, kunci } from './angka.js';
import { saldoDi, diJalan, totalBarang, daftarBelanja, pasang } from './buku.js';
import { cocokCari, namaLokasi, TIPE, kartuStok, csvKartu, teksBelanja } from './ekspor.js';
import { namaBerkas } from './teks.js';
import { tulisHari } from './tanggal.js';
import { BATAS } from './skema.js';
import { tampilDiLokasi } from './aturan.js';

const saring = { q: '', lokasi: 'semua', batas: 60, arsip: false, kosong: false };
const curigaBarang = (s, id) => [...s.places.keys()].some((p) => s.curiga.has(pasang(id, p)));

export function peringatanBatas(s) {
  const dekat = [['barang', s.items.size, BATAS.barang], ['lokasi', s.places.size, BATAS.lokasi], ['baris catatan', s.baris, BATAS.baris]].filter(([, n, m]) => n >= m * 0.9);
  return dekat.map(([nama, n, m]) => peringatan(`Hampir penuh: ${n.toLocaleString('id')} dari ${m.toLocaleString('id')} ${nama}. Unduh cadangan dan CSV.`));
}

export function viewStok(s) {
  if (!s.places.has(saring.lokasi)) saring.lokasi = 'semua';
  const semua = [...s.items.values()];
  if (!semua.length) {
    return [judul('Stok'),
      h('div', { class: 'kosong' }, h('p', {}, 'Belum ada barang. Tambahkan satu barang, lalu catat jumlahnya.'),
        actions(link('Tambah barang', '#/barang-baru', 'btn--primary'), link('Impor dari CSV', '#/data', ''),
          app.contoh ? null : button('Lihat data contoh', () => aksi(async () => { await mulaiContoh(); await hooks.render(); }), '', { id: 'contoh' })))];
  }
  const daftar = h('ul', { class: 'daftar' });
  const info = h('p', { class: 'hint', role: 'status' });
  const lagi = h('div', { class: 'actions' });
  const kosong = centang('tampil-kosong', 'Tampilkan yang kosong di lokasi ini', saring.kosong, (nyala) => { saring.kosong = nyala; saring.batas = 60; gambar(); });
  const gambar = () => {
    kosong.hidden = saring.lokasi === 'semua';
    const cocok = semua.filter((i) => i.arch === saring.arsip && cocokCari(i, saring.q)
      && tampilDiLokasi(saring.lokasi === 'semua' ? 0 : saldoDi(s.buku, i.id, saring.lokasi), saring));
    fill(daftar, cocok.slice(0, saring.batas).map((it) => {
      const n = saring.lokasi === 'semua' ? totalBarang(s.buku, it.id, s.places) : saldoDi(s.buku, it.id, saring.lokasi);
      const milik = [...s.places.values()].filter((p) => p.type !== 'titipan').reduce((a, p) => a + saldoDi(s.buku, it.id, p.id), 0);
      const jalan = diJalan(s.buku, it.id);
      const gabung = campuran(it, n), dasar = tulisDasar(it, n);
      return h('li', {}, h('a', { href: `#/barang/${it.id}`, class: 'baris-barang' },
        h('span', { class: 'nama' }, h('strong', {}, it.name), h('small', {}, it.cat ? `${it.code} · ${it.cat}` : it.code),
          !it.arch && it.min && milik < it.min ? h('span', { class: 'tanda tanda--kurang' }, 'di bawah minimum') : null,
          curigaBarang(s, it.id) ? h('span', { class: 'tanda tanda--kurang' }, 'perlu hitung fisik') : null,
          jalan && saring.lokasi === 'semua' ? h('span', { class: 'tanda' }, `${campuran(it, jalan)} di jalan`) : null),
        h('span', { class: 'jumlah' }, h('strong', {}, gabung), gabung === dasar ? null : h('small', {}, dasar))));
    }));
    info.textContent = cocok.length ? (cocok.length > saring.batas ? `Tampil ${saring.batas} dari ${cocok.length}.` : '') : saring.lokasi !== 'semua' && !saring.q ? 'Tidak ada stok di lokasi ini.' : 'Tidak ada barang yang cocok.';
    fill(lagi, cocok.length > saring.batas ? button('Tampilkan lebih banyak', () => { saring.batas += 100; gambar(); }) : null);
  };
  const cari = teks('cari', saring, 'q', { type: 'search', placeholder: 'Nama, kode, atau pindai barcode', 'aria-label': 'Cari barang' });
  cari.addEventListener('input', () => { saring.batas = 60; gambar(); });
  cari.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    const it = semua.find((i) => kunci(i.code) === kunci(cari.value));
    if (it) { saring.q = ''; pergi(`#/barang/${it.id}`); }
  });
  gambar();
  const belanja = daftarBelanja(semua, s.places, s.buku).length;
  return [
    judul('Stok', link('Tambah barang', '#/barang-baru', 'btn--primary')),
    ...peringatanBatas(s),
    h('div', { class: 'saringan' }, cari,
      pilih('saring-lokasi', saring, 'lokasi', [['semua', 'Total semua lokasi'], ...[...s.places.values()].filter((p) => !p.arch).map((p) => [p.id, p.name])], gambar, { 'aria-label': 'Tampilkan stok di' })),
    kosong,
    actions(link(belanja ? `Daftar belanja (${belanja})` : 'Daftar belanja', '#/belanja', 'btn--small'),
      semua.some((i) => i.arch) ? button(saring.arsip ? 'Kembali ke barang aktif' : 'Lihat arsip', () => { saring.arsip = !saring.arsip; hooks.render(); }, 'btn--small', { id: 'arsip' }) : null),
    daftar, info, lagi,
  ];
}

const pilihanKartu = new Map();

export function viewBarang(s, [id]) {
  const it = s.items.get(id);
  if (!it) return [judul('Barang tidak ada'), link('Ke Stok', '#/', 'btn--primary')];
  const lokasi = [...s.places.values()].filter((p) => !p.arch || saldoDi(s.buku, id, p.id));
  const jalan = s.buku.jalan.filter((j) => j.item === id);
  const total = totalBarang(s.buku, id, s.places);
  const pakai = s.docs.some((d) => d.lines.some((l) => l.item === id)) || s.requests.some((r) => r.lines.some((l) => l.item === id));
  const kartuDi = pilihanKartu.get(id) || pilihanKartu.set(id, { p: lokasi.find((p) => saldoDi(s.buku, id, p.id))?.id || lokasi[0]?.id, batas: 50 }).get(id);
  const rows = kartuStok(s, id, kartuDi.p);
  const nomor = (r) => h('a', { href: `#/c/${r.id}` }, `#${r.no} · ${tulisHari(r.day)}`);
  // angka dan satuannya tidak boleh terpisah baris
  const rapat = (n) => campuran(it, n).replace(/(\d) /g, '$1\u00a0');
  const angkaKartu = (r) => [r.masuk ? rapat(r.masuk) : '', r.keluar ? rapat(r.keluar) : '', rapat(r.saldo)];
  const KEPALA = ['Tanggal', 'No.', 'Keterangan', 'Masuk', 'Keluar', 'Saldo'];
  const ke = (type) => () => {
    const nama = `catat:${type}`;
    const d = draf(nama, () => ({ key: idBaru(), day: '', note: '', place: '', to: '', mode: '', due: '', lines: [] }));
    if (!d.lines.some((l) => l.item === id)) gantiDraf(nama, { ...d, lines: [...d.lines, { item: id, text: '', ket: '' }] });
    pergi(`#/tulis/${type}`);
  };
  return [
    judul(it.name, link('Ubah', `#/ubah/${id}`, 'btn--small')),
    hint(`Kode ${it.code}${it.cat ? ` · ${it.cat}` : ''} · satuan dasar ${it.base}${it.whole ? ' (utuh)' : ''}${it.units.map((u) => ` · 1 ${u.name} = ${tulisAngka(u.size)} ${it.base}`).join('')}${it.min ? ` · minimum ${lengkap(it, it.min)}` : ''}`),
    it.note ? hint(it.note) : null,
    it.arch ? note('Barang ini diarsipkan.') : null,
    h('div', { class: 'rak' }, h('p', {}, 'Total (semua lokasi dan di jalan)'), h('p', { class: 'rak__angka' }, campuran(it, total)), h('p', {}, tulisDasar(it, total))),
    h('ul', { class: 'rinci' }, lokasi.map((p) => h('li', {}, h('span', {}, `${p.name} (${TIPE[p.type]})`, s.curiga.has(pasang(id, p.id)) ? h('span', { class: 'tanda tanda--kurang' }, 'perlu hitung fisik') : null), h('strong', {}, lengkap(it, saldoDi(s.buku, id, p.id))))),
      jalan.map((j) => h('li', {}, h('a', { href: `#/c/${j.doc.id}` }, `Di jalan ke ${namaLokasi(s, j.doc.to)} (#${j.doc.no})`), h('strong', {}, lengkap(it, j.base)))),
      s.buku.kurang.get(id) ? h('li', {}, h('span', {}, 'Kurang di jalan (tidak masuk total)'), h('strong', {}, lengkap(it, s.buku.kurang.get(id)))) : null),
    it.arch ? null : actions(button('Barang masuk', ke('masuk'), 'btn--primary', { id: 'cepat-masuk' }), button('Keluar', ke('keluar'), '', { id: 'cepat-keluar' }), button('Pindah', ke('pindah'), '', { id: 'cepat-pindah' })),
    section('Kartu stok',
      field('Lokasi', pilih('kartu-lokasi', kartuDi, 'p', lokasi.map((p) => [p.id, p.name]), () => hooks.render())),
      rows.length ? h('div', {},
        rows.length > kartuDi.batas ? button(`Tampilkan semua (${rows.length} baris)`, () => { kartuDi.batas = rows.length; hooks.render(); }, 'btn--small', { id: 'kartu-semua' }) : null,
        table(`Kartu stok ${it.name} di ${namaLokasi(s, kartuDi.p)}`, ['Catatan', 'Masuk', 'Keluar', 'Saldo'], rows.slice(-kartuDi.batas).map((r) => [[nomor(r), r.ket], ...angkaKartu(r)]), ['lebar', 'angka', 'angka', 'angka']),
        actions(button('Cetak kartu stok', () => cetak(h('section', { class: 'lembar' }, h('h1', {}, 'Kartu stok'),
          h('p', {}, `${it.name} · kode ${it.code} · ${namaLokasi(s, kartuDi.p)} · dicetak ${tulisHari(app.repo.hariIni())}`),
          h('table', {}, h('thead', {}, h('tr', {}, KEPALA.map((k) => h('th', {}, k)))),
            h('tbody', {}, rows.map((r) => h('tr', {}, [tulisHari(r.day), `#${r.no}`, r.ket, r.masuk ? campuran(it, r.masuk) : '', r.keluar ? campuran(it, r.keluar) : '', campuran(it, r.saldo)].map((c) => h('td', {}, c)))))))), '', { id: 'cetak-kartu' }),
          button('Unduh CSV', () => unduh(namaBerkas(`kartu-${it.code.replace(/[^\w-]+/g, '-')}`, app.repo.hariIni(), 'csv'), csvKartu(s, [[id, kartuDi.p]]), 'text/csv;charset=utf-8'), '', { id: 'csv-kartu' })))
        : hint('Belum ada gerak barang ini di lokasi tersebut.')),
    section('Lainnya', actions(
      button(it.arch ? 'Keluarkan dari arsip' : 'Arsipkan', () => aksi(async () => { await app.repo.arsipBarang(id, !it.arch); await hooks.render(); }), '', { id: 'arsipkan' }),
      pakai ? null : button('Hapus barang', () => dialog('Hapus barang ini?', h('p', {}, `${it.name} belum punya catatan, jadi boleh dihapus.`),
        [['Hapus', () => dalamDialog(async () => { await app.repo.hapusBarang(id); pergi('#/'); }), 'btn--danger']]), 'btn--danger', { id: 'hapus' }))),
  ];
}

const awalBarang = (it) => {
  const u = (i) => ({ name: it?.units[i]?.name || '', size: it?.units[i] ? isiAngka(it.units[i].size) : '' });
  const a = u(0), b = u(1), c = u(2);
  return { code: it?.code || '', name: it?.name || '', cat: it?.cat || '', base: it?.base || '', whole: it?.whole || false,
    n1: a.name, s1: a.size, n2: b.name, s2: b.size, n3: c.name, s3: c.size, min: it?.min ? isiAngka(it.min) : '', note: it?.note || '' };
};

export function viewFormBarang(s, [id]) {
  const it = id ? s.items.get(id) : null;
  if (id && !it) return [judul('Barang tidak ada'), link('Ke Stok', '#/', 'btn--primary')];
  const nama = `barang:${id || 'baru'}`;
  const kini = awalBarang(it);
  const asal = it ? JSON.stringify(it) : '';
  let d = draf(nama, () => ({ ...kini, dasar: kini, asal }));
  // isian yang belum disentuh mengikuti data terbaru
  if (Object.keys(kini).every((k) => d[k] === d.dasar[k])) d = gantiDraf(nama, { ...kini, dasar: kini, asal });
  const basi = Object.keys(kini).some((k) => kini[k] !== d.dasar[k]);
  const pesan = h('p', { class: 'problem', role: 'alert', hidden: true });
  let sibuk = false;
  const simpan = async (e) => {
    e.preventDefault();
    if (sibuk) return;
    sibuk = true;
    pesan.hidden = true;
    try {
      if (basi) throw new Error('Barang ini berubah di tab lain sesudah kamu mulai mengisi. Muat ulang isian dulu.');
      const x = await dalamDialog(() => app.repo.simpanBarang({ id, lihat: id ? d.asal : undefined, code: d.code, name: d.name, cat: d.cat, base: d.base, whole: d.whole, min: d.min, note: d.note,
        units: [1, 2, 3].map((i) => ({ name: d[`n${i}`], size: d[`s${i}`] })) }));
      buangDraf(nama);
      hooks.kabar(`${x.name} tersimpan.`);
      pergi(`#/barang/${x.id}`);
    } catch (err) {
      pesan.textContent = err.message;
      pesan.hidden = false;
      pesan.scrollIntoView({ block: 'nearest' });
      sibuk = false;
    }
  };
  const kode = teks('b-kode', d, 'code', { maxlength: '40' });
  // pemindai barcode mengetik lalu Enter: pindah ke nama, jangan simpan dulu
  kode.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); document.getElementById('b-nama').focus(); } });
  return [
    judul(it ? 'Ubah barang' : 'Barang baru'),
    basi ? h('div', { class: 'banner banner--bad', role: 'alert' }, h('span', {}, 'Barang ini berubah di tab lain.'), button('Muat ulang isian', () => { buangDraf(nama); hooks.render(); }, 'btn--small', { id: 'muat-isian' })) : null,
    h('form', { onsubmit: simpan, novalidate: true },
      field('Nama barang', teks('b-nama', d, 'name', { maxlength: '80' })),
      field('Kode', kode, 'Boleh dipindai dari barcode. Kosong berarti dibuatkan.'),
      field('Kategori (boleh kosong)', teks('b-kategori', d, 'cat', { maxlength: '40' })),
      field('Satuan dasar (yang terkecil)', teks('b-dasar', d, 'base', { maxlength: '20', placeholder: 'kg, meter, buah' }), 'Tidak bisa diganti sesudah ada catatan.'),
      centang('b-utuh', 'Utuh: tidak bisa dipecah (buah, kaleng)', d.whole, (v) => { d.whole = v; }),
      h('fieldset', {}, h('legend', {}, 'Satuan lain (boleh kosong, paling banyak 3)'),
        [1, 2, 3].map((i) => h('div', { class: 'satuan' },
          field(`Satuan ${i}`, teks(`b-n${i}`, d, `n${i}`, { maxlength: '20', placeholder: ['sak', 'dus', 'batang'][i - 1] })),
          field('Isinya (satuan dasar)', teks(`b-s${i}`, d, `s${i}`, { maxlength: '12', inputmode: 'decimal' }))))),
      field('Batas minimum (boleh kosong)', teks('b-min', d, 'min', { maxlength: '60' }), 'Contoh: 200 atau 5 sak + 10 kg. Gunanya untuk daftar belanja.'),
      field('Catatan (boleh kosong)', teks('b-catatan', d, 'note', { maxlength: '200' })),
      pesan,
      actions(h('button', { type: 'submit', class: 'btn btn--primary', id: 'b-simpan' }, 'Simpan barang'),
        button('Buang isian', () => { buangDraf(nama); pergi(id ? `#/barang/${id}` : '#/'); }, '', { id: 'b-buang' }))),
  ];
}

export function viewBelanja(s) {
  const daftar = daftarBelanja([...s.items.values()], s.places, s.buku);
  const isiTeks = teksBelanja(daftar);
  const kotak = h('textarea', { id: 'belanja-teks', rows: '6', readonly: true, value: isiTeks, 'aria-label': 'Daftar belanja sebagai teks' });
  return [
    judul('Daftar belanja'),
    hint('Barang yang total di toko dan gudang di bawah batas minimum. Stok di gerai titipan dan di jalan ditampilkan, tapi tidak dihitung.'),
    daftar.length ? h('ul', { class: 'daftar' }, daftar.map((b) => h('li', {}, h('a', { href: `#/barang/${b.item.id}`, class: 'baris-barang' },
      h('span', { class: 'nama' }, h('strong', {}, b.item.name), h('small', {}, `ada ${campuran(b.item, b.milik)}, minimum ${campuran(b.item, b.item.min)}`),
        b.gerai || b.jalan ? h('small', {}, `di gerai ${campuran(b.item, b.gerai)}, di jalan ${campuran(b.item, b.jalan)}`) : null),
      h('span', { class: 'jumlah' }, h('small', {}, 'kurang'), h('strong', {}, campuran(b.item, b.kurang)), h('small', {}, tulisDasar(b.item, b.kurang)))))))
      : h('p', { class: 'kosong' }, 'Tidak ada barang di bawah minimum. Batas minimum diisi di halaman ubah barang.'),
    daftar.length ? h('div', {}, kotak, actions(
      button('Salin teks', () => { const gagal = () => { kotak.select(); hooks.kabar('Tidak bisa menyalin otomatis. Teksnya sudah dipilih, salin manual.'); };
        navigator.clipboard?.writeText(isiTeks).then(() => hooks.kabar('Daftar disalin.'), gagal) ?? gagal(); }, 'btn--primary', { id: 'salin' }),
      button('Unduh .txt', () => unduh(namaBerkas('belanja', app.repo.hariIni(), 'txt'), isiTeks, 'text/plain;charset=utf-8'), '', { id: 'unduh-belanja' }))) : null,
  ];
}

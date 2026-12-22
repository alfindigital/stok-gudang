import test from 'node:test';
import assert from 'node:assert/strict';
import { siapkan, ditolak, t } from './helpers.js';
import { bacaTakaran, bacaJumlah, isiAngka, campuran, MENDUA } from '../js/angka.js';
import { statusMinta, barisBasi } from '../js/repo.js';
import { daftarBelanja, diJalan } from '../js/buku.js';
import { rencanaImpor } from '../js/impor.js';
import { csvStok, csvCatatan, csvContoh, csvKartu } from '../js/ekspor.js';
import { bacaHuruf, uraiCsv, selCsv, lepasJaga } from '../js/teks.js';
import { hariSah } from '../js/tanggal.js';

const semen = { name: 'Semen', base: 'kg', whole: false, units: [{ name: 'sak', size: 40000 }] };

test('angka: yang tidak jelas tidak jadi 0 atau angka lain', () => {
  assert.equal(bacaTakaran('1.500'), MENDUA);
  assert.equal(bacaTakaran('1,500'), MENDUA);
  assert.equal(bacaTakaran('1.500', 'ribuan'), 1500000);
  assert.equal(bacaTakaran('1.500', 'desimal'), 1500);
  for (const x of ['', ' ', '-1', '1e3', '12a', '1,2,3', 'NaN', '1.2345', '0x10', '99999999999']) assert.equal(bacaTakaran(x), null, x);
  for (let n = 0; n < 4_000_000; n += 997) assert.equal(bacaTakaran(isiAngka(n)), n);
});

test('jumlah gabungan dan penolakannya', () => {
  for (const x of ['3 sak + 12 kg', '3 sak 12 kg', '3sak+12kg', ' 3 SAK + 12 KG ']) assert.equal(bacaJumlah(semen, x).base, 132000, x);
  assert.equal(bacaJumlah(semen, '12,5').base, 12500);
  for (const [x, p] of [['3 sak 12', /tidak dikenal/], ['3 zak', /tidak dikenal/], ['-2 kg', /tidak terbaca/], ['sak', /tidak terbaca/], ['0', /lebih dari 0/], ['', /belum diisi/], ['1.500 kg', /dua cara/], ['3 sak +', /tanda \+/], ['0,001 sak + abc', /tidak terbaca/]]) assert.throws(() => bacaJumlah(semen, x), p, x);
  assert.throws(() => bacaJumlah({ ...semen, units: [{ name: 'ons', size: 1001 }] }, '0,001 ons'), /tidak pas/);
  assert.throws(() => bacaJumlah({ ...semen, base: 'buah', whole: true, units: [] }, '1,5'), /utuh/);
  assert.equal(bacaJumlah({ ...semen, base: 'm3', units: [{ name: 'rit', size: 7000 }] }, '1 rit + 2 m3').base, 9000);
  assert.equal(campuran(semen, -45000), '-1 sak 5 kg');
  assert.equal(campuran(semen, 0), '0 kg');
  assert.ok(!hariSah('2026-02-29') && hariSah('2028-02-29') && !hariSah('2026-13-01'));
});

test('barang: kode unik, satuan dasar terkunci, hapus dan arsip', async () => {
  const x = await siapkan();
  const a = await x.barang({ code: 'AB1', name: 'A', units: [{ name: 'sak', size: '40' }], min: '2 sak' });
  assert.equal(a.min, 80000);
  await ditolak(x.barang({ code: 'ab1', name: 'B' }), /sudah dipakai/);
  const b = await x.barang({ name: 'B' });
  assert.match(b.code, /^B\d{4}$/);
  const sebelum = x.db.snapshot();
  await x.repo.simpanBarang({ ...a, units: a.units.map((u) => ({ name: u.name, size: isiAngka(u.size) })), min: isiAngka(a.min) });
  assert.equal(x.db.snapshot(), sebelum, 'simpan tanpa mengubah tidak mengubah apa pun');
  await x.catat('masuk', [[a, '1 sak']]);
  await ditolak(x.repo.simpanBarang({ ...a, base: 'gram', units: [], min: '' }), /tidak bisa diganti/);
  await ditolak(x.repo.hapusBarang(a.id), /tidak bisa dihapus/);
  await ditolak(x.repo.arsipBarang(a.id, true), /masih ada/);
  const g = await x.lokasi('Gudang');
  const kirim = await x.catat('pindah', [[a, '40']], { to: g.id, mode: 'kirim' });
  await ditolak(x.repo.arsipBarang(a.id, true), /di jalan/);
  await ditolak(x.repo.arsipLokasi(g.id, true), /di jalan/);
  await x.repo.terima({ key: x.kunci(), ref: kirim.id, lines: [{ text: '0', alasan: 'hilang' }] });
  await x.repo.arsipBarang(a.id, true);
  await ditolak(x.catat('masuk', [[a, '1']]), /diarsipkan/);
  await ditolak(x.repo.batal(kirim.id, 'x'), /sudah diterima/);
  await x.repo.hapusBarang(b.id);
});

test('batal: saldo tidak boleh minus di titik mana pun, dan urutan tanggal sama = urutan masuk', async () => {
  const x = await siapkan();
  const a = await x.barang({ name: 'A' });
  const m = await x.catat('masuk', [[a, '10']], { day: t(1) });
  const k = await x.catat('keluar', [[a, '10']], { day: t(2) });
  await x.catat('masuk', [[a, '10']], { day: t(3) });
  await ditolak(x.repo.batal(m.id, 'x'), /menjadi -10 kg pada 2 Mar 2026/);
  await ditolak(x.repo.batal(m.id, ''), /alasan/);
  await ditolak(x.catat('keluar', [[a, '1']], { day: t(2) }), /Stok tidak cukup/);
  await x.repo.batal(k.id, 'x');
  await x.repo.batal(m.id, 'x');
  await ditolak(x.repo.batal(m.id, 'x'), /sudah dibatalkan/);
  assert.equal(await x.saldo(a), 10000);
});

test('pembatalan terima dan kirim', async () => {
  const x = await siapkan();
  const g = await x.lokasi('Gudang');
  const a = await x.barang({ name: 'A' });
  await x.catat('awal', [[a, '10']]);
  const kirim = await x.catat('pindah', [[a, '6']], { to: g.id, mode: 'kirim' });
  const tr = (await x.repo.terima({ key: x.kunci(), ref: kirim.id, lines: [{ text: '6' }] })).doc;
  await x.catat('keluar', [[a, '1']], { place: g.id });
  await ditolak(x.repo.batal(tr.id, 'x'), /Tidak bisa dibatalkan/);
  await ditolak(x.repo.batal(kirim.id, 'x'), /penerimaan/);
  assert.equal(await x.saldo(a, g), 5000);
});

test('permintaan: tidak mengubah stok sampai disetujui', async () => {
  const x = await siapkan();
  const g = await x.lokasi('Gudang');
  const a = await x.barang({ name: 'A' });
  await x.catat('masuk', [[a, '10']], { place: g.id });
  const r = await x.repo.minta({ key: x.kunci(), from: 'toko', to: g.id, lines: [{ item: a.id, text: '20' }] });
  assert.equal(await x.saldo(a, g), 10000);
  await ditolak(x.repo.setujui(r.id, { key: x.kunci(), lines: [{ text: '20' }] }), /Stok tidak cukup/);
  await ditolak(x.repo.setujui(r.id, { key: x.kunci(), lines: [{ text: '21' }] }), /lebih/);
  await ditolak(x.repo.setujui(r.id, { key: x.kunci(), lines: [{ text: '0' }] }), /tolak saja/);
  const key = x.kunci();
  const { doc } = await x.repo.setujui(r.id, { key, lines: [{ text: '8' }] });
  assert.equal((await x.repo.setujui(r.id, { key, lines: [{ text: '8' }] })).sudah, true);
  await ditolak(x.repo.setujui(r.id, { key: x.kunci(), lines: [{ text: '1' }] }), /sudah diputuskan/);
  let s = await x.s();
  assert.equal(statusMinta(s.requests[0], s), 'disetujui');
  assert.equal(diJalan(s.buku, a.id), 8000);
  await x.repo.batal(doc.id, 'x');
  s = await x.s();
  assert.equal(statusMinta(s.requests[0], s), 'diminta');
  await x.repo.tolakMinta(r.id, 'habis');
  await ditolak(x.repo.tolakMinta(r.id, 'lagi'), /sudah diputuskan/);
});

test('hitung fisik: kosong bukan 0, baris bergerak ditandai hitung ulang', async () => {
  const x = await siapkan();
  const a = await x.barang({ name: 'A' });
  const b = await x.barang({ name: 'B', units: [{ name: 'sak', size: '40' }] });
  await x.catat('masuk', [[a, '10'], [b, '80']], { day: t(10) });
  await x.repo.isiDraf('toko', a.id, '9');
  await x.repo.isiDraf('toko', b.id, '1 sak');
  let s = await x.s();
  const key = s.drafts.get('toko').key;
  assert.equal(s.drafts.get('toko').lines.length, 2);
  await x.catat('masuk', [[a, '1']], { day: t(2) }); // bertanggal mundur juga gerak
  s = await x.s();
  const d = s.drafts.get('toko');
  assert.ok(barisBasi(s, 'toko', d.lines.find((l) => l.item === a.id)));
  assert.ok(!barisBasi(s, 'toko', d.lines.find((l) => l.item === b.id)));
  await ditolak(x.repo.simpanHitung('toko', { key, lihat: [{ item: a.id, base: 9000 }, { item: b.id, base: 40000 }] }), /baru bergerak/);
  const { doc } = await x.repo.simpanHitung('toko', { key, lihat: [{ item: b.id, base: 40000 }] });
  assert.equal(doc.lines.length, 1);
  assert.equal(await x.saldo(a), 11000);
  s = await x.s();
  assert.equal(s.drafts.get('toko').lines.length, 1);
  assert.equal((await x.repo.simpanHitung('toko', { key, lihat: [{ item: b.id, base: 40000 }] })).sudah, true);
  // isi satuan diganti: baris harus dihitung ulang
  await x.repo.isiDraf('toko', b.id, '1 sak');
  await x.repo.simpanBarang({ ...b, units: [{ name: 'sak', size: '50' }], min: '' });
  s = await x.s();
  assert.ok(barisBasi(s, 'toko', s.drafts.get('toko').lines.find((l) => l.item === b.id)));
  await x.repo.isiDraf('toko', b.id, '');
  await x.repo.isiDraf('toko', a.id, '');
  assert.equal((await x.s()).drafts.get('toko').lines.length, 0);
});

test('daftar belanja: gerai dan di jalan tidak dihitung', async () => {
  const x = await siapkan();
  const g = await x.lokasi('Gudang');
  const gerai = await x.lokasi('Gerai', 'titipan');
  const a = await x.barang({ name: 'A', min: '10' });
  await x.catat('masuk', [[a, '20']]);
  await x.catat('pindah', [[a, '8']], { to: gerai.id, mode: 'langsung' });
  await x.catat('pindah', [[a, '5']], { to: g.id, mode: 'kirim' });
  const s = await x.s();
  const [b] = daftarBelanja([...s.items.values()], s.places, s.buku);
  assert.deepEqual([b.milik, b.gerai, b.jalan, b.kurang], [7000, 8000, 5000, 3000]);
});

test('impor: galat bernomor baris, angka mendua ditanyakan, kode lama tidak ditimpa', async () => {
  const x = await siapkan();
  await x.barang({ code: 'LAMA', name: 'Lama' });
  const teks = 'kode;nama;satuan dasar;satuan 2;isi 2;jumlah;lokasi\r\nLAMA;Lama;kg;;;1;Toko\r\nP1;"Paku\nbesar";kg;dus;25;1.500;Toko\r\nP2;;kg;;;1;Toko\r\nP3;Tiga;kg;;;abc;Toko\r\nP4;Empat;kg;;;"2";Toko\r\n';
  let s = await x.s();
  const tanya = rencanaImpor(teks, s);
  assert.deepEqual(tanya.butuhCara, { no: 3, kolom: 'jumlah', teks: '1.500' });
  const r = rencanaImpor(teks, s, 'ribuan');
  assert.deepEqual(r.galat.map((g) => g.no), [2, 5, 6]);
  assert.equal(r.items.length, 2);
  assert.equal(r.items[0].name, 'Paku besar');
  assert.equal(r.items[0].stok[0].base, 1500000);
  assert.equal(rencanaImpor(teks, s, 'desimal').items[0].stok[0].base, 1500);
  const key = x.kunci();
  await x.repo.impor(r, key);
  await x.repo.impor(r, key);
  s = await x.s();
  assert.equal(s.items.size, 3);
  assert.equal(s.docs.length, 1);
  assert.equal(rencanaImpor('nama;satuan dasar\n"a', s).fatal !== undefined, true);
  assert.equal(rencanaImpor('a,b\n1,2', s).fatal !== undefined, true);
});

test('berkas windows-1252, BOM, koma, dan penjagaan rumus', () => {
  assert.equal(bacaHuruf(new Uint8Array([0x63, 0x61, 0x66, 0xe9])), 'café');
  assert.equal(uraiCsv('\uFEFFa,b\n1,"x ""y"""').rows[1].sel[1], 'x "y"');
  for (const v of ['=1+1', '+2', '-3', '@x', "'=a", 'a;=b', ' =c']) {
    const out = selCsv(v);
    assert.equal(lepasJaga(uraiCsv(out).rows[0].sel[0]), v, v);
    assert.doesNotMatch(uraiCsv(out).rows[0].sel[0], /^\s*[=+\-@]/);
  }
});

test('ekspor stok bisa diimpor ke aplikasi kosong dengan stok sama', async () => {
  const x = await siapkan();
  const g = await x.lokasi('Gudang, belakang');
  const gerai = await x.lokasi('=Gerai', 'titipan');
  const a = await x.barang({ code: '=1', name: '-Semen "A"; =x', units: [{ name: 'sak', size: '1,5' }, { name: 'palet', size: '1500' }], min: '01,125', note: '@cat' });
  const b = await x.barang({ name: 'Kosong', base: 'buah', whole: true });
  await x.catat('masuk', [[a, '1234,567']]);
  await x.catat('masuk', [[a, '01,125']], { place: g.id });
  await x.catat('pindah', [[a, '5']], { to: gerai.id, mode: 'langsung' });
  const s = await x.s();
  const y = await siapkan();
  const r = rencanaImpor(csvStok(s), await y.s());
  assert.deepEqual(r.galat, []);
  await y.repo.impor(r, y.kunci());
  const s2 = await y.s();
  const ringkas = (q) => [...q.items.values()].map((i) => [i.code, i.name, i.base, i.whole, i.units, i.min, i.note,
    [...q.places.values()].map((p) => [p.name, p.type, q.buku.saldo.get(`${i.id}|${p.id}`) || 0]).filter((z) => z[2]).sort()]).sort();
  assert.deepEqual(ringkas(s2), ringkas(s));
  assert.equal(csvStok(s2), csvStok(s));
  assert.doesNotMatch(csvCatatan(s), /(^|,)[=+\-@]/m);
  assert.doesNotMatch(csvKartu(s, [[a.id, 'toko']]), /(^|,)[=+\-@]/m);
  const contoh = rencanaImpor(csvContoh(), await (await siapkan()).s());
  assert.deepEqual([contoh.galat.length, contoh.items.length], [0, 2]);
});

test('batas: melewati jumlah lokasi ditolak', async () => {
  const x = await siapkan();
  for (let i = 0; i < 19; i += 1) await x.lokasi(`L${i}`);
  await ditolak(x.lokasi('satu lagi'), /Batas 20/);
});

test('ubah barang dari tab basi ditolak di dalam transaksi', async () => {
  const x = await siapkan();
  const a = await x.barang({ name: 'A' });
  const lihat = JSON.stringify(a);
  await x.repo.simpanBarang({ ...a, name: 'A baru', min: '' });
  await ditolak(x.repo.simpanBarang({ ...a, note: 'dari tab lama', min: '', lihat }), /berubah di tab lain/);
});

test('impor dobel tanpa kode dan tanpa stok tidak menggandakan barang; kode setengah ditulis ditolak', async () => {
  const x = await siapkan();
  const r = rencanaImpor('nama,satuan dasar\nPaku,kg\n', await x.s());
  const key = x.kunci();
  await Promise.all([x.repo.impor(r, key), x.repo.impor(r, key)]);
  assert.equal((await x.s()).items.size, 1);
  const q = rencanaImpor('kode,nama,satuan dasar,jumlah,batas minimum\nZ1,Lem,buah,1,\n,Lem,buah,2,\nZ1,Lem,buah,1,9\n', await x.s());
  assert.deepEqual(q.galat.map((g) => g.no), [3, 4]);
});

test('arsip barang ditolak selama ada penjualan gerai belum disetor', async () => {
  const x = await siapkan();
  const g = await x.lokasi('G', 'titipan');
  const a = await x.barang({ name: 'A' });
  await x.catat('masuk', [[a, '1']], { place: g.id });
  await x.catat('lapor', [[a, '1', { aksi: 'jual' }]], { place: g.id });
  await ditolak(x.repo.arsipBarang(a.id, true), /belum disetor/);
});

test('setoran bertanggal sebelum penjualannya ditolak', async () => {
  const x = await siapkan();
  const g = await x.lokasi('G', 'titipan');
  const a = await x.barang({ name: 'A' });
  await x.catat('masuk', [[a, '5']], { place: g.id, day: t(1) });
  await x.catat('lapor', [[a, '2', { aksi: 'jual' }]], { place: g.id, day: t(5) });
  await ditolak(x.repo.setor({ key: x.kunci(), place: g.id, day: t(3), lines: [{ item: a.id, text: '1' }] }), /melebihi yang sudah terjual pada 3|melebihi yang sudah terjual/);
});

test('stok besar tetap bisa diekspor lalu diimpor', async () => {
  const x = await siapkan();
  const a = await x.barang({ name: 'Pasir' });
  for (let i = 0; i < 3; i += 1) await x.catat('masuk', [[a, '9000000']]);
  const y = await siapkan();
  const r = rencanaImpor(csvStok(await x.s()), await y.s());
  assert.deepEqual(r.galat, []);
  await y.repo.impor(r, y.kunci());
  assert.equal([...(await y.s()).buku.saldo.values()][0], 27000000000);
});

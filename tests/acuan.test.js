// Contoh acuan dari brief, satu per satu.
import test from 'node:test';
import assert from 'node:assert/strict';
import { siapkan, ditolak, t } from './helpers.js';
import { campuran, tulisDasar } from '../js/angka.js';
import { saldoDi, diJalan, totalBarang, kartuTitipan } from '../js/buku.js';
import { uraiTempel } from '../js/tempel.js';
import { isiAngka } from '../js/angka.js';

test('semen: sak 40 kg, lalu isi sak diganti 50', async () => {
  const x = await siapkan();
  const semen = await x.barang({ name: 'Semen', units: [{ name: 'sak', size: '40' }] });
  await x.catat('masuk', [[semen, '10 sak']]);
  await x.catat('keluar', [[semen, '2 sak + 15 kg']]);
  assert.equal(await x.saldo(semen), 305000);
  assert.equal(campuran(semen, 305000), '7 sak 25 kg');
  assert.equal(tulisDasar(semen, 305000), '305 kg');
  const baru = await x.repo.simpanBarang({ ...semen, units: [{ name: 'sak', size: '50' }], min: '' });
  const s = await x.s();
  assert.equal(s.docs[0].lines[0].base, 400000);
  assert.deepEqual(s.docs[0].lines[0].parts, [['sak', 40000, 10000]]);
  assert.equal(campuran(baru, await x.saldo(semen)), '6 sak 5 kg');
  assert.equal(campuran(baru, 492000), '9 sak 42 kg');
  assert.equal(campuran(semen, 492000), '12 sak 12 kg');
});

test('kirim 30, diterima 28 kurang 2', async () => {
  const x = await siapkan();
  const g = await x.lokasi('Gudang');
  const k = await x.barang({ name: 'Cat', base: 'kaleng', whole: true });
  await x.catat('masuk', [[k, '100']], { place: g.id });
  const kirim = await x.catat('pindah', [[k, '30']], { place: g.id, to: 'toko', mode: 'kirim' });
  let s = await x.s();
  assert.deepEqual([saldoDi(s.buku, k.id, g.id), diJalan(s.buku, k.id), totalBarang(s.buku, k.id, s.places)], [70000, 30000, 100000]);
  await ditolak(x.repo.terima({ key: x.kunci(), ref: kirim.id, lines: [{ text: '31' }] }), /tidak bisa diterima lebih/);
  await ditolak(x.repo.terima({ key: x.kunci(), ref: kirim.id, lines: [{ text: '28' }] }), /alasannya/);
  await ditolak(x.repo.terima({ key: x.kunci(), ref: kirim.id, lines: [{ text: '' }] }), /isi jumlah/);
  await x.repo.terima({ key: x.kunci(), ref: kirim.id, lines: [{ text: '28', alasan: 'penyok' }] });
  s = await x.s();
  assert.deepEqual([saldoDi(s.buku, k.id, g.id), saldoDi(s.buku, k.id, 'toko'), diJalan(s.buku, k.id), s.buku.kurang.get(k.id), totalBarang(s.buku, k.id, s.places)], [70000, 28000, 0, 2000, 98000]);
  await ditolak(x.repo.terima({ key: x.kunci(), ref: kirim.id, lines: [{ text: '28', alasan: 'a' }] }), /sudah diterima/);
});

test('tanggal mundur: tidak boleh membuat minus di titik mana pun', async () => {
  const x = await siapkan();
  const a = await x.barang({ name: 'A', base: 'buah', whole: true });
  await x.catat('masuk', [[a, '10']], { day: t(1) });
  await x.catat('keluar', [[a, '8']], { day: t(5) });
  await ditolak(x.catat('keluar', [[a, '5']], { day: t(3) }), /Stok tidak cukup: A di Toko.*bisa keluar 2 buah, diminta 5 buah.*5 Mar 2026.*-3 buah/s);
  await x.catat('keluar', [[a, '2']], { day: t(3) });
  assert.equal(await x.saldo(a), 0);
  await ditolak(x.catat('keluar', [[a, '1']], { day: t(21) }), /Tanggal di depan/);
});

test('hitung fisik menutup tanggal sebelumnya', async () => {
  const x = await siapkan(undefined, t(1));
  const a = await x.barang({ name: 'A', base: 'buah', whole: true });
  await x.catat('masuk', [[a, '2']]);
  x.keHari(t(6));
  await x.repo.isiDraf('toko', a.id, '1');
  const d = (await x.s()).drafts.get('toko');
  const { doc } = await x.repo.simpanHitung('toko', { key: d.key, lihat: [{ item: a.id, base: 1000 }] });
  const s = await x.s();
  assert.equal(s.buku.riwayat.get(`${a.id}|toko`).at(-1).delta, -1000);
  assert.equal(await x.saldo(a), 1000);
  await ditolak(x.catat('masuk', [[a, '5']], { day: t(4) }), /sudah dihitung fisik tanggal 6 Mar 2026/);
  await ditolak(x.repo.batal(s.docs[0].id, 'salah'), /sudah dihitung fisik sesudahnya/);
  await x.repo.batal(doc.id, 'salah hitung');
  assert.equal(await x.saldo(a), 2000);
});

test('titip 50, terjual 30, kembali 5, rusak 2, setor 20', async () => {
  const x = await siapkan();
  const gerai = await x.lokasi('Gerai Bu Ani', 'titipan');
  const a = await x.barang({ name: 'Keripik', base: 'bungkus', whole: true });
  await x.catat('masuk', [[a, '60']]);
  await x.catat('pindah', [[a, '50']], { to: gerai.id, mode: 'langsung', due: t(21) });
  const lapor = await x.catat('lapor', [[a, '30', { aksi: 'jual' }], [a, '5', { aksi: 'kembali' }], [a, '2', { aksi: 'rusak' }]], { place: gerai.id, to: 'toko' });
  await x.repo.setor({ key: x.kunci(), place: gerai.id, lines: [{ item: a.id, text: '20' }] });
  let s = await x.s();
  let [c] = kartuTitipan(s.buku, s.places, t(20));
  assert.deepEqual([c.titip, c.jual, c.kembali, c.rusak, c.sisa, c.setor, c.belum], [50000, 30000, 5000, 2000, 13000, 20000, 10000]);
  assert.equal(c.titip, c.jual + c.kembali + c.rusak + c.sisa - c.selisih);
  assert.equal(c.telat.length, 0);
  assert.equal(kartuTitipan(s.buku, s.places, t(22))[0].telat.length, 1);
  await ditolak(x.repo.setor({ key: x.kunci(), place: gerai.id, lines: [{ item: a.id, text: '11' }] }), /belum disetor hanya 10 bungkus/);
  await ditolak(x.repo.batal(lapor.id, 'x'), /setoran .* melebihi/);
  assert.equal(await x.saldo(a), 15000);
});

test('30 paket berisi 2 barang; stok 29 ditolak seluruhnya', async () => {
  const x = await siapkan();
  const a = await x.barang({ name: 'Sirup', base: 'botol', whole: true });
  const b = await x.barang({ name: 'Kurma', base: 'kotak', whole: true });
  await x.catat('masuk', [[a, '40'], [b, '29']]);
  const paket = () => x.repo.catat({ key: x.kunci(), type: 'keluar', place: 'toko', paket: { n: 30, label: 'Lebaran', isi: [{ item: a.id, text: '1' }, { item: b.id, text: '1' }] } });
  await ditolak(paket(), /Kurma/);
  assert.equal(await x.saldo(a), 40000);
  await x.catat('masuk', [[b, '1']]);
  await paket();
  assert.deepEqual([await x.saldo(a), await x.saldo(b)], [10000, 0]);
});

test('paku 5 cm 2 dus', async () => {
  const x = await siapkan();
  const paku = await x.barang({ name: 'Paku 5 cm', units: [{ name: 'dus', size: '25' }] });
  const paku7 = await x.barang({ name: 'Paku 7 cm', units: [{ name: 'dus', size: '25' }] });
  const semen = await x.barang({ name: 'Semen', units: [{ name: 'sak', size: '40' }] });
  const items = [paku, paku7, semen];
  const [a] = uraiTempel('paku 5 cm 2 dus', items);
  assert.deepEqual([a.item, a.jumlah], [paku.id, '2 dus']);
  const [b] = uraiTempel('/minta semen 10 sak', items);
  assert.deepEqual([b.item, b.jumlah], [semen.id, '10 sak']);
  const [c] = uraiTempel('paku 5 cm', items);
  assert.deepEqual([c.item, c.jumlah], [paku.id, '']);
  const [d] = uraiTempel('paku 2 dus', items);
  assert.equal(d.item, '');
  assert.equal(d.jumlah, '2 dus');
  assert.deepEqual(d.calon.sort(), [paku.id, paku7.id].sort());
  const [e] = uraiTempel('paku 9 cm 2 dus', items);
  assert.deepEqual([e.item, e.calon, e.jumlah], ['', [], '2 dus']);
  const [f] = uraiTempel('- 10 sak semen', items);
  assert.deepEqual([f.item, f.jumlah], [semen.id, '10 sak']);
  const [g] = uraiTempel('1. paku 5 cm 2 dus', items);
  assert.equal(g.item, paku.id);
});

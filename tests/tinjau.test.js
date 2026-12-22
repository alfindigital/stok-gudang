// Temuan peninjau: K1, S1 sampai S5, dan yang ringan.
import test from 'node:test';
import assert from 'node:assert/strict';
import { siapkan, ditolak, t } from './helpers.js';
import { lokasiBawaan, lokasiKembali, masalahTanggal, tampilDiLokasi, ketikanBerlaku } from '../js/aturan.js';
import { isiUlang } from '../js/angka.js';
import { bacaCadangan } from '../js/skema.js';
import { rencanaImpor, MAKS_BERKAS_CSV } from '../js/impor.js';
import { csvStok, csvCatatan, kartuStok } from '../js/ekspor.js';
import { kartuTitipan, totalBarang } from '../js/buku.js';
import { perluCadangan } from '../js/repo.js';

const sah = (s) => [...s.places.values()];
const salin = (v) => JSON.parse(JSON.stringify(v));

// ---------- K1 ----------
test('K1: lokasi tidak terisi otomatis kalau pilihannya lebih dari satu, dan tidak pernah gerai', async () => {
  const x = await siapkan();
  assert.equal(lokasiBawaan(sah(await x.s())), 'toko');
  await x.lokasi('Apotek', 'titipan');
  assert.equal(lokasiBawaan(sah(await x.s())), '', 'ada dua pilihan');
  assert.equal(lokasiBawaan([{ id: 'g', type: 'titipan' }]), '');
  assert.equal(lokasiBawaan([{ id: 'w', type: 'gudang' }]), 'w');
});
test('K1: pengembalian dari gerai hanya ke toko atau gudang, dan wajib dipilih hanya kalau ada yang kembali', async () => {
  const x = await siapkan();
  const a = await x.lokasi('Apotek', 'titipan');
  const w = await x.lokasi('Warung', 'titipan');
  const s = await x.barang({ name: 'Semen' });
  await x.catat('masuk', [[s, '20']], { place: w.id });
  assert.deepEqual(lokasiKembali(sah(await x.s())).map((p) => p.id), ['toko']);
  await ditolak(x.catat('lapor', [[s, '8', { aksi: 'kembali' }]], { place: w.id, to: '' }), /pengembalian belum dipilih/i);
  await ditolak(x.catat('lapor', [[s, '8', { aksi: 'kembali' }]], { place: w.id, to: a.id }), /toko atau gudang/);
  await x.catat('lapor', [[s, '2', { aksi: 'jual' }]], { place: w.id, to: '' });
  assert.equal(await x.saldo(s, w), 18000);
});

// ---------- S1 ----------
test('S1: tanggal kosong atau tidak lengkap ditolak, tanggal kembali boleh kosong', () => {
  assert.match(masalahTanggal({ value: '', badInput: true }, true), /belum lengkap/);
  assert.match(masalahTanggal({ value: '', badInput: false }, true), /belum diisi/);
  assert.match(masalahTanggal({ value: '', badInput: true }, false), /belum lengkap/);
  assert.equal(masalahTanggal({ value: '', badInput: false }, false), '');
  assert.equal(masalahTanggal({ value: '2026-03-01', badInput: false }, true), '');
});
test('S1: repo menolak catatan tanpa tanggal, tidak mengisinya dengan hari ini', async () => {
  const x = await siapkan();
  const g = await x.lokasi('Gerai', 'titipan');
  const s = await x.barang({ name: 'Semen' });
  await x.catat('masuk', [[s, '9']]);
  const kirim = await x.catat('pindah', [[s, '2']], { to: g.id, mode: 'kirim' });
  for (const day of ['', undefined]) {
    await ditolak(x.repo.catat({ key: x.kunci(), type: 'masuk', place: 'toko', day, lines: [{ item: s.id, text: '1' }] }), /Tanggal belum diisi/);
    await ditolak(x.repo.terima({ key: x.kunci(), ref: kirim.id, day, lines: [{ text: '2' }] }), /Tanggal belum diisi/);
    await ditolak(x.repo.setor({ key: x.kunci(), place: g.id, day, lines: [{ item: s.id, text: '1' }] }), /Tanggal belum diisi/);
  }
});

// ---------- S2 ----------
async function kirimLaluHitung(jenis = 'gudang', hitungan = '30') {
  const x = await siapkan();
  const g = await x.lokasi('Tujuan', jenis);
  const s = await x.barang({ name: 'Semen' });
  await x.catat('masuk', [[s, '100']], { day: t(1) });
  const kirim = await x.catat('pindah', [[s, '30']], { to: g.id, mode: 'kirim', day: t(2) });
  const hitung = async (n) => {
    await x.repo.isiDraf(g.id, s.id, n);
    const d = (await x.s()).drafts.get(g.id);
    return (await x.repo.simpanHitung(g.id, { key: d.key, lihat: d.lines.map((l) => ({ item: l.item, base: l.base })) })).doc;
  };
  const h = hitungan === null ? null : await hitung(hitungan);
  const terima = (ikut, extra = {}, teks = '30', id = h?.id) => x.repo.terima({ key: x.kunci(), ref: kirim.id, day: t(20), lines: [{ text: teks, alasan: 'x', ikut, hitung: id }], ...extra });
  return { x, g, s, kirim, h, hitung, terima };
}
test('S2: sesudah tujuan dihitung, penerimaan wajib dijawab; repo menolak tanpa jawaban', async () => {
  const { terima, x, kirim } = await kirimLaluHitung();
  await ditolak(terima(undefined), /sudah ikut terhitung/);
  await ditolak(x.repo.terima({ key: x.kunci(), ref: kirim.id, day: t(20), lines: [{ text: '30' }] }), /sudah ikut terhitung/);
});
test('S2: jawaban Ya tidak menggandakan stok, di jalan habis, dan batal mengembalikan keadaan persis', async () => {
  const { x, g, s, h, terima } = await kirimLaluHitung();
  const awal = await x.s();
  const ringkas = (q) => JSON.stringify([[...q.buku.saldo], q.buku.jalan.map((j) => [j.item, j.base])]);
  const { doc } = await terima('ya', { day: t(3) }); // datang sebelum dihitung, tanggal mundur boleh
  assert.equal(await x.saldo(s, g), 30000);
  let q = await x.s();
  assert.equal(q.buku.jalan.length, 0);
  assert.equal(totalBarang(q.buku, s.id, q.places), 100000);
  assert.equal(doc.lines[0].hitung, h.id);
  assert.ok(kartuStok(q, s.id, g.id).some((r) => r.ket === `Sudah ikut hitung fisik #${h.no}` && r.keluar === 30000));
  assert.match(csvCatatan(q), /sudah ikut hitung fisik/);
  await ditolak(x.repo.batal(h.id, 'x'), new RegExp(`Batalkan dulu penerimaan #${doc.no}`));
  await x.repo.batal(doc.id, 'salah jawab');
  assert.equal(ringkas(await x.s()), ringkas(awal));
  await x.repo.batal(h.id, 'x');
});
test('S2: jawaban Belum menambah stok; hitung fisik baru di tab lain membatalkan jawaban lama', async () => {
  const a = await kirimLaluHitung();
  await ditolak(a.terima('belum', { day: t(3) }), /jawab Ya/);
  await a.terima('belum');
  assert.equal(await a.x.saldo(a.s, a.g), 60000);
  const b = await kirimLaluHitung('gudang', null);
  const h1 = await b.hitung('0');
  const h2 = await b.hitung('30'); // dibuat sesudah formulir dibuka
  await ditolak(b.terima('belum', {}, '30', h1.id), /sudah ikut terhitung/);
  await b.terima('ya', {}, '30', h2.id);
  assert.equal(await b.x.saldo(b.s, b.g), 30000);
});
test('S2: di gerai titipan persamaan titipan tetap berlaku, termasuk terima kurang', async () => {
  const { x, g, s, terima } = await kirimLaluHitung('titipan', '28');
  await terima('ya', {}, '28');
  assert.equal(await x.saldo(s, g), 28000);
  const c = kartuTitipan((await x.s()).buku, (await x.s()).places, t(28))[0];
  assert.equal(c.titip, c.jual + c.kembali + c.rusak + c.sisa - c.selisih);
  assert.deepEqual([c.titip, c.selisih, c.sisa], [28000, 0, 28000]);
  assert.equal((await x.s()).buku.kurang.get(s.id), 2000);
});
test('S2: cadangan membawa rujukannya, dan rujukan palsu ditolak', async () => {
  const { x, g, s, terima } = await kirimLaluHitung();
  await terima('ya');
  const file = salin(await x.repo.cadangan());
  const y = await siapkan();
  await y.repo.pulihkan(file);
  assert.equal(await y.saldo(s, g), 30000);
  file.data.docs.find((d) => d.type === 'terima').lines[0].hitung = 'tidakada';
  assert.match(bacaCadangan(file).problem, /hitung fisik/);
});

// ---------- S3 dan S4 ----------
test('S3, S4: isian ulang memakai satuan asli hanya kalau nama dan isinya masih sama', () => {
  const item = (name, size) => ({ base: 'kg', units: [{ name, size }] });
  const parts = [['sak', 40000, 5000]];
  assert.equal(isiUlang(item('sak', 40000), parts, 200000), '5 sak');
  assert.equal(isiUlang(item('sak', 50000), parts, 200000), '200 kg');
  assert.equal(isiUlang(item('zak', 40000), parts, 200000), '200 kg');
  assert.equal(isiUlang(item('sak', 25000), [['sak', 40000, 1000], ['kg', 1000, 3000]], 43000), '43 kg');
  assert.equal(isiUlang(item('sak', 40000), [], 0), '0 kg');
});

// ---------- S5 ----------
test('S5: ekspor stok di batas (3.000 barang x 20 lokasi) bisa diimpor lagi', { timeout: 120000 }, async () => {
  const places = new Map([['toko', { id: 'toko', name: 'Toko', type: 'toko', arch: false }]]);
  for (let i = 1; i < 20; i += 1) places.set(`g${i}`, { id: `g${i}`, name: `Gudang cabang ${i}`, type: 'gudang', arch: false });
  const items = new Map();
  const saldo = new Map();
  for (let i = 0; i < 3000; i += 1) {
    items.set(`i${i}`, { id: `i${i}`, code: `BRG${i}`, name: `Barang nomor ${i} ukuran panjang`, cat: 'Kategori', base: 'buah', whole: true, units: [{ name: 'dus', size: 24000 }], min: 1000, note: 'x'.repeat(60), arch: false });
    for (const p of places.keys()) saldo.set(`i${i}|${p}`, 5000);
  }
  let mulai = performance.now();
  const csv = csvStok({ items, places, buku: { saldo } });
  const y = await siapkan();
  const r = rencanaImpor(csv, await y.s());
  const urai = performance.now() - mulai;
  assert.equal(r.fatal, undefined);
  assert.ok(Buffer.byteLength(csv) <= MAKS_BERKAS_CSV, `berkas ${Buffer.byteLength(csv)}`);
  assert.equal(r.sah, 60000);
  assert.deepEqual(r.galat, []);
  mulai = performance.now();
  await y.repo.impor(r, y.kunci());
  const q = await y.s();
  console.log(`S5: ${(csv.length / 1048576).toFixed(1)} MB, pratinjau ${Math.round(urai)} ms, impor ${Math.round(performance.now() - mulai)} ms`);
  assert.equal(q.items.size, 3000);
  assert.equal(q.baris, 60000);
  assert.ok([...q.buku.saldo.values()].every((n) => n === 5000));
});

// ---------- ringan ----------
test('saring lokasi hanya menampilkan yang ada, yang kosong lewat pilihan atau pencarian', () => {
  assert.equal(tampilDiLokasi(0, { lokasi: 'semua', kosong: false, q: '' }), true);
  assert.equal(tampilDiLokasi(0, { lokasi: 'g', kosong: false, q: '' }), false);
  assert.equal(tampilDiLokasi(5, { lokasi: 'g', kosong: false, q: '' }), true);
  assert.equal(tampilDiLokasi(0, { lokasi: 'g', kosong: true, q: '' }), true);
  assert.equal(tampilDiLokasi(0, { lokasi: 'g', kosong: false, q: 'sem' }), true);
});
test('alasan selisih tidak hilang saat angka dikoreksi atau sempat salah ketik', async () => {
  const x = await siapkan();
  const s = await x.barang({ name: 'Semen' });
  await x.repo.isiDraf('toko', s.id, '3');
  await x.repo.alasanDraf('toko', s.id, 'tumpah');
  await assert.rejects(x.repo.isiDraf('toko', s.id, 'lima'));
  await x.repo.isiDraf('toko', s.id, '');
  assert.equal((await x.s()).drafts.get('toko').lines.length, 0);
  await x.repo.isiDraf('toko', s.id, '5');
  assert.equal((await x.s()).drafts.get('toko').lines[0].reason, 'tumpah');
});
test('pengingat cadangan muncul sesudah impor besar', async () => {
  const x = await siapkan();
  const s = await x.barang({ name: 'Semen' });
  await x.catat('masuk', [[s, '1']]);
  const file = await x.repo.cadangan();
  await x.repo.tandaiCadangan(file.data);
  const now = new Date(`${t(20)}T13:00:00`).getTime();
  assert.equal(perluCadangan(await x.s(), now), false);
  const csv = `kode,nama,satuan dasar,jumlah\n${Array.from({ length: 150 }, (_, i) => `Z${i},Barang ${i},buah,1`).join('\n')}`;
  await x.repo.impor(rencanaImpor(csv, await x.s()), x.kunci());
  assert.equal(perluCadangan(await x.s(), now), true);
});
test('kunci formulir sama dengan isi beda ditolak di semua jenis', async () => {
  const x = await siapkan();
  const g = await x.lokasi('Gudang');
  const s = await x.barang({ name: 'Semen' });
  await x.catat('masuk', [[s, '50']]);
  const minta = (text) => x.repo.minta({ key: 'm1', from: g.id, to: 'toko', lines: [{ item: s.id, text }] });
  await minta('5');
  await minta('5');
  await ditolak(minta('9'), /sudah tersimpan/);
  const setujui = (text) => x.repo.setujui('m1', { key: 's1', lines: [{ text }] });
  const { doc } = await setujui('5');
  assert.equal((await setujui('5')).sudah, true);
  await ditolak(setujui('4'), /sudah tersimpan/);
  const terima = (text) => x.repo.terima({ key: 'r1', ref: doc.id, lines: [{ text, alasan: 'x' }] });
  await terima('5');
  assert.equal((await terima('5')).sudah, true);
  await ditolak(terima('4'), /sudah tersimpan/);
  await x.repo.isiDraf('toko', s.id, '45');
  const d = (await x.s()).drafts.get('toko');
  const hitung = (base) => x.repo.simpanHitung('toko', { key: d.key, lihat: [{ item: s.id, base }] });
  await hitung(45000);
  assert.equal((await hitung(45000)).sudah, true);
  await ditolak(hitung(44000), /sudah tersimpan/);
});
test('ketikan hitung yang tersisa: kalah dari hitungan baru di tab lain, barang bergerak, atau draf yang sudah sama', () => {
  const x = (v, ...dari) => ({ v, mark: '1:0', dari });
  assert.equal(ketikanBerlaku(x('12', ''), '1:0', ''), '12');
  assert.equal(ketikanBerlaku(x('12', ''), '2:0', ''), null, 'barangnya bergerak');
  assert.equal(ketikanBerlaku(x('12 sa', ''), '1:0', '12'), null, 'tab lain sudah menghitung 12');
  assert.equal(ketikanBerlaku(x('15', '', '1'), '1:0', '1'), '15', 'draf 1 berasal dari ketikan yang sama');
  assert.equal(ketikanBerlaku(x('12 ', ''), '1:0', '12'), null, 'sudah masuk draf');
  assert.equal(ketikanBerlaku({ v: '12', mark: '1:0' }, '1:0'), null, 'simpanan bentuk lama');
  assert.equal(ketikanBerlaku(undefined, '1:0'), null);
});

// ---------- putaran 2 ----------
test('tanggal kembali ikut barang yang dikirim dulu lalu diterima, juga kalau sudah ikut hitung fisik', async () => {
  // [cara, sebelumnya di gerai, hitungan, tanggal terima, jawaban, terjual sesudahnya] -> sisa yang lewat tanggal
  for (const [mode, awal, hitungan, terima, ikut, jual, telat] of [
    ['langsung', 0, '', 0, '', 0, 30], ['kirim', 0, '', 4, '', 0, 30], ['kirim', 0, '30', 7, 'ya', 0, 30], ['kirim', 0, '30', 4, 'ya', 0, 30],
    ['kirim', 10, '40', 7, 'ya', 0, 30], ['kirim', 10, '35', 7, 'ya', 0, 30], ['kirim', 10, '35', 4, 'ya', 0, 30], ['kirim', 10, '5', 4, 'ya', 0, 5], ['kirim', 10, '5', 7, 'ya', 0, 5],
    ['kirim', 10, '40', 7, 'ya', 20, 20], ['kirim', 10, '10', 7, 'belum', 0, 30],
  ]) {
    const x = await siapkan();
    const g = await x.lokasi('Warung', 'titipan');
    const s = await x.barang({ name: 'Semen' });
    await x.catat('masuk', [[s, '100']], { day: t(1) });
    if (awal) await x.catat('pindah', [[s, String(awal)]], { to: g.id, mode: 'langsung', day: t(2) });
    const kirim = await x.catat('pindah', [[s, '30']], { to: g.id, mode, due: t(10), day: t(3) });
    let h = null;
    if (hitungan) {
      x.keHari(t(5));
      await x.repo.isiDraf(g.id, s.id, hitungan);
      h = (await x.repo.simpanHitung(g.id, { key: (await x.s()).drafts.get(g.id).key, lihat: [{ item: s.id, base: Number(hitungan) * 1000 }] })).doc;
      x.keHari(t(20));
    }
    if (terima) await x.repo.terima({ key: x.kunci(), ref: kirim.id, day: t(terima), lines: [{ text: '30', ikut, hitung: h?.id }] });
    if (jual) await x.catat('lapor', [[s, String(jual), { aksi: 'jual' }]], { place: g.id, day: t(8) });
    const b = await x.s();
    const [c] = kartuTitipan(b.buku, b.places, t(20));
    const ket = JSON.stringify([mode, awal, hitungan, terima, ikut, jual]);
    assert.equal(c.telat.reduce((a, l) => a + l.sisa, 0), telat * 1000, ket);
    assert.equal(c.due, t(10), ket);
    assert.ok(c.lot.reduce((a, l) => a + l.sisa, 0) <= c.sisa, ket);
    assert.equal(c.titip + c.selisih - c.jual - c.kembali - c.rusak, c.sisa, ket);
  }
});
test('kiriman yang datang 0 boleh diterima dengan tanggal sebelum hitung fisik', async () => {
  const x = await siapkan();
  const g = await x.lokasi('Gudang');
  const s = await x.barang({ name: 'Semen' });
  await x.catat('masuk', [[s, '50']], { day: t(1) });
  const kirim = await x.catat('pindah', [[s, '30']], { to: g.id, mode: 'kirim', day: t(3) });
  await x.repo.isiDraf(g.id, s.id, '0');
  const h = (await x.repo.simpanHitung(g.id, { key: (await x.s()).drafts.get(g.id).key, lihat: [{ item: s.id, base: 0 }] })).doc;
  await x.repo.terima({ key: x.kunci(), ref: kirim.id, day: t(4), lines: [{ text: '0', alasan: 'hilang', ikut: 'ya', hitung: h.id }] });
  assert.equal(await x.saldo(s, g), 0);
  const b = await x.s();
  assert.equal(b.buku.jalan.length, 0);
  assert.equal(b.buku.kurang.get(s.id), 30000);
});
test('alasan dari angka yang dihapus tidak menempel ke hitungan berikutnya', async () => {
  const x = await siapkan();
  const a = await x.barang({ name: 'Semen' });
  const b = await x.barang({ name: 'Pasir' });
  await x.catat('masuk', [[a, '10'], [b, '10']]);
  await x.repo.isiDraf('toko', a.id, '8');
  await x.repo.alasanDraf('toko', a.id, 'tumpah');
  await x.repo.isiDraf('toko', a.id, '');
  await x.repo.isiDraf('toko', b.id, '10');
  await x.repo.simpanHitung('toko', { key: (await x.s()).drafts.get('toko').key, lihat: [{ item: b.id, base: 10000 }] });
  assert.equal((await x.s()).drafts.get('toko'), undefined);
  await x.repo.isiDraf('toko', a.id, '7');
  assert.equal((await x.s()).drafts.get('toko').lines[0].reason, '');
});
test('CSV berbentuk aneh ditolak cepat dengan pesan, tidak membekukan halaman', async () => {
  const s = await (await siapkan()).s();
  const judul = 'nama,satuan dasar,jumlah\n';
  const kolom = (n) => 'nama,satuan dasar,' + Array.from({ length: n }, (_, i) => 'k' + i).join(',') + '\n';
  for (const [teks, pola] of [
    [kolom(3000) + 'a,kg\n'.repeat(60000), /lebih dari 100 kolom/],
    [kolom(80000) + 'x,kg\n', /lebih dari 100 kolom/],
    [judul + '"' + 'x'.repeat(20 * 1048576) + '",kg,1\n', /baris 2 sepertinya tidak ditutup/],
    [judul + 'x'.repeat(20 * 1048576) + ',kg,1\n', /baris 2 terlalu panjang/],
    ['x'.repeat(20 * 1048576), /baris 1 terlalu panjang/],
    [judul + 'a,kg,1\n'.repeat(400000), /Terlalu banyak baris/],
  ]) {
    const mulai = performance.now();
    assert.match(rencanaImpor(teks, s).fatal, pola);
    assert.ok(performance.now() - mulai < 3000, `${pola} ${performance.now() - mulai}`);
  }
  // kolom kosong tambahan dari spreadsheet tetap boleh
  assert.equal(rencanaImpor('nama,satuan dasar,jumlah' + ','.repeat(60) + '\nPasir,kg,5' + ','.repeat(60) + '\n', s).sah, 1);
});

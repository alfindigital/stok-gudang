// Di batas: 3.000 barang, 20 lokasi, 60.000 baris catatan. Tetap harus lancar.
import test from 'node:test';
import assert from 'node:assert/strict';
import { siapkan, t, ditolak } from './helpers.js';
import { bacaCadangan, BATAS } from '../js/skema.js';
import { totalBarang, daftarBelanja } from '../js/buku.js';
import { csvStok } from '../js/ekspor.js';

test('lancar di batas, dan baris ke-60.001 ditolak', { timeout: 120000 }, async () => {
  const x = await siapkan();
  const d = x.db.data;
  for (let i = 1; i < BATAS.lokasi; i += 1) d.get('places').set(`p${i}`, { id: `p${i}`, name: `L${i}`, type: i < 6 ? 'titipan' : 'gudang', arch: false });
  for (let i = 0; i < BATAS.barang; i += 1) d.get('items').set(`b${i}`, { id: `b${i}`, code: `K${i}`, name: `Barang ${i}`, cat: '', base: 'kg', whole: false, units: [{ name: 'sak', size: 40000 }], min: 5000, note: '', arch: false });
  const perDoc = 10;
  for (let n = 1; n <= 5999; n += 1) {
    const lines = Array.from({ length: perDoc }, (_, i) => ({ item: `b${(n * perDoc + i) % BATAS.barang}`, parts: [['kg', 1000, 2000]], base: 2000, ket: '', aksi: '', kurang: 0, alasan: '' }));
    d.get('docs').set(`d${n}`, { id: `d${n}`, no: n, type: 'masuk', day: t(1 + (n % 19)), at: 1, note: '', place: n % 20 ? `p${n % 20}` : 'toko', to: '', mode: '', due: '', ref: '', lines, paket: null, void: null });
  }
  d.get('kv').set('rev', { k: 'rev', v: 5 });
  const ukur = async (nama, fn, maks) => {
    const a = performance.now();
    const out = await fn();
    const ms = performance.now() - a;
    console.log(`${nama}: ${Math.round(ms)} ms`);
    assert.ok(ms < maks, `${nama} ${ms} ms`);
    return out;
  };
  const s = await ukur('muat', () => x.s(), 4000);
  await ukur('hitung layar stok', async () => { for (const i of s.items.keys()) totalBarang(s.buku, i, s.places); daftarBelanja([...s.items.values()], s.places, s.buku); }, 1500);
  const isi = [{ item: 'b1', text: '1' }];
  await ukur('simpan satu catatan', () => x.repo.catat({ key: 'baru1', type: 'masuk', place: 'toko', lines: isi }), 4000);
  await ukur('batal satu catatan', () => x.repo.batal('baru1', 'uji'), 6000);
  await ukur('ekspor stok', async () => csvStok(await x.s()), 4000);
  const file = await ukur('cadangan', async () => JSON.stringify(await x.repo.cadangan()), 4000);
  console.log(`ukuran cadangan: ${(file.length / 1e6).toFixed(1)} MB`);
  await ukur('periksa cadangan', async () => assert.equal(bacaCadangan(JSON.parse(file)).problem, ''), 8000);
  // sisa 0 baris sesudah 9 baris terakhir
  await x.repo.catat({ key: 'penuh', type: 'masuk', place: 'toko', lines: Array.from({ length: BATAS.baris - (await x.s()).baris }, () => isi[0]) });
  await ditolak(x.repo.catat({ key: 'lewat', type: 'masuk', place: 'toko', lines: isi }), /batas 60\.000 baris/);
  await ditolak(x.repo.simpanBarang({ name: 'lagi', base: 'kg' }), /Batas 3\.000 barang/);
});

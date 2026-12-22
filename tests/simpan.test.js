// Cadangan, data rusak, gagal simpan, ketukan dobel, dan dua tab.
import test from 'node:test';
import assert from 'node:assert/strict';
import { siapkan, ditolak, t } from './helpers.js';
import { bacaCadangan } from '../js/skema.js';
import { pasang } from '../js/buku.js';

async function isi() {
  const x = await siapkan();
  const g = await x.lokasi('Gudang');
  const gerai = await x.lokasi('Gerai', 'titipan');
  const a = await x.barang({ name: 'A', units: [{ name: 'sak', size: '40' }] });
  const b = await x.barang({ name: 'B' });
  await x.catat('masuk', [[a, '10 sak'], [b, '7']], { place: g.id, day: t(1) });
  const kirim = await x.catat('pindah', [[a, '3 sak']], { place: g.id, to: 'toko', mode: 'kirim', day: t(2) });
  await x.repo.terima({ key: x.kunci(), ref: kirim.id, lines: [{ text: '2 sak', alasan: 'sobek' }] });
  await x.catat('pindah', [[a, '1 sak']], { to: gerai.id, mode: 'langsung' });
  await x.catat('lapor', [[a, '10 kg', { aksi: 'jual' }]], { place: gerai.id });
  await x.repo.setor({ key: x.kunci(), place: gerai.id, lines: [{ item: a.id, text: '4' }] });
  await x.repo.minta({ key: x.kunci(), from: 'toko', to: g.id, lines: [{ item: b.id, text: '1' }] });
  await x.repo.isiDraf(g.id, b.id, '6');
  const salah = await x.catat('keluar', [[a, '1']]);
  await x.repo.batal(salah.id, 'salah');
  return { x, g, gerai, a, b };
}
const keadaan = async (x) => {
  const s = await x.s();
  return JSON.stringify([[...s.places.values()], [...s.items.values()], s.docs, s.requests, [...s.drafts.values()], [...s.buku.saldo].sort()]);
};

test('cadangan lalu pulihkan persis sama', async () => {
  const { x } = await isi();
  const file = JSON.parse(JSON.stringify(await x.repo.cadangan()));
  assert.equal(file.rusak, undefined);
  const y = await siapkan();
  await y.barang({ name: 'lama' });
  await y.repo.pulihkan(file);
  assert.equal(await keadaan(y), await keadaan(x));
});

test('cadangan ditolak kalau diutak-atik', async () => {
  const { x } = await isi();
  const file = JSON.parse(JSON.stringify(await x.repo.cadangan()));
  const ubah = (fn, pola) => { const f = structuredClone(file); fn(f); assert.match(bacaCadangan(f).problem, pola); };
  assert.equal(bacaCadangan(file).problem, '');
  for (const f of [null, [], 'x', {}, { app: 'lain' }]) assert.match(bacaCadangan(f).problem, /bukan berkas/);
  ubah((f) => { f.v = 2; }, /Versi/);
  ubah((f) => { delete f.data.docs; }, /tidak ada/);
  ubah((f) => { f.data.docs[0].lines[0].base += 1; }, /rusak/);
  ubah((f) => { f.data.docs[0].day = '2026-02-30'; }, /rusak/);
  ubah((f) => { f.data.items[0].units[0].size = -1; }, /rusak/);
  ubah((f) => { f.data.docs.push(f.data.docs[0]); }, /kembar/);
  ubah((f) => { f.data.items[1].code = f.data.items[0].code.toLowerCase(); }, /kode barang kembar/);
  ubah((f) => { f.data.items.pop(); }, /menunjuk/);
  ubah((f) => { f.data.docs = f.data.docs.filter((d) => d.type !== 'masuk'); }, /minus/);
  ubah((f) => { const d = f.data.docs.find((q) => q.type === 'terima'); f.data.docs.push({ ...d, id: 'dobel', no: 999 }); }, /dua kali/);
  ubah((f) => { f.data.docs.find((q) => q.type === 'terima').lines[0].kurang = 0; }, /tidak cocok/);
  ubah((f) => { f.data.places = []; }, /lokasi|menunjuk/);
});

test('satu catatan rusak: dipisah, disebut, ditandai, dan cadangannya tetap pulih', async () => {
  const { x, a, g } = await isi();
  const docs = x.db.data.get('docs');
  const masuk = [...docs.values()].find((d) => d.type === 'masuk');
  docs.set(masuk.id, { ...masuk, day: 'rusak' });
  x.db.data.get('kv').set('rev', { k: 'rev', v: 9999 });
  let s = await x.s();
  assert.equal(s.rusak.length, 1);
  assert.ok(s.curiga.has(pasang(a.id, g.id)));
  assert.ok(s.buku.saldo.get(pasang(a.id, g.id)) < 0);
  // saldo minus karena rusak tidak menghalangi barang masuk
  await x.catat('masuk', [[a, '1']], { place: g.id });
  const file = JSON.parse(JSON.stringify(await x.repo.cadangan()));
  assert.equal(file.rusak.length, 1);
  const y = await siapkan();
  await y.repo.pulihkan(file);
  s = await y.s();
  assert.equal(s.rusak.length, 0);
  assert.equal(s.kv.hilang, 1);
  assert.ok(s.curiga.has(pasang(a.id, g.id)));
  // cadangan dari hasil pulihan juga pulih lagi
  const z = await siapkan();
  await z.repo.pulihkan(JSON.parse(JSON.stringify(await y.repo.cadangan())));
  assert.ok((await z.s()).curiga.has(pasang(a.id, g.id)));
  // hitung fisik menghapus tanda
  await y.repo.isiDraf(g.id, a.id, '100');
  const d = (await y.s()).drafts.get(g.id);
  await y.repo.simpanHitung(g.id, { key: d.key, lihat: [{ item: a.id, base: 100000 }] });
  assert.ok(!(await y.s()).curiga.has(pasang(a.id, g.id)));
});

test('rusak barang, lokasi, atau kiriman: yang bergantung ikut dipisah dan tetap bisa dipulihkan', async () => {
  for (const store of ['items', 'places', 'docs', 'requests', 'drafts']) {
    const { x } = await isi();
    for (const id of [...x.db.data.get(store).keys()]) {
      const asli = x.db.data.get(store).get(id);
      x.db.data.get(store).set(id, { ...asli, lines: 'x', name: 7 });
      x.db.data.get('kv').set('rev', { k: 'rev', v: Math.floor(Math.random() * 1e9) });
      const file = JSON.parse(JSON.stringify(await x.repo.cadangan()));
      const hasil = bacaCadangan(file);
      if (file.data.places.length) assert.equal(hasil.problem, '', `${store} ${id}`);
      x.db.data.get(store).set(id, asli);
    }
  }
});

test('gagal di tengah tidak meninggalkan data campuran', async () => {
  const { x, a, g } = await isi();
  const file = JSON.parse(JSON.stringify(await x.repo.cadangan()));
  const aksi = [
    () => x.catat('masuk', [[a, '1']]),
    () => x.repo.pulihkan(file),
    () => x.repo.hapusSemua(),
    () => x.repo.minta({ key: x.kunci(), from: 'toko', to: g.id, lines: [{ item: a.id, text: '1' }] }),
    () => x.repo.impor({ items: [{ code: 'Z', name: 'Z', cat: '', base: 'kg', whole: false, units: [], min: 0, note: '', stok: [{ lokasi: 'Baru', base: 1000 }] }], places: [{ name: 'Baru', type: 'toko' }] }, x.kunci()),
  ];
  for (const fn of aksi) {
    for (const n of [1, 2, 3, 5]) {
      const sebelum = x.db.snapshot();
      x.db.arm(n);
      let gagal = false;
      try { await fn(); } catch { gagal = true; }
      x.db.failAt = 0;
      if (gagal) assert.equal(x.db.snapshot(), sebelum, `gagal pada tulisan ke-${n}`);
    }
    const sebelum = x.db.snapshot();
    x.db.failCommit = true;
    await assert.rejects(fn());
    x.db.failCommit = false;
    assert.equal(x.db.snapshot(), sebelum);
  }
});

test('ketukan dobel: satu catatan', async () => {
  const x = await siapkan();
  const a = await x.barang({ name: 'A' });
  await x.catat('masuk', [[a, '5']]);
  const f = { key: 'sama', type: 'keluar', place: 'toko', lines: [{ item: a.id, text: '5' }] };
  const [p, q] = await Promise.all([x.repo.catat(f), x.repo.catat(f)]);
  assert.deepEqual([p.sudah, q.sudah, p.doc.id === q.doc.id], [false, true, true]);
  assert.equal(await x.saldo(a), 0);
  await ditolak(x.repo.catat({ ...f, lines: [{ item: a.id, text: '1' }] }), /sudah tersimpan sebagai catatan/);
});

test('dua tab tidak bisa membuat stok minus', async () => {
  const x = await siapkan();
  const a = await x.barang({ name: 'A' });
  await x.catat('masuk', [[a, '10']]);
  const y = await siapkan(x.db);
  await x.s(); await y.s(); // dua tab sudah memuat saldo 10
  const hasil = await Promise.allSettled([x, y].map((tab) => tab.repo.catat({ key: tab.kunci(), type: 'keluar', place: 'toko', lines: [{ item: a.id, text: '7' }] })));
  assert.deepEqual(hasil.map((h) => h.status).sort(), ['fulfilled', 'rejected']);
  assert.equal(await x.saldo(a), 3000);
  assert.equal(await y.saldo(a), 3000);
  // setelah pulihkan di satu tab, tab lain tidak memakai simpanan lama
  const file = JSON.parse(JSON.stringify(await x.repo.cadangan()));
  await x.catat('masuk', [[a, '1']]);
  await y.saldo(a);
  await x.repo.pulihkan(file);
  assert.equal(await y.saldo(a), 3000);
  await x.repo.hapusSemua();
  assert.equal((await y.s()).items.size, 0);
});

test('draf hitung yang sudah disimpan tab lain tidak disimpan dua kali', async () => {
  const x = await siapkan();
  const a = await x.barang({ name: 'A' });
  await x.repo.isiDraf('toko', a.id, '3');
  const y = await siapkan(x.db);
  const key = (await y.s()).drafts.get('toko').key;
  const kirim = (tab) => tab.repo.simpanHitung('toko', { key, lihat: [{ item: a.id, base: 3000 }] });
  const [p, q] = await Promise.all([kirim(x), kirim(y)]);
  assert.equal(p.sudah !== q.sudah, true);
  assert.equal((await x.s()).docs.length, 1);
});

test('satu-satunya lokasi rusak: cadangan sendiri tetap bisa dipulihkan', async () => {
  const x = await siapkan();
  const a = await x.barang({ name: 'A' });
  await x.catat('masuk', [[a, '1']]);
  x.db.data.get('places').set('toko', { id: 'toko' });
  x.db.data.get('kv').set('rev', { k: 'rev', v: 77 });
  const file = JSON.parse(JSON.stringify(await x.repo.cadangan()));
  const y = await siapkan();
  await y.repo.pulihkan(file);
  const s = await y.s();
  assert.deepEqual([s.places.size, s.items.size, s.kv.hilang > 0], [1, 1, true]);
});

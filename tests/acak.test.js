// Operasi acak, lalu diperiksa pemeriksa lugu yang memutar ulang data mentah dari nol, tanpa js/buku.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { siapkan, t } from './helpers.js';
import { rencanaImpor } from '../js/impor.js';
import { csvStok } from '../js/ekspor.js';
import { kartuTitipan, totalBarang } from '../js/buku.js';

const acak = (seed) => () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };

function lugu(db) {
  const places = new Map(db.data.get('places'));
  const docs = [...db.data.get('docs').values()].filter((d) => !d.void).sort((a, b) => a.day.localeCompare(b.day) || a.no - b.no);
  const saldo = {}, jual = {}, setor = {}, titip = {}, kembali = {}, rusak = {}, selisih = {}, jalan = {}, kurang = {};
  const tambah = (o, k, n) => { o[k] = (o[k] || 0) + n; };
  const gerai = (p) => places.get(p).type === 'titipan';
  const ubah = (k, n) => { tambah(saldo, k, n); assert.ok(saldo[k] >= 0, `minus ${k} = ${saldo[k]}`); };
  const hitungSesudah = {};
  for (const d of docs) {
    for (const l of d.lines) {
      const k = `${l.item}|${d.place}`, ke = `${l.item}|${d.to}`;
      if (d.type === 'awal' || d.type === 'masuk') { ubah(k, l.base); if (gerai(d.place)) tambah(titip, k, l.base); }
      if (d.type === 'keluar') { ubah(k, -l.base); if (gerai(d.place)) tambah(jual, k, l.base); }
      if (d.type === 'rusak') { ubah(k, -l.base); if (gerai(d.place)) tambah(rusak, k, l.base); }
      if (d.type === 'pindah') {
        ubah(k, -l.base); if (gerai(d.place)) tambah(kembali, k, l.base);
        if (d.mode === 'langsung') { ubah(ke, l.base); if (gerai(d.to)) tambah(titip, ke, l.base); }
        else tambah(jalan, l.item, l.base);
      }
      if (d.type === 'terima') {
        ubah(k, l.base); if (gerai(d.place)) tambah(titip, k, l.base); tambah(jalan, l.item, -(l.base + l.kurang)); tambah(kurang, l.item, l.kurang);
        // sudah ikut hitung fisik: dikurangi lagi sebagai selisih
        if (l.hitung) { ubah(k, -l.base); if (gerai(d.place)) tambah(selisih, k, -l.base); }
      }
      if (d.type === 'lapor') {
        ubah(k, -l.base);
        tambah({ jual, kembali, rusak }[l.aksi], k, l.base);
        if (l.aksi === 'kembali') { ubah(ke, l.base); if (gerai(d.to)) tambah(titip, ke, l.base); }
      }
      if (d.type === 'hitung') { const beda = l.base - (saldo[k] || 0); if (gerai(d.place)) tambah(selisih, k, beda); ubah(k, beda); hitungSesudah[k] = d; }
      if (d.type === 'setor') tambah(setor, k, l.base);
      for (const g of [k]) assert.ok((setor[g] || 0) <= (jual[g] || 0), `setoran melebihi di ${g}`);
    }
  }
  // tidak ada catatan bertanggal sebelum hitung fisik yang dimasukkan sesudah hitungan itu
  const semua = [...db.data.get('docs').values()].filter((d) => !d.void);
  for (const h of semua.filter((d) => d.type === 'hitung')) {
    for (const d of semua.filter((q) => q.no > h.no && q.day < h.day && q.type !== 'setor')) {
      const tempatnya = [d.place, ...(d.type === 'lapor' || d.mode === 'langsung' ? [d.to] : [])];
      assert.ok(!(tempatnya.includes(h.place) && d.lines.some((l) => !l.hitung && h.lines.some((m) => m.item === l.item) && (d.place === h.place || d.type !== 'lapor' || l.aksi === 'kembali'))), `#${d.no} mendahului hitung #${h.no}`);
    }
  }
  return { saldo, jual, setor, titip, kembali, rusak, selisih, jalan, kurang };
}

async function cocokkan(x) {
  const n = lugu(x.db);
  const s = await x.s();
  const semua = new Set([...Object.keys(n.saldo), ...s.buku.saldo.keys()]);
  for (const k of semua) assert.equal(s.buku.saldo.get(k) || 0, n.saldo[k] || 0, `saldo ${k}`);
  for (const item of s.items.keys()) {
    const lok = [...s.places.keys()].reduce((a, p) => a + (n.saldo[`${item}|${p}`] || 0), 0);
    assert.equal(totalBarang(s.buku, item, s.places), lok + (n.jalan[item] || 0), 'total = lokasi + di jalan');
    assert.equal(s.buku.kurang.get(item) || 0, n.kurang[item] || 0);
  }
  for (const c of kartuTitipan(s.buku, s.places, t(28))) {
    const k = `${c.item}|${c.place}`;
    assert.deepEqual([c.titip, c.jual, c.kembali, c.rusak, c.selisih, c.setor], [n.titip, n.jual, n.kembali, n.rusak, n.selisih, n.setor].map((o) => o[k] || 0), k);
    assert.equal(c.titip, c.jual + c.kembali + c.rusak + c.sisa - c.selisih, 'persamaan titipan');
    assert.ok(c.belum >= 0);
  }
}

test('operasi acak dicocokkan dengan pemeriksa lugu', { timeout: 120000 }, async () => {
  const jumlah = {};
  for (let seed = 1; seed <= 14; seed += 1) {
    const r = acak(seed * 7919);
    const pilih = (a) => a[Math.floor(r() * a.length)];
    const x = await siapkan(undefined, t(10));
    const g = await x.lokasi('Gudang');
    const gr = await x.lokasi('Gerai', 'titipan');
    const gr2 = await x.lokasi('Gerai 2', 'titipan');
    const tempat = ['toko', g.id, gr.id, gr2.id];
    const items = [await x.barang({ name: 'A', units: [{ name: 'sak', size: '4' }] }), await x.barang({ name: 'B', base: 'buah', whole: true })];
    let hari = 10;
    for (let langkah = 0; langkah < 160; langkah += 1) {
      if (r() < 0.06 && hari < 27) { hari += 1; x.keHari(t(hari)); }
      const day = r() < 0.7 ? t(hari) : t(1 + Math.floor(r() * hari));
      const lines = () => [...new Set([pilih(items), pilih(items)])].map((i) => ({ item: i.id, text: String(1 + Math.floor(r() * 6)) }));
      const s = await x.s();
      const op = pilih(['masuk', 'masuk', 'awal', 'keluar', 'keluar', 'rusak', 'pindah', 'pindah', 'pindah', 'terima', 'terima', 'hitungTujuan', 'batalTerima', 'lapor', 'lapor', 'setor', 'setor', 'hitung', 'batal', 'batal', 'minta', 'setujui']);
      const sebelum = x.db.snapshot();
      try {
        if (['masuk', 'awal', 'keluar', 'rusak'].includes(op)) await x.repo.catat({ key: x.kunci(), type: op, place: pilih(tempat), day, lines: lines() });
        else if (op === 'pindah') await x.repo.catat({ key: x.kunci(), type: op, place: pilih(tempat), to: pilih(tempat), mode: pilih(['langsung', 'kirim']), day, lines: lines() });
        else if (op === 'terima') {
          const k = pilih(s.buku.jalan).doc;
          const day2 = r() < 0.5 ? t(hari) : day;
          const isi = k.lines.map((l) => { const n = Math.floor(r() * (l.base / 1000 + 1)); return { text: String(r() < 0.6 ? l.base / 1000 : n), alasan: 'x' }; });
          // hitungan yang wajib ditanyakan, dicari dari data mentah
          const hitungan = k.lines.map((l) => [...x.db.data.get('docs').values()].filter((q) => q.type === 'hitung' && !q.void && q.place === k.to && q.day >= k.day && q.lines.some((m) => m.item === l.item))
            .sort((p, q) => p.day.localeCompare(q.day) || p.no - q.no).at(-1));
          if (hitungan.some(Boolean)) {
            const snap = x.db.snapshot();
            await assert.rejects(x.repo.terima({ key: x.kunci(), ref: k.id, day: day2, lines: isi }), /./);
            assert.equal(x.db.snapshot(), snap, 'tanpa jawaban tidak boleh masuk');
          }
          isi.forEach((q, i) => { if (hitungan[i]) Object.assign(q, { hitung: hitungan[i].id, ikut: pilih(['ya', 'belum']) }); });
          await x.repo.terima({ key: x.kunci(), ref: k.id, day: day2, lines: isi });
          for (const [i, q] of isi.entries()) if (hitungan[i]) jumlah[`terima-${q.ikut}`] = (jumlah[`terima-${q.ikut}`] || 0) + 1;
        } else if (op === 'hitungTujuan') {
          const k = pilih(s.buku.jalan).doc;
          for (const l of k.lines) await x.repo.isiDraf(k.to, l.item, String(Math.floor(r() * 12)));
          const d = (await x.s()).drafts.get(k.to);
          await x.repo.simpanHitung(k.to, { key: d.key, lihat: d.lines.map((l) => ({ item: l.item, base: l.base })) });
        } else if (op === 'batalTerima') {
          const d = pilih(s.docs.filter((q) => !q.void && q.type === 'terima'));
          const dulu = d.lines.some((l) => l.hitung);
          await x.repo.batal(d.id, 'acak');
          const sesudah = await x.s();
          assert.ok(sesudah.buku.jalan.some((j) => j.doc.id === d.ref), 'batal penerimaan mengembalikan ke di jalan');
          if (dulu) jumlah.batalTerimaYa = (jumlah.batalTerimaYa || 0) + 1;
        } else if (op === 'lapor') await x.repo.catat({ key: x.kunci(), type: op, place: pilih([gr.id, gr2.id]), to: pilih(tempat), day, lines: lines().map((l) => ({ ...l, aksi: pilih(['jual', 'jual', 'kembali', 'rusak']) })) });
        else if (op === 'setor') await x.repo.setor({ key: x.kunci(), place: pilih([gr.id, gr2.id]), day, lines: lines() });
        else if (op === 'hitung') {
          const p = pilih(tempat);
          for (const l of lines()) await x.repo.isiDraf(p, l.item, String(Math.floor(r() * 12)));
          const d = (await x.s()).drafts.get(p);
          await x.repo.simpanHitung(p, { key: d.key, lihat: d.lines.map((l) => ({ item: l.item, base: l.base })) });
        } else if (op === 'batal') {
          const d = pilih(s.docs.filter((q) => !q.void));
          const sebelumBatal = JSON.stringify([...s.buku.saldo].filter((q) => q[1]).sort());
          await x.repo.batal(d.id, 'acak');
          jumlah.batal = (jumlah.batal || 0) + 1;
          // batal lalu catat ulang isi yang sama: saldo kembali persis
          if (['masuk', 'keluar', 'rusak'].includes(d.type) && !d.paket) {
            await x.repo.catat({ key: x.kunci(), type: d.type, place: d.place, day: d.day, lines: d.lines.map((l) => ({ item: l.item, text: String(l.base / 1000) })) })
              .then(async () => assert.equal(JSON.stringify([...(await x.s()).buku.saldo].filter((q) => q[1]).sort()), sebelumBatal, 'saldo kembali persis'), () => {});
          }
        } else if (op === 'minta') await x.repo.minta({ key: x.kunci(), from: pilih(tempat), to: pilih(tempat), lines: lines() });
        else {
          const q = pilih(s.requests);
          await x.repo.setujui(q.id, { key: x.kunci(), lines: q.lines.map((l) => ({ text: String(l.base / 1000) })) });
        }
        jumlah[op] = (jumlah[op] || 0) + 1;
      } catch (err) {
        if (err.constructor.name !== 'Ditolak' && !(err instanceof TypeError && /undefined/.test(err.message))) throw err;
        if (!['hitung', 'batal'].includes(op)) assert.equal(x.db.snapshot(), sebelum, `${op} ditolak tapi data berubah: ${err.message}`);
      }
      if (langkah % 8 === 7) await cocokkan(x);
    }
    await cocokkan(x);
    // ekspor lalu impor ke aplikasi kosong
    const s = await x.s();
    const y = await siapkan(undefined, t(28));
    const rencana = rencanaImpor(csvStok(s), await y.s());
    assert.deepEqual(rencana.galat, []);
    await y.repo.impor(rencana, y.kunci());
    const s2 = await y.s();
    const ringkas = (q) => [...q.buku.saldo].filter((z) => z[1]).map(([k, n]) => { const [i, p] = k.split('|'); return `${q.items.get(i).name}|${q.places.get(p).name}=${n}`; }).sort();
    assert.deepEqual(ringkas(s2), ringkas(s));
    // cadangan lalu pulihkan
    await y.repo.pulihkan(JSON.parse(JSON.stringify(await x.repo.cadangan())));
    assert.deepEqual(ringkas(await y.s()), ringkas(s));
  }
  console.log('operasi yang berhasil:', JSON.stringify(jumlah));
  for (const n of ['terima-ya', 'terima-belum', 'batalTerimaYa', 'hitungTujuan']) assert.ok(jumlah[n] > 5, `skenario ${n} kurang teruji: ${jumlah[n]}`);
});

// Semua operasi. Tiap perubahan satu transaksi basis data, dan saldo diperiksa di dalam transaksi itu,
// jadi dua tab tidak bisa membuat stok minus. Catatan tidak pernah dihapus, hanya ditandai batal.
import { tolak, bacaJumlah, hitungBasis, kunci, campuran, lengkap, MAKS_BASIS } from './angka.js';
import { susunBarang } from './barang.js';
import { hariDari, hariSah, tulisHari } from './tanggal.js';
import { rapikan } from './teks.js';
import { putar, pasang, urut, sentuhan, gerak, minusBaru, kunciDoc, tersedia, saldoDi, diJalan } from './buku.js';
import { lokasiKembali, hitungUntukKiriman, pasanganBerubah } from './aturan.js';
import { STORES, KV, BATAS, APP, VERSI_CADANGAN, TIPE_LOKASI, sah, bacaCadangan, lepaskanYatim, tandaDari, pasanganCuriga } from './skema.js';

export function idBaru() {
  const b = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}
export const barisDari = (docs) => docs.reduce((a, d) => a + d.lines.length, 0);
// Tanda gerak: berubah kalau ada catatan baru atau pembatalan untuk barang + lokasi itu.
function petaGerak(docs) {
  const m = new Map();
  for (const d of docs) {
    for (const k of sentuhan(d)) {
      const x = m.get(k) || m.set(k, [0, 0]).get(k);
      x[0] += 1;
      if (d.void) x[1] += 1;
    }
  }
  return m;
}
export const tandaGerak = (s, item, place) => (s.gerakan.get(pasang(item, place)) || [0, 0]).join(':');
// Baris draf basi: barangnya bergerak sesudah dihitung, atau isi satuannya berubah.
export function barisBasi(s, place, line) {
  if (tandaGerak(s, line.item, place) !== line.mark) return true;
  const item = s.items.get(line.item);
  try { return bacaJumlah(item, line.text, { nolBoleh: true }).base !== line.base; } catch { return true; }
}
export function statusMinta(r, s) {
  if (r.status === 'ditolak') return 'ditolak';
  const kirim = r.ship && s.docs.find((d) => d.id === r.ship);
  if (!kirim || kirim.void) return 'diminta';
  return s.buku.diterima.has(kirim.id) ? 'diterima' : 'disetujui';
}

export function createRepo({ db, now = Date.now, newId = idBaru, onChange = () => {} }) {
  let cache = null;

  async function muat(t) {
    const rev = (await t.get('kv', 'rev'))?.v || 0;
    if (cache && cache.rev === rev) return cache;
    const data = {};
    const rusak = [];
    for (const store of STORES) {
      data[store] = [];
      for (const row of await t.all(store)) {
        const ok = sah(store, row);
        if (ok) data[store].push(ok); else rusak.push({ store, row });
      }
    }
    rusak.push(...lepaskanYatim(data));
    const kv = {};
    for (const [k, check] of Object.entries(KV)) {
      const row = await t.get('kv', k);
      if (row === undefined) continue;
      try { kv[k] = check(row.v); } catch { rusak.push({ store: 'kv', row }); }
    }
    cache = susun(rev, data, kv, rusak);
    return cache;
  }

  function susun(rev, data, kv, rusak) {
    const urutNama = (a, b) => a.name.localeCompare(b.name, 'id');
    const places = new Map(data.places.sort(urutNama).map((p) => [p.id, p]));
    const items = new Map(data.items.sort(urutNama).map((i) => [i.id, i]));
    const docs = data.docs.sort(urut);
    const counter = Math.max(kv.counter || 0, ...[0], docs.reduce((m, d) => Math.max(m, d.no), 0), data.requests.reduce((m, d) => Math.max(m, d.no), 0));
    const tanda = [...(kv.tanda || []), ...tandaDari(rusak, data)];
    return {
      rev, places, items, docs, requests: data.requests.sort((a, b) => b.no - a.no), drafts: new Map(data.drafts.map((d) => [d.id, d])),
      kv, counter, rusak, buku: putar(docs, places), curiga: pasanganCuriga(tanda, docs), baris: barisDari(docs), gerakan: petaGerak(docs),
    };
  }

  const baca = () => db.tx('readonly', muat);

  // fn mengembalikan { hasil, tetap }. tetap = tidak ada yang berubah.
  async function tulis(fn) {
    let ubah = false;
    const out = await db.tx('readwrite', async (t) => {
      const s = await muat(t);
      const r = await fn(t, s);
      if (!r?.tetap) {
        ubah = true;
        await t.put('kv', { k: 'rev', v: s.rev + 1 });
      }
      return r?.hasil;
    });
    if (ubah) onChange();
    return out;
  }

  const hariIni = () => hariDari(now());
  const setKv = (t, k, v) => t.put('kv', { k, v });
  const barangAktif = (s, id) => {
    const it = s.items.get(id) || tolak('Barang ini sudah tidak ada. Pilih lagi.');
    if (it.arch) tolak(`${it.name} sudah diarsipkan. Keluarkan dari arsip dulu.`);
    return it;
  };
  const lokasiAktif = (s, id, label = 'Lokasi') => {
    const p = s.places.get(id) || tolak(`${label} belum dipilih.`);
    if (p.arch) tolak(`${p.name} sudah diarsipkan. Pilih lokasi lain.`);
    return p;
  };
  function tanggalCatat(day) {
    const d = day || tolak('Tanggal belum diisi.');
    if (!hariSah(d)) tolak('Tanggal belum benar.');
    if (d > hariIni()) tolak('Tanggal di depan belum bisa dicatat.');
    return d;
  }
  const catatanKosong = (s, key, type, day, extra) => ({
    id: key, no: s.counter + 1, type, day, at: now(), note: '', place: '', to: '', mode: '', due: '', ref: '', lines: [], paket: null, void: null, ...extra,
  });
  const barisBaru = (item, hasil, extra) => ({ item, parts: hasil.parts, base: hasil.base, ket: '', aksi: '', kurang: 0, alasan: '', hitung: '', ...extra });

  function pesanMinus(s, doc, m) {
    const it = s.items.get(m.item);
    const p = s.places.get(m.place);
    if (m.jenis === 'setor') {
      return `Setoran ${it.name} di ${p.name} jadi melebihi yang sudah terjual pada ${tulisHari(m.day)}. Pakai tanggal sesudah laporan penjualannya.`;
    }
    const diminta = gerak(doc).reduce((a, g) => a + (g.item === m.item && g.place === m.place && g.delta < 0 ? -g.delta : 0), 0);
    const ada = tersedia(s.buku.riwayat.get(pasang(m.item, m.place)), doc);
    const kapan = doc.day < hariIni() ? ` Untuk tanggal ${tulisHari(doc.day)}, saldo ${tulisHari(m.day)} akan menjadi ${campuran(it, m.bal)}.` : '';
    return `Stok tidak cukup: ${it.name} di ${p.name}. Tercatat bisa keluar ${lengkap(it, ada)}, diminta ${lengkap(it, diminta)}.${kapan} Catat barang masuk atau hitung fisik dulu.`;
  }

  // Periksa catatan baru terhadap buku sekarang.
  function periksa(s, doc) {
    const berubah = pasanganBerubah(doc, sentuhan(doc));
    if (s.baris + doc.lines.length > BATAS.baris) tolak(`Sudah mencapai batas ${BATAS.baris.toLocaleString('id')} baris catatan. Unduh cadangan dan CSV dulu.`);
    for (const k of berubah) {
      const c = s.buku.hitungTerakhir.get(k);
      if (c && doc.day < c.day) {
        const [item, place] = k.split('|');
        if (doc.type === 'terima') tolak(`${s.items.get(item).name}: lokasi ini sudah dihitung fisik tanggal ${tulisHari(c.day)} (catatan #${c.no}). Kalau barang ini sudah ada waktu dihitung, jawab Ya. Kalau baru datang sesudah hitungan, pakai tanggal ${tulisHari(c.day)} atau sesudahnya.`);
        tolak(`${s.items.get(item).name} di ${s.places.get(place).name} sudah dihitung fisik tanggal ${tulisHari(c.day)} (catatan #${c.no}). Catatan bertanggal sebelum itu sudah tercakup di hitungan. Pakai tanggal ${tulisHari(c.day)} atau sesudahnya, atau hitung fisik lagi.`);
      }
    }
    const sesudah = putar([...s.docs, doc], s.places);
    const m = minusBaru(s.buku, sesudah, kunciDoc(doc));
    if (m) tolak(pesanMinus(s, doc, m));
    for (const k of sentuhan(doc)) if ((sesudah.saldo.get(k) || 0) > MAKS_BASIS) tolak('Jumlah stoknya terlalu besar.');
    if (!sah('docs', doc)) tolak('Isian belum benar.');
  }

  async function taruh(t, s, doc) {
    periksa(s, doc);
    await t.add('docs', doc);
    await setKv(t, 'counter', doc.no);
  }

  const sidik = (d) => JSON.stringify([d.type, d.day, d.note, d.place, d.to, d.mode, d.due, d.ref, d.lines, d.paket]);
  // Kunci formulir = id catatan. Ketuk dua kali tetap satu catatan.
  function sudahAda(s, key, doc) {
    const lama = s.docs.find((d) => d.id === key);
    if (!lama) return null;
    if (sidik({ ...doc, no: lama.no }) !== sidik(lama)) tolak(`Formulir ini sudah tersimpan sebagai catatan #${lama.no}. Isian yang baru belum disimpan: buka formulir baru.`);
    return { tetap: true, hasil: { doc: lama, sudah: true } };
  }

  function baris(s, input) {
    const item = barangAktif(s, input.item);
    const hasil = bacaJumlah(item, input.text);
    if (input.lihat !== undefined && input.lihat !== hasil.base) tolak(`Isi satuan ${item.name} baru saja berubah. Cek lagi jumlahnya.`);
    return barisBaru(item.id, hasil, { ket: rapikan(input.ket, 100), aksi: input.aksi || '' });
  }

  function susunCatat(s, f) {
    const type = ['awal', 'masuk', 'keluar', 'rusak', 'pindah', 'lapor'].includes(f.type) ? f.type : tolak('Jenis catatan tidak dikenal.');
    const day = tanggalCatat(f.day);
    const place = lokasiAktif(s, f.place);
    const doc = catatanKosong(s, f.key, type, day, { place: place.id, note: rapikan(f.note, 200) });
    let input = f.lines || [];
    if (f.paket) {
      if (type !== 'keluar') tolak('Paket hanya untuk catatan keluar.');
      const n = Number.isInteger(f.paket.n) && f.paket.n >= 1 && f.paket.n <= 1000 ? f.paket.n : tolak('Jumlah paket harus 1 sampai 1.000.');
      const isi = (f.paket.isi || []).map((l) => baris(s, l));
      if (!isi.length) tolak('Isi paket belum ada.');
      if (new Set(isi.map((l) => l.item)).size !== isi.length) tolak('Satu barang cukup satu baris di isi paket.');
      doc.paket = { n, label: rapikan(f.paket.label, 60), isi: isi.map(({ item, parts, base }) => ({ item, parts, base })) };
      doc.lines = isi.map((l) => {
        const parts = l.parts.map(([u, size, qty]) => [u, size, qty * n]);
        return barisBaru(l.item, { parts, base: hitungBasis(s.items.get(l.item), parts) });
      });
    } else doc.lines = input.map((l) => baris(s, l));
    if (!doc.lines.length) tolak('Belum ada barang di catatan ini.');
    if (type === 'pindah') {
      const tujuan = lokasiAktif(s, f.to, 'Lokasi tujuan');
      if (tujuan.id === place.id) tolak('Asal dan tujuan tidak boleh sama.');
      doc.to = tujuan.id;
      doc.mode = f.mode === 'kirim' ? 'kirim' : f.mode === 'langsung' ? 'langsung' : tolak('Pilih langsung sampai atau kirim dulu.');
      if (tujuan.type === 'titipan' && f.due) {
        if (!hariSah(f.due) || f.due < day) tolak('Tanggal kembali tidak boleh sebelum tanggal titip.');
        doc.due = f.due;
      }
    }
    if (type === 'lapor') {
      if (place.type !== 'titipan') tolak('Laporan gerai hanya untuk gerai titipan.');
      if (doc.lines.some((l) => !['jual', 'kembali', 'rusak'].includes(l.aksi))) tolak('Isian laporan belum benar.');
      if (doc.lines.some((l) => l.aksi === 'kembali')) {
        const ke = lokasiAktif(s, f.to, 'Lokasi pengembalian');
        if (!lokasiKembali([ke]).length) tolak('Barang yang dikembalikan hanya bisa masuk ke toko atau gudang.');
        doc.to = ke.id;
      }
    } else if (doc.lines.some((l) => l.aksi)) tolak('Isian belum benar.');
    return doc;
  }

  const repo = {
    muat: baca,
    hariIni,
    mulai: () => tulis(async (t, s) => {
      if (s.kv.mulai || s.places.size) return { tetap: true };
      await t.add('places', { id: 'toko', name: 'Toko', type: 'toko', arch: false });
      await setKv(t, 'mulai', true);
      return {};
    }),

    // ---------- barang ----------
    simpanBarang: (f) => tulis(async (t, s) => {
      const lama = f.id ? s.items.get(f.id) || tolak('Barang ini sudah tidak ada.') : null;
      const semua = [...s.items.values()];
      if (!lama && semua.length >= BATAS.barang) tolak(`Batas ${BATAS.barang.toLocaleString('id')} barang sudah penuh.`);
      const x = susunBarang(f);
      let { code } = x;
      if (!code) {
        const pakai = new Set(semua.map((i) => kunci(i.code)));
        let n = semua.length + 1;
        while (pakai.has(kunci(`B${String(n).padStart(4, '0')}`))) n += 1;
        code = `B${String(n).padStart(4, '0')}`;
      }
      const kembar = semua.find((i) => i.id !== lama?.id && kunci(i.code) === kunci(code));
      if (kembar) tolak(`Kode ${code} sudah dipakai ${kembar.name}.`);
      const { base, whole } = x;
      const next = { id: lama?.id || newId(), ...x, code, arch: lama?.arch || false };
      if (lama && f.lihat !== undefined && f.lihat !== JSON.stringify(lama)) tolak('Barang ini berubah di tab lain sesudah kamu mulai mengisi. Muat ulang isian dulu.');
      if (lama) {
        const dipakai = s.docs.filter((d) => d.lines.some((l) => l.item === lama.id));
        if (dipakai.length && kunci(base) !== kunci(lama.base)) tolak('Satuan dasar tidak bisa diganti karena barang ini sudah punya catatan.');
        if (whole && !lama.whole && dipakai.some((d) => d.lines.some((l) => l.item === lama.id && (l.base % 1000 || l.kurang % 1000)))) tolak('Tidak bisa ditandai utuh: sudah ada catatan berpecahan.');
        if (JSON.stringify(next) === JSON.stringify(lama)) return { tetap: true, hasil: lama };
      }
      if (!sah('items', next)) tolak('Isian barang belum benar.');
      await t.put('items', next);
      return { hasil: next };
    }),
    hapusBarang: (id) => tulis(async (t, s) => {
      if (s.docs.some((d) => d.lines.some((l) => l.item === id)) || s.requests.some((r) => r.lines.some((l) => l.item === id))) {
        tolak('Barang ini sudah punya catatan, jadi tidak bisa dihapus. Arsipkan saja kalau stoknya sudah 0.');
      }
      for (const d of s.drafts.values()) await t.put('drafts', { ...d, lines: d.lines.filter((l) => l.item !== id) });
      await t.del('items', id);
      return {};
    }),
    arsipBarang: (id, arch) => tulis(async (t, s) => {
      const it = s.items.get(id) || tolak('Barang ini sudah tidak ada.');
      if (arch) {
        for (const p of s.places.values()) if (saldoDi(s.buku, id, p.id)) tolak(`Belum bisa diarsipkan: di ${p.name} masih ada ${lengkap(it, saldoDi(s.buku, id, p.id))}.`);
        for (const [k, c] of s.buku.titipan) if (k.startsWith(`${id}|`) && c.jual > c.setor) tolak(`Belum bisa diarsipkan: masih ada penjualan belum disetor di ${s.places.get(k.split('|')[1]).name}.`);
        if (diJalan(s.buku, id)) tolak(`Belum bisa diarsipkan: masih ada ${lengkap(it, diJalan(s.buku, id))} di jalan.`);
      }
      await t.put('items', { ...it, arch: !!arch });
      return {};
    }),

    // ---------- lokasi ----------
    simpanLokasi: (f) => tulis(async (t, s) => {
      const lama = f.id ? s.places.get(f.id) || tolak('Lokasi ini sudah tidak ada.') : null;
      if (!lama && s.places.size >= BATAS.lokasi) tolak(`Batas ${BATAS.lokasi} lokasi sudah penuh.`);
      const name = rapikan(f.name, 60) || tolak('Nama lokasi harus diisi.');
      if ([...s.places.values()].some((p) => p.id !== lama?.id && kunci(p.name) === kunci(name))) tolak('Sudah ada lokasi bernama itu.');
      const type = TIPE_LOKASI.includes(f.type) ? f.type : tolak('Pilih jenis lokasinya.');
      if (lama && type !== lama.type && (s.docs.some((d) => d.place === lama.id || d.to === lama.id) || s.requests.some((r) => r.from === lama.id || r.to === lama.id))) {
        tolak('Jenis lokasi tidak bisa diganti karena sudah ada catatan.');
      }
      const next = { id: lama?.id || newId(), name, type, arch: lama?.arch || false };
      if (lama && JSON.stringify(next) === JSON.stringify(lama)) return { tetap: true, hasil: lama };
      await t.put('places', next);
      return { hasil: next };
    }),
    arsipLokasi: (id, arch) => tulis(async (t, s) => {
      const p = s.places.get(id) || tolak('Lokasi ini sudah tidak ada.');
      if (arch) {
        if (![...s.places.values()].some((x) => !x.arch && x.id !== id)) tolak('Harus ada minimal satu lokasi.');
        for (const it of s.items.values()) if (saldoDi(s.buku, it.id, id)) tolak(`Belum bisa: ${it.name} masih ada ${lengkap(it, saldoDi(s.buku, it.id, id))} di sini.`);
        if (s.buku.jalan.some((j) => j.doc.place === id || j.doc.to === id)) tolak('Belum bisa: masih ada barang di jalan dari atau ke lokasi ini.');
        for (const [k, c] of s.buku.titipan) if (k.endsWith(`|${id}`) && c.jual > c.setor) tolak('Belum bisa: masih ada penjualan yang belum disetor di gerai ini.');
      }
      await t.put('places', { ...p, arch: !!arch });
      return {};
    }),

    // ---------- catatan ----------
    catat: (f) => tulis(async (t, s) => {
      // bentuk ulang dulu supaya ketukan kedua dibandingkan dengan isi yang sama
      const lama = s.docs.find((d) => d.id === f.key);
      const doc = susunCatat(s, f);
      if (lama) return sudahAda(s, f.key, doc);
      await taruh(t, s, doc);
      return { hasil: { doc, sudah: false } };
    }),
    terima: (f) => tulis(async (t, s) => {
      const kirim = s.docs.find((d) => d.id === f.ref);
      if (!kirim || kirim.type !== 'pindah' || kirim.mode !== 'kirim') tolak('Pengiriman ini tidak ditemukan.');
      const lama = s.docs.find((d) => d.id === f.key);
      if (!lama) {
        if (kirim.void) tolak('Pengiriman ini sudah dibatalkan.');
        if (s.buku.diterima.has(kirim.id)) tolak('Pengiriman ini sudah diterima.');
      }
      const day = tanggalCatat(f.day);
      if (day < kirim.day) tolak('Tanggal terima tidak boleh sebelum tanggal kirim.');
      const doc = catatanKosong(s, f.key, 'terima', day, { place: kirim.to, ref: kirim.id, note: rapikan(f.note, 200) });
      doc.lines = kirim.lines.map((l, i) => {
        const item = barangAktif(s, l.item);
        const isi = f.lines?.[i] || {};
        if (!String(isi.text ?? '').trim()) tolak(`${item.name}: isi jumlah yang datang. Tulis 0 kalau tidak ada.`);
        const hasil = bacaJumlah(item, isi.text, { nolBoleh: true });
        if (hasil.base > l.base) tolak(`${item.name}: yang dikirim ${lengkap(item, l.base)}, tidak bisa diterima lebih.`);
        const kurang = l.base - hasil.base;
        const alasan = rapikan(isi.alasan, 200);
        if (kurang && !alasan) tolak(`${item.name}: kurang ${lengkap(item, kurang)}. Tulis alasannya.`);
        // jawaban terikat pada hitungan yang ditanyakan: hitungan baru dari tab lain berarti ditanya lagi
        const h = lama ? null : hitungUntukKiriman(s.docs, kirim, item.id);
        if (h && !(isi.hitung === h.id && ['ya', 'belum'].includes(isi.ikut))) {
          tolak(`${item.name}: lokasi tujuan dihitung fisik tanggal ${tulisHari(h.day)} (catatan #${h.no}). Jawab dulu apakah barang kiriman ini sudah ikut terhitung.`);
        }
        const hitung = isi.ikut === 'ya' && hasil.base ? isi.hitung || '' : '';
        return barisBaru(item.id, hasil, { kurang, alasan: kurang ? alasan : '', hitung });
      });
      if (lama) return sudahAda(s, f.key, doc);
      lokasiAktif(s, kirim.to, 'Lokasi tujuan');
      await taruh(t, s, doc);
      return { hasil: { doc, sudah: false } };
    }),
    setor: (f) => tulis(async (t, s) => {
      const place = lokasiAktif(s, f.place, 'Gerai');
      if (place.type !== 'titipan') tolak('Setoran hanya untuk gerai titipan.');
      const doc = catatanKosong(s, f.key, 'setor', tanggalCatat(f.day), { place: place.id, note: rapikan(f.note, 200) });
      doc.lines = (f.lines || []).map((l) => baris(s, l));
      if (!doc.lines.length) tolak('Belum ada jumlah yang disetor.');
      const lama = s.docs.find((d) => d.id === f.key);
      if (lama) return sudahAda(s, f.key, doc);
      const perBarang = new Map();
      for (const l of doc.lines) perBarang.set(l.item, (perBarang.get(l.item) || 0) + l.base);
      for (const [item, n] of perBarang) {
        const c = s.buku.titipan.get(pasang(item, place.id));
        const belum = Math.max(0, (c?.jual || 0) - (c?.setor || 0));
        if (n > belum) tolak(`${s.items.get(item).name}: belum disetor hanya ${lengkap(s.items.get(item), belum)}, tidak bisa setor ${lengkap(s.items.get(item), n)}.`);
      }
      await taruh(t, s, doc);
      return { hasil: { doc, sudah: false } };
    }),
    batal: (id, alasan) => tulis(async (t, s) => {
      const doc = s.docs.find((d) => d.id === id) || tolak('Catatan tidak ditemukan.');
      if (doc.void) tolak('Catatan ini sudah dibatalkan.');
      const reason = rapikan(alasan, 200) || tolak('Tulis alasan batalnya.');
      if (doc.type === 'pindah' && s.buku.diterima.has(id)) tolak(`Pengiriman ini sudah diterima. Batalkan dulu penerimaannya (#${s.buku.diterima.get(id).no}).`);
      const pemakai = doc.type === 'hitung' && s.docs.find((d) => d.type === 'terima' && !d.void && d.lines.some((l) => l.hitung === id));
      if (pemakai) tolak(`Tidak bisa dibatalkan: penerimaan #${pemakai.no} menyatakan barang kiriman sudah ikut di hitungan ini. Batalkan dulu penerimaan #${pemakai.no}.`);
      for (const l of doc.lines) barangAktif(s, l.item);
      lokasiAktif(s, doc.place);
      // membatalkan penerimaan mengembalikan barang ke status di jalan dari lokasi asal
      if (doc.type === 'terima') lokasiAktif(s, s.docs.find((d) => d.id === doc.ref).place);
      if (doc.to) lokasiAktif(s, doc.to);
      for (const k of pasanganBerubah(doc, sentuhan(doc))) {
        const c = s.buku.hitungTerakhir.get(k);
        if (c && c.id !== doc.id && urut(c, doc) > 0) {
          const [item] = k.split('|');
          tolak(`Tidak bisa dibatalkan: ${s.items.get(item).name} sudah dihitung fisik sesudahnya (#${c.no}, ${tulisHari(c.day)}), jadi catatan ini sudah tercakup. Kalau angkanya salah, hitung fisik lagi. Atau batalkan dulu hitung fisik #${c.no}.`);
        }
      }
      const sisa = s.docs.filter((d) => d.id !== id);
      const m = minusBaru(s.buku, putar(sisa, s.places), kunciDoc(doc));
      if (m) {
        const it = s.items.get(m.item);
        const p = s.places.get(m.place);
        if (m.jenis === 'setor') tolak(`Tidak bisa dibatalkan: setoran ${it.name} di ${p.name} jadi melebihi yang terjual. Batalkan setorannya dulu.`);
        tolak(`Tidak bisa dibatalkan: saldo ${it.name} di ${p.name} menjadi ${campuran(it, m.bal)} pada ${tulisHari(m.day)}. Batalkan dulu catatan keluar sesudahnya, atau catat barang masuk atau hitung fisik.`);
      }
      const next = { ...doc, void: { at: now(), day: hariIni(), reason } };
      await t.put('docs', next);
      return { hasil: next };
    }),

    // ---------- permintaan ----------
    minta: (f) => tulis(async (t, s) => {
      const lama = s.requests.find((r) => r.id === f.key);
      const from = lokasiAktif(s, f.from, 'Lokasi peminta');
      const to = lokasiAktif(s, f.to, 'Lokasi yang diminta');
      if (from.id === to.id) tolak('Peminta dan yang diminta tidak boleh sama.');
      const lines = (f.lines || []).map((l) => { const b = baris(s, l); return { item: b.item, parts: b.parts, base: b.base }; });
      if (!lines.length) tolak('Belum ada barang yang diminta.');
      const r = { id: f.key, no: s.counter + 1, day: hariIni(), at: now(), from: from.id, to: to.id, note: rapikan(f.note, 200), lines, status: 'diminta', reason: '', ship: '' };
      if (!sah('requests', r)) tolak('Isian permintaan belum benar.');
      if (lama) {
        const isi = (q) => JSON.stringify([q.from, q.to, q.note, q.lines.map((l) => [l.item, l.parts, l.base])]);
        if (isi(lama) !== isi(r)) tolak(`Formulir ini sudah tersimpan sebagai permintaan #${lama.no}. Isian yang baru belum disimpan: buka formulir baru.`);
        return { tetap: true, hasil: lama };
      }
      await t.add('requests', r);
      await setKv(t, 'counter', r.no);
      return { hasil: r };
    }),
    setujui: (id, f) => tulis(async (t, s) => {
      const r = s.requests.find((x) => x.id === id) || tolak('Permintaan tidak ditemukan.');
      const lama = s.docs.find((d) => d.id === f.key);
      if (lama) {
        const jumlah = (d) => JSON.stringify([...d].sort());
        const diisi = r.lines.map((l, i) => [l.item, bacaJumlah(barangAktif(s, l.item), String(f.lines?.[i]?.text ?? ''), { nolBoleh: true }).base]).filter((x) => x[1]);
        if (jumlah(diisi) !== jumlah(lama.lines.map((l) => [l.item, l.base]))) tolak(`Permintaan ini sudah tersimpan sebagai catatan #${lama.no} dengan jumlah lain.`);
        return { tetap: true, hasil: { doc: lama, sudah: true } };
      }
      if (statusMinta(r, s) !== 'diminta') tolak('Permintaan ini sudah diputuskan.');
      const asal = lokasiAktif(s, r.to, 'Lokasi yang diminta');
      const tujuan = lokasiAktif(s, r.from, 'Lokasi peminta');
      const lines = [];
      r.lines.forEach((l, i) => {
        const item = barangAktif(s, l.item);
        const text = String(f.lines?.[i]?.text ?? '').trim();
        if (!text) tolak(`${item.name}: isi jumlah yang disetujui. Tulis 0 kalau tidak dikirim.`);
        const hasil = bacaJumlah(item, text, { nolBoleh: true });
        if (hasil.base > l.base) tolak(`${item.name}: diminta ${lengkap(item, l.base)}, tidak bisa disetujui lebih.`);
        if (hasil.base) lines.push(barisBaru(item.id, hasil, {}));
      });
      if (!lines.length) tolak('Semua jumlahnya 0. Kalau tidak dikirim, tolak saja permintaannya.');
      const doc = catatanKosong(s, f.key, 'pindah', hariIni(), { place: asal.id, to: tujuan.id, mode: 'kirim', note: `Permintaan #${r.no}`, lines });
      await taruh(t, s, doc);
      await t.put('requests', { ...r, status: 'disetujui', ship: doc.id });
      return { hasil: { doc, sudah: false } };
    }),
    tolakMinta: (id, alasan) => tulis(async (t, s) => {
      const r = s.requests.find((x) => x.id === id) || tolak('Permintaan tidak ditemukan.');
      if (statusMinta(r, s) !== 'diminta') tolak('Permintaan ini sudah diputuskan.');
      const reason = rapikan(alasan, 200) || tolak('Tulis alasan menolaknya.');
      await t.put('requests', { ...r, status: 'ditolak', reason, ship: '' });
      return {};
    }),

    // ---------- hitung fisik ----------
    // text kosong = belum dihitung, barisnya dibuang dari draf.
    isiDraf: (placeId, itemId, text) => tulis(async (t, s) => {
      lokasiAktif(s, placeId);
      const item = barangAktif(s, itemId);
      const d = s.drafts.get(placeId) || { id: placeId, key: newId(), lines: [], alasan: [] };
      const lama = d.lines.find((l) => l.item === itemId);
      const lines = d.lines.filter((l) => l.item !== itemId);
      const simpanan = d.alasan.find((a) => a.item === itemId)?.reason || '';
      let alasan = d.alasan.filter((a) => a.item !== itemId);
      const isi = String(text ?? '').trim();
      if (isi) {
        const { base } = bacaJumlah(item, isi, { nolBoleh: true });
        lines.push({ item: itemId, text: isi.slice(0, 200), base, mark: tandaGerak(s, itemId, placeId), reason: lama?.reason || simpanan });
      } else if (!lama) return { tetap: true };
      else if (lama.reason) alasan = [...alasan, { item: itemId, reason: lama.reason }];
      await t.put('drafts', { ...d, lines, alasan });
      return {};
    }),
    alasanDraf: (placeId, itemId, reason) => tulis(async (t, s) => {
      const d = s.drafts.get(placeId);
      if (!d?.lines.some((l) => l.item === itemId)) return { tetap: true };
      await t.put('drafts', { ...d, lines: d.lines.map((l) => (l.item === itemId ? { ...l, reason: rapikan(reason, 200) } : l)) });
      return {};
    }),
    buangDraf: (placeId) => tulis(async (t) => { await t.del('drafts', placeId); return {}; }),
    // lihat: [{ item, base }] yang tampil di daftar selisih. Kalau sudah tidak sama, seluruhnya ditolak.
    simpanHitung: (placeId, { key, lihat, note = '' }) => tulis(async (t, s) => {
      const lama = s.docs.find((d) => d.id === key);
      if (lama) {
        const ringkas = (d) => JSON.stringify(d.map((l) => [l.item, l.base]).sort());
        if (ringkas(lihat) !== ringkas(lama.lines)) tolak(`Draf ini sudah tersimpan sebagai catatan #${lama.no} dengan isi lain. Hitungan yang baru belum disimpan: periksa lagi.`);
        return { tetap: true, hasil: { doc: lama, sudah: true } };
      }
      lokasiAktif(s, placeId);
      const d = s.drafts.get(placeId);
      if (!d || d.key !== key) tolak('Draf hitung ini sudah berubah atau sudah disimpan di tab lain. Periksa lagi.');
      const pakai = lihat.map((v) => {
        const l = d.lines.find((x) => x.item === v.item);
        if (!l || l.base !== v.base || barisBasi(s, placeId, l)) tolak(`${s.items.get(v.item)?.name || 'Satu barang'}: baru bergerak atau hitungannya berubah. Lihat daftar selisih lagi.`);
        return l;
      });
      if (!pakai.length) tolak('Belum ada barang yang siap disimpan.');
      const doc = catatanKosong(s, key, 'hitung', hariIni(), { place: placeId, note: rapikan(note, 200) });
      doc.lines = pakai.map((l) => barisBaru(l.item, bacaJumlah(barangAktif(s, l.item), l.text, { nolBoleh: true }), { alasan: l.reason }));
      await taruh(t, s, doc);
      const sisa = d.lines.filter((l) => !pakai.includes(l));
      // Baris yang tidak ikut tetap di draf, masih bertanda hitung ulang.
      // Alasan dari angka yang sudah dihapus tidak dibawa: itu milik hitungan yang baru saja selesai.
      if (sisa.length) await t.put('drafts', { id: placeId, key: newId(), lines: sisa, alasan: [] }); else await t.del('drafts', placeId);
      return { hasil: { doc, sudah: false } };
    }),

    kartuUcapan: (teks) => tulis(async (t) => { await setKv(t, 'kartu', String(teks).slice(0, 300)); return {}; }),

    // ---------- impor ----------
    // Barang baru dan stok awalnya, satu transaksi. rencana dari js/impor.js.
    impor: (rencana, key) => tulis(async (t, s) => {
      if (s.kv.impor === key) return { tetap: true, hasil: { sudah: true, barang: 0 } };
      if (s.items.size + rencana.items.length > BATAS.barang) tolak(`Impor ini melewati batas ${BATAS.barang.toLocaleString('id')} barang.`);
      if (s.places.size + rencana.places.filter((p) => ![...s.places.values()].some((q) => kunci(q.name) === kunci(p.name))).length > BATAS.lokasi) tolak(`Impor ini melewati batas ${BATAS.lokasi} lokasi.`);
      const kode = new Set([...s.items.values()].map((i) => kunci(i.code)));
      const lokasi = new Map([...s.places.values()].map((p) => [kunci(p.name), p]));
      for (const p of rencana.places) {
        const ada = lokasi.get(kunci(p.name));
        if (ada) {
          // lokasi yang belum pernah dipakai boleh mengikuti jenis di berkas
          if (ada.type !== p.type && !s.docs.some((d) => d.place === ada.id || d.to === ada.id) && !s.requests.some((r) => r.from === ada.id || r.to === ada.id)) {
            const next = { ...ada, type: p.type };
            await t.put('places', next);
            lokasi.set(kunci(p.name), next);
          }
          continue;
        }
        const next = { id: newId(), name: p.name, type: p.type, arch: false };
        await t.add('places', next);
        lokasi.set(kunci(p.name), next);
      }
      let n = kode.size;
      const perLokasi = new Map();
      let baris = 0;
      for (const x of rencana.items) {
        const { stok, ...item } = x;
        let code = item.code;
        if (!code) { do { n += 1; code = `B${String(n).padStart(4, '0')}`; } while (kode.has(kunci(code)) || rencana.items.some((o) => kunci(o.code) === kunci(code))); }
        else if (kode.has(kunci(code))) tolak(`Kode ${code} baru saja dipakai. Buka lagi berkasnya.`);
        kode.add(kunci(code));
        const next = { ...item, id: newId(), code, arch: false };
        if (!sah('items', next)) tolak(`Isian ${next.name} belum benar.`);
        await t.add('items', next);
        for (const st of stok) {
          const p = lokasi.get(kunci(st.lokasi));
          if (p.arch) tolak(`Lokasi ${p.name} sudah diarsipkan.`);
          if (!perLokasi.has(p.id)) perLokasi.set(p.id, []);
          perLokasi.get(p.id).push(barisBaru(next.id, { parts: [[next.base, 1000, st.base]], base: st.base }, {}));
          baris += 1;
        }
      }
      if (s.baris + baris > BATAS.baris) tolak('Impor ini melewati batas baris catatan.');
      let no = s.counter, i = 0;
      for (const [place, lines] of perLokasi) {
        for (let a = 0; a < lines.length; a += 3000) {
          no += 1;
          const doc = { ...catatanKosong(s, `${key}-${i}`, 'awal', hariIni(), { place, note: 'Impor CSV', lines: lines.slice(a, a + 3000) }), no };
          if (!sah('docs', doc)) tolak('Stok awal di berkas ada yang tidak sah.');
          await t.add('docs', doc);
          i += 1;
        }
      }
      await setKv(t, 'counter', no);
      await setKv(t, 'impor', key);
      return { hasil: { sudah: false, barang: rencana.items.length } };
    }),

    // ---------- cadangan ----------
    async cadangan() {
      const s = await baca();
      const data = {
        places: [...s.places.values()], items: [...s.items.values()], docs: s.docs, requests: s.requests, drafts: [...s.drafts.values()],
        kv: { ...s.kv, counter: s.counter },
      };
      delete data.kv.rev;
      const file = { app: APP, v: VERSI_CADANGAN, made: now(), data: structuredClone(data) };
      if (s.rusak.length) file.rusak = structuredClone(s.rusak);
      return file;
    },
    // counter = isi berkas yang diunduh, jadi catatan sesudahnya tetap dianggap belum dicadangkan
    // data = isi berkas yang diunduh
    tandaiCadangan: (data) => tulis(async (t) => { await setKv(t, 'backup', { at: now(), counter: data.kv.counter, isi: data.items.length + barisDari(data.docs) }); return {}; }),
    // Ganti semua isi. Berkas diperiksa dulu seluruhnya; penggantian satu transaksi.
    async pulihkan(obj) {
      const { data, problem } = bacaCadangan(obj);
      if (problem) tolak(problem);
      await db.tx('readwrite', async (t) => {
        const rev = (await t.get('kv', 'rev'))?.v || 0;
        for (const s of [...STORES, 'kv']) await t.clear(s);
        for (const s of STORES) {
          for (let i = 0; i < data[s].length; i += 2000) await Promise.all(data[s].slice(i, i + 2000).map((row) => t.add(s, row)));
        }
        for (const [k, v] of Object.entries(data.kv)) if (k !== 'rev') await setKv(t, k, v);
        await setKv(t, 'mulai', true);
        await setKv(t, 'rev', rev + 1);
      });
      cache = null;
      onChange();
    },
    async hapusSemua() {
      await db.tx('readwrite', async (t) => {
        const rev = (await t.get('kv', 'rev'))?.v || 0;
        for (const s of [...STORES, 'kv']) await t.clear(s);
        await t.add('places', { id: 'toko', name: 'Toko', type: 'toko', arch: false });
        await setKv(t, 'mulai', true);
        await setKv(t, 'rev', rev + 1);
      });
      cache = null;
      onChange();
    },
  };
  return repo;
}

// Perlu diingatkan mencadangkan? Dihitung dari barang dan baris catatan, jadi satu impor besar terasa.
export function perluCadangan(s, now) {
  const b = s.kv.backup;
  const isi = s.items.size + s.baris;
  if (!b) return isi >= 5;
  const baru = isi - b.isi;
  if (baru >= 100) return true;
  return (s.counter > b.counter || baru > 0) && now - b.at > 7 * 86400000;
}

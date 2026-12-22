// Buku stok: saldo, di jalan, dan titipan dihitung dari memutar ulang catatan. Murni.
// Urutan: tanggal, lalu nomor catatan (urutan dimasukkan).
export const pasang = (item, place) => `${item}|${place}`;
export const urut = (a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : a.no - b.no);

// Gerak stok satu catatan. jenis: apa artinya bagi lokasi itu kalau lokasinya gerai titipan.
export function gerak(doc) {
  const out = [];
  const g = (item, place, delta, jenis) => out.push({ item, place, delta, jenis });
  for (const l of doc.lines) {
    const { item, base } = l;
    if (doc.type === 'awal' || doc.type === 'masuk') g(item, doc.place, base, 'titip');
    else if (doc.type === 'keluar') g(item, doc.place, -base, 'jual');
    else if (doc.type === 'rusak') g(item, doc.place, -base, 'rusak');
    else if (doc.type === 'pindah') {
      g(item, doc.place, -base, 'kembali');
      if (doc.mode === 'langsung') g(item, doc.to, base, 'titip');
    } else if (doc.type === 'terima') {
      g(item, doc.place, base, 'titip');
      // barangnya sudah ikut hitung fisik: masuk lalu dikurangi lagi sebagai selisih
      if (l.hitung) out.push({ item, place: doc.place, delta: -base, jenis: 'selisih', sudah: l.hitung });
    }
    else if (doc.type === 'lapor') {
      g(item, doc.place, -base, l.aksi);
      if (l.aksi === 'kembali') g(item, doc.to, base, 'titip');
    } else if (doc.type === 'hitung') out.push({ item, place: doc.place, set: base, jenis: 'selisih' });
  }
  return out;
}

// Pasangan barang|lokasi yang stoknya disentuh catatan ini.
export const sentuhan = (doc) => new Set(gerak(doc).map((g) => pasang(g.item, g.place)));

const kartu = () => ({ titip: 0, jual: 0, kembali: 0, rusak: 0, selisih: 0, setor: 0, lot: [] });

// Yang keluar dianggap mengurangi titipan paling lama lebih dulu.
function kurangiLot(lot, n) {
  for (const l of lot) {
    if (n <= 0) return;
    const ambil = Math.min(l.sisa, n);
    l.sisa -= ambil; n -= ambil;
  }
}

// places: Map id -> lokasi. Hasil: saldo, riwayat per pasangan, kartu titipan, di jalan, kurang di jalan.
export function putar(docs, places) {
  const hidup = docs.filter((d) => !d.void).sort(urut);
  const saldo = new Map();
  const riwayat = new Map(); // pasangan -> [{ day, no, doc, delta, bal }]
  const hutang = new Map(); // pasangan gerai -> [{ day, no, bal }]  (terjual belum disetor)
  const titipan = new Map();
  const diterima = new Map(); // id pindah -> catatan terima
  const hitungTerakhir = new Map();
  const semua = new Map(hidup.map((d) => [d.id, d]));
  const isGerai = (p) => places.get(p)?.type === 'titipan';
  const dapat = (m, k, buat) => m.get(k) || m.set(k, buat()).get(k);
  const tambahHutang = (k, d, n) => {
    const h = dapat(hutang, k, () => []);
    const bal = (h.at(-1)?.bal || 0) + n;
    h.push({ day: d.day, no: d.no, bal });
  };
  for (const d of hidup) {
    if (d.type === 'terima') diterima.set(d.ref, d);
    if (d.type === 'setor') {
      for (const l of d.lines) {
        const k = pasang(l.item, d.place);
        dapat(titipan, k, kartu).setor += l.base;
        tambahHutang(k, d, -l.base);
      }
      continue;
    }
    for (const g of gerak(d)) {
      const k = pasang(g.item, g.place);
      const lama = saldo.get(k) || 0;
      const delta = g.set === undefined ? g.delta : g.set - lama;
      const bal = lama + delta;
      saldo.set(k, bal);
      dapat(riwayat, k, () => []).push({ day: d.day, no: d.no, doc: d, delta, bal, jenis: g.jenis, sudah: g.sudah || '' });
      if (d.type === 'hitung') hitungTerakhir.set(k, d);
      if (!isGerai(g.place)) continue;
      const t = dapat(titipan, k, kartu);
      if (g.jenis === 'titip') { t.titip += delta; t.lot.push({ no: d.no, day: d.day, due: (d.type === 'terima' ? semua.get(d.ref)?.due : d.due) || '', sisa: delta }); continue; }
      if (g.jenis === 'selisih') t.selisih += delta; else t[g.jenis] -= delta;
      if (g.jenis === 'jual') tambahHutang(k, d, -delta);
      // sudah ikut hitung fisik: kelebihannya dirapikan di akhir, sesudah hitungannya ikut diputar
      if (!g.sudah) kurangiLot(t.lot, -delta);
    }
  }
  // sisa titipan tidak pernah lebih banyak daripada barang yang tercatat di gerai
  for (const [k, t] of titipan) kurangiLot(t.lot, t.lot.reduce((a, l) => a + l.sisa, 0) - Math.max(0, saldo.get(k) || 0));
  const jalan = []; // { doc, item, base }
  const kurang = new Map(); // item -> total kurang di jalan
  for (const d of hidup) {
    if (d.type === 'pindah' && d.mode === 'kirim' && !diterima.has(d.id)) for (const l of d.lines) jalan.push({ doc: d, item: l.item, base: l.base });
    if (d.type === 'terima') for (const l of d.lines) if (l.kurang) kurang.set(l.item, (kurang.get(l.item) || 0) + l.kurang);
  }
  const jalanPer = new Map();
  for (const j of jalan) jalanPer.set(j.item, (jalanPer.get(j.item) || 0) + j.base);
  return { saldo, riwayat, hutang, titipan, diterima, jalan, jalanPer, kurang, hitungTerakhir };
}

const sampai = (rows, titik) => {
  let lo = 0, hi = rows.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (urut(rows[m], titik) <= 0) lo = m + 1; else hi = m; }
  return lo ? rows[lo - 1].bal : 0;
};
// Semua pasangan yang bisa terpengaruh sebuah catatan, termasuk setoran.
export const kunciDoc = (doc) => new Set(doc.lines.flatMap((l) => [pasang(l.item, doc.place), ...(doc.to ? [pasang(l.item, doc.to)] : [])]));
// Titik pertama yang menjadi (lebih) minus dibanding sebelum perubahan. Catatan rusak yang sudah
// membuat minus tidak menghalangi catatan yang tidak memperburuknya.
export function minusBaru(sebelum, sesudah, kunciKunci) {
  for (const [peta, jenis] of [['riwayat', 'stok'], ['hutang', 'setor']]) {
    const semua = kunciKunci || new Set([...sebelum[peta].keys(), ...sesudah[peta].keys()]);
    for (const k of semua) {
      const a = sebelum[peta].get(k) || [];
      const b = sesudah[peta].get(k) || [];
      for (const titik of [...a, ...b].sort(urut)) {
        const kini = sampai(b, titik);
        if (kini < 0 && kini < sampai(a, titik)) {
          const [item, place] = k.split('|');
          return { jenis, item, place, day: titik.day, bal: kini };
        }
      }
    }
  }
  return null;
}
// Saldo terendah sejak sebuah titik: sebanyak itu yang masih boleh dikeluarkan bertanggal titik itu.
export function tersedia(rows, titik) {
  let min = sampai(rows || [], titik);
  for (const r of rows || []) if (urut(r, titik) > 0) min = Math.min(min, r.bal);
  return Math.max(0, min);
}

export const saldoDi = (buku, item, place) => buku.saldo.get(pasang(item, place)) || 0;
export const diJalan = (buku, item) => buku.jalanPer.get(item) || 0;
export function totalBarang(buku, item, places) {
  let n = diJalan(buku, item);
  for (const p of places.keys()) n += saldoDi(buku, item, p);
  return n;
}
// Milik sendiri = toko dan gudang. Gerai dan di jalan ditampilkan tapi tidak dihitung.
export function daftarBelanja(items, places, buku) {
  const out = [];
  for (const it of items) {
    if (it.arch || !it.min) continue;
    let milik = 0, gerai = 0;
    for (const p of places.values()) {
      const n = saldoDi(buku, it.id, p.id);
      if (p.type === 'titipan') gerai += n; else milik += n;
    }
    if (milik < it.min) out.push({ item: it, milik, gerai, jalan: diJalan(buku, it.id), kurang: it.min - milik });
  }
  return out.sort((a, b) => a.item.name.localeCompare(b.item.name, 'id'));
}
// Kartu titipan per gerai dan barang, beserta titipan yang lewat tanggal kembali.
export function kartuTitipan(buku, places, hari) {
  const out = [];
  for (const [k, t] of buku.titipan) {
    const [item, place] = k.split('|');
    if (places.get(place)?.type !== 'titipan') continue;
    const telat = t.lot.filter((l) => l.sisa > 0 && l.due && l.due < hari);
    out.push({ item, place, ...t, sisa: buku.saldo.get(k) || 0, belum: t.jual - t.setor, telat, due: t.lot.filter((l) => l.sisa > 0 && l.due).map((l) => l.due).sort()[0] || '' });
  }
  return out;
}

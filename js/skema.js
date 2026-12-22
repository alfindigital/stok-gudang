// Bentuk tiap catatan. Isi penyimpanan dan berkas cadangan tidak dipercaya begitu saja.
import { MAKS_BASIS, MAKS_ANGKA, kunci } from './angka.js';
import { hariSah } from './tanggal.js';
import { putar, pasang, sentuhan } from './buku.js';

export const APP = 'stok-gudang';
export const VERSI_CADANGAN = 1;
export const BATAS = { barang: 3000, lokasi: 20, baris: 60000 };
export const STORES = ['places', 'items', 'docs', 'requests', 'drafts'];
export const JENIS = ['awal', 'masuk', 'keluar', 'rusak', 'pindah', 'terima', 'hitung', 'lapor', 'setor'];
export const TIPE_LOKASI = ['toko', 'gudang', 'titipan'];

const bad = () => { throw new Error('tidak sah'); };
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const str = (max, min = 0) => (v) => (typeof v === 'string' && v.length <= max * 2 && v.length >= min && !/[\uD800-\uDFFF]/u.test(v) ? v : bad());
const id = (v) => (typeof v === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(v) ? v : bad());
const idOr = (v) => (v === '' ? v : id(v));
const int = (lo, hi) => (v) => (Number.isSafeInteger(v) && v >= lo && v <= hi ? v : bad());
const day = (v) => (hariSah(v) ? v : bad());
const dayOr = (v) => (v === '' ? v : day(v));
const bool = (v) => (typeof v === 'boolean' ? v : bad());
const oneOf = (...l) => (v) => (l.includes(v) ? v : bad());
const nul = (check) => (v) => (v === null ? null : check(v));
const shape = (spec) => (v) => {
  if (!isObj(v)) bad();
  const out = {};
  for (const [k, check] of Object.entries(spec)) out[k] = check(v[k]);
  return out;
};
const list = (check, max, min = 0) => (v) => (Array.isArray(v) && v.length <= max && v.length >= min ? v.map(check) : bad());

const time = int(0, 8640000000000000);
const jml = int(0, MAKS_BASIS);
const part = (v) => {
  if (!Array.isArray(v) || v.length !== 3) bad();
  return [str(20, 1)(v[0]), int(1, MAKS_ANGKA)(v[1]), int(0, MAKS_BASIS)(v[2])];
};
const parts = list(part, 12);
// base harus cocok dengan rinciannya
const cocok = (l) => {
  let n = 0n;
  for (const [, size, qty] of l.parts) { const k = BigInt(size) * BigInt(qty); if (k % 1000n) bad(); n += k / 1000n; }
  if (l.parts.length && n !== BigInt(l.base)) bad();
};
const lineShape = shape({ item: id, parts, base: jml, ket: str(200), aksi: oneOf('', 'jual', 'kembali', 'rusak'), kurang: jml, alasan: str(200),
  hitung: (v) => (v === undefined ? '' : idOr(v)) });
const unit = shape({ name: str(20, 1), size: int(1001, MAKS_ANGKA) });

const itemShape = shape({ id, code: str(40, 1), name: str(80, 1), cat: str(40), base: str(20, 1), whole: bool, units: list(unit, 3), min: jml, note: str(300), arch: bool });
function item(v) {
  const x = itemShape(v);
  const nama = [x.base, ...x.units.map((u) => u.name)].map(kunci);
  if (new Set(nama).size !== nama.length) bad();
  return x;
}
const paket = shape({ n: int(1, 1000), label: str(60), isi: list(shape({ item: id, parts, base: int(1, MAKS_BASIS) }), 50, 1) });
const batal = shape({ at: time, day, reason: str(200, 1) });
const docShape = shape({ id, no: int(1, 1e12), type: oneOf(...JENIS), day, at: time, note: str(300), place: id, to: idOr, mode: oneOf('', 'langsung', 'kirim'),
  due: dayOr, ref: idOr, lines: list(lineShape, 3000, 1), paket: nul(paket), void: nul(batal) });
function doc(v) {
  const d = docShape(v);
  d.lines.forEach(cocok);
  if (d.paket) { d.paket.isi.forEach(cocok); }
  const perluTujuan = d.type === 'pindah' || (d.type === 'lapor' && d.lines.some((l) => l.aksi === 'kembali'));
  if (perluTujuan && (!d.to || d.to === d.place)) bad();
  if (d.type === 'pindah' && !d.mode) bad();
  if (d.type === 'terima' && !d.ref) bad();
  if (d.type === 'lapor' && d.lines.some((l) => !l.aksi)) bad();
  if (d.type !== 'hitung' && d.type !== 'terima' && d.lines.some((l) => !l.base)) bad();
  return d;
}
const request = shape({ id, no: int(1, 1e12), day, at: time, from: id, to: id, note: str(300), lines: list(shape({ item: id, parts, base: int(1, MAKS_BASIS) }), 500, 1),
  status: oneOf('diminta', 'disetujui', 'ditolak'), reason: str(200), ship: idOr });
const draft = shape({ id, key: id, lines: list(shape({ item: id, text: str(200, 1), base: jml, mark: str(30, 1), reason: str(200) }), 3000),
  // alasan barang yang barisnya sedang keluar dari draf (angkanya dihapus atau belum terbaca)
  alasan: (v) => (v === undefined ? [] : list(shape({ item: id, reason: str(200) }), 3000)(v)) });
const place = shape({ id, name: str(60, 1), type: oneOf(...TIPE_LOKASI), arch: bool });

export const RECORDS = { places: place, items: item, docs: doc, requests: request, drafts: draft };
export const KV = {
  counter: int(0, 1e12),
  rev: int(0, 1e15),
  backup: shape({ at: time, counter: int(0, 1e12), isi: (v) => (v === undefined ? 0 : int(0, 1e12)(v)) }),
  tanda: list(str(140, 1), 100000), // pasangan barang|lokasi yang angkanya terpengaruh catatan rusak: "item|place|nomor terakhir"
  hilang: int(0, 1e12),
  kartu: str(300),
  mulai: bool,
  impor: str(80),
};
export function sah(store, v) {
  try { return RECORDS[store](v); } catch { return null; }
}

const NAMA = { places: 'lokasi', items: 'barang', docs: 'catatan', requests: 'permintaan', drafts: 'draf hitung' };

const rujukanSah = (hitung, d, l) => {
  const h = hitung.get(l.hitung);
  return !!h && h.place === d.place && h.lines.some((x) => x.item === l.item);
};

// Rujukan antar catatan harus utuh. Mengembalikan daftar yang menggantung (dan membuangnya dari data).
export function lepaskanYatim(data) {
  const keluar = [];
  const ambil = (store, ok) => { data[store] = data[store].filter((r) => ok(r) || !keluar.push({ store, row: r })); };
  const lokasi = new Set(data.places.map((p) => p.id));
  const barang = new Set(data.items.map((p) => p.id));
  const semuaBarang = (lines) => lines.every((l) => barang.has(l.item));
  ambil('docs', (d) => lokasi.has(d.place) && (!d.to || lokasi.has(d.to)) && semuaBarang(d.lines) && (!d.paket || semuaBarang(d.paket.isi)));
  const kirim = new Map(data.docs.filter((d) => d.type === 'pindah' && d.mode === 'kirim').map((d) => [d.id, d]));
  ambil('docs', (d) => d.type !== 'terima' || kirim.has(d.ref));
  ambil('requests', (r) => lokasi.has(r.from) && lokasi.has(r.to) && semuaBarang(r.lines));
  // rujukan ke hitung fisik yang hilang dilepas: tanpa hitungan itu, barang yang diterima memang harus masuk stok
  const hitung = new Map(data.docs.filter((d) => d.type === 'hitung' && !d.void).map((d) => [d.id, d]));
  data.docs = data.docs.map((d) => (d.type !== 'terima' || d.lines.every((l) => !l.hitung || rujukanSah(hitung, d, l)) ? d
    : { ...d, lines: d.lines.map((l) => (l.hitung && !rujukanSah(hitung, d, l) ? { ...l, hitung: '' } : l)) }));
  const doc = new Set(data.docs.map((d) => d.id));
  data.requests = data.requests.map((r) => (r.ship && !doc.has(r.ship) ? { ...r, ship: '', status: 'diminta' } : r));
  ambil('drafts', (d) => lokasi.has(d.id));
  data.drafts = data.drafts.map((d) => ({ ...d, lines: d.lines.filter((l) => barang.has(l.item)) }));
  return keluar;
}

// Pasangan barang|lokasi yang disebut catatan rusak, sebisanya dibaca.
export function tandaDari(rusak, data) {
  const out = new Set();
  const lokasi = data.places.map((p) => p.id);
  for (const { store, row } of rusak) {
    if (store !== 'docs' || !row) continue;
    const tempat = [row.place, row.to].filter((p) => lokasi.includes(p));
    const no = Number.isSafeInteger(row.no) && row.no > 0 ? row.no : 0; // hitung fisik sesudah nomor ini menghapus tandanya
    for (const l of Array.isArray(row.lines) ? row.lines : []) {
      for (const p of tempat.length ? tempat : lokasi) if (typeof l?.item === 'string') out.add(`${pasang(l.item, p)}|${no}`);
    }
  }
  return [...out];
}

// Periksa seluruh berkas. Satu saja yang salah, seluruhnya ditolak.
export function bacaCadangan(obj) {
  const gagal = (m) => ({ data: null, problem: m });
  if (!isObj(obj) || obj.app !== APP) return gagal('Ini bukan berkas cadangan Stok Gudang.');
  if (obj.v !== VERSI_CADANGAN) return gagal('Versi cadangan ini tidak dikenal aplikasi.');
  if (!isObj(obj.data) || !isObj(obj.data.kv)) return gagal('Isi cadangan tidak lengkap.');
  const data = { kv: {} };
  for (const store of STORES) {
    const rows = obj.data[store];
    if (!Array.isArray(rows)) return gagal(`Daftar ${NAMA[store]} tidak ada.`);
    if (rows.length > 200000) return gagal(`Daftar ${NAMA[store]} terlalu panjang.`);
    const seen = new Set();
    data[store] = [];
    for (let i = 0; i < rows.length; i += 1) {
      const row = sah(store, rows[i]);
      if (!row) return gagal(`Baris ${i + 1} di ${NAMA[store]} rusak.`);
      if (seen.has(row.id)) return gagal(`Ada ${NAMA[store]} kembar.`);
      seen.add(row.id);
      data[store].push(row);
    }
  }
  for (const [k, check] of Object.entries(KV)) {
    if (obj.data.kv[k] === undefined) continue;
    try { data.kv[k] = check(obj.data.kv[k]); } catch { return gagal(`Pengaturan ${k} rusak.`); }
  }
  const membawaRusak = Array.isArray(obj.rusak) && obj.rusak.length > 0;
  if (!data.places.length) {
    if (!membawaRusak) return gagal('Cadangan tidak punya satu lokasi pun.');
    data.places.push({ id: 'toko', name: 'Toko', type: 'toko', arch: false });
  }
  const kode = data.items.map((i) => kunci(i.code));
  if (new Set(kode).size !== kode.length) return gagal('Ada kode barang kembar.');
  if (lepaskanYatim(structuredClone(data)).length) return gagal('Ada catatan yang menunjuk barang atau lokasi yang tidak ada.');
  const nos = new Set(data.docs.map((d) => d.no));
  if (nos.size !== data.docs.length) return gagal('Ada nomor catatan kembar.');
  const terima = data.docs.filter((d) => d.type === 'terima' && !d.void);
  if (new Set(terima.map((d) => d.ref)).size !== terima.length) return gagal('Ada pengiriman yang diterima dua kali.');
  const byId = new Map(data.docs.map((d) => [d.id, d]));
  if (!(Array.isArray(obj.rusak) && obj.rusak.length)) {
    const hitung = new Map(data.docs.filter((d) => d.type === 'hitung' && !d.void).map((d) => [d.id, d]));
    if (terima.some((d) => d.lines.some((l) => l.hitung && !rujukanSah(hitung, d, l)))) return gagal('Ada penerimaan yang menunjuk hitung fisik yang tidak ada.');
  }
  for (const t of terima) {
    const k = byId.get(t.ref);
    if (k.void || t.place !== k.to || t.day < k.day || t.lines.length !== k.lines.length || t.lines.some((l, i) => l.item !== k.lines[i].item || l.base + l.kurang !== k.lines[i].base)) {
      return gagal('Ada penerimaan yang tidak cocok dengan pengirimannya.');
    }
  }
  // Berkas yang membawa catatan rusak bisa punya saldo timpang. Itu tidak boleh menghalangi pemulihan.
  const bolong = Array.isArray(obj.rusak) ? obj.rusak.filter((r) => isObj(r) && STORES.includes(r.store)) : [];
  if (bolong.length) {
    data.kv.hilang = (data.kv.hilang || 0) + bolong.length;
    data.kv.tanda = [...new Set([...(data.kv.tanda || []), ...tandaDari(bolong, data)])].slice(0, 100000);
  }
  if (!data.kv.hilang) {
    const buku = putar(data.docs, new Map(data.places.map((p) => [p.id, p])));
    for (const peta of [buku.riwayat, buku.hutang]) {
      for (const rows of peta.values()) if (rows.some((r) => r.bal < 0)) return gagal('Ada stok atau setoran yang hitungannya menjadi minus.');
    }
  }
  data.kv.counter = Math.max(data.kv.counter || 0, data.docs.reduce((m, d) => Math.max(m, d.no), 0), data.requests.reduce((m, d) => Math.max(m, d.no), 0));
  return { data, problem: '' };
}

// Pasangan yang masih perlu dicurigai: ditandai rusak dan belum dihitung fisik sesudahnya.
export function pasanganCuriga(tanda, docs) {
  const hitung = new Map();
  for (const d of docs) if (d.type === 'hitung' && !d.void) for (const k of sentuhan(d)) hitung.set(k, Math.max(hitung.get(k) || 0, d.no));
  const out = new Set();
  for (const t of tanda) {
    const i = t.lastIndexOf('|');
    const k = t.slice(0, i);
    if (!((hitung.get(k) || 0) > Number(t.slice(i + 1)))) out.add(k);
  }
  return out;
}

// Membaca CSV impor menjadi rencana. Tiap baris bermasalah disebut dengan nomor barisnya. Murni.
import { kunci, bacaTakaran, MENDUA } from './angka.js';
import { susunBarang, bacaAngkaAtauGabung } from './barang.js';
import { rapikan, uraiCsv, lepasJaga, MAKS_KOLOM } from './teks.js';
import { BATAS } from './skema.js';
import { KOLOM } from './ekspor.js';

// Batasnya mengikuti batas aplikasi, supaya ekspor stok sendiri selalu bisa diimpor lagi.
export const MAKS_BARIS_CSV = BATAS.barang * BATAS.lokasi;
// ekspor terburuk: semua teks sepanjang batasnya dengan huruf 4 byte, sekitar 2,7 KB per baris
export const MAKS_BERKAS_CSV = MAKS_BARIS_CSV * 2800;
const JENIS = { '': 'toko', toko: 'toko', gudang: 'gudang', titipan: 'titipan', 'gerai titipan': 'titipan', gerai: 'titipan' };
const ANGKA = ['isi 2', 'isi 3', 'isi 4', 'batas minimum', 'jumlah'];

// s: keadaan aplikasi sekarang. cara: '' (belum dipilih), 'ribuan', atau 'desimal'.
export function rencanaImpor(teks, s, cara = '') {
  const { rows, kutipTerbuka, henti } = uraiCsv(teks, MAKS_BARIS_CSV + 1);
  const gagal = (pesan) => ({ fatal: pesan });
  const kebanyakan = `Terlalu banyak baris (paling banyak ${MAKS_BARIS_CSV.toLocaleString('id')}). Pecah berkasnya.`;
  if (henti?.apa === 'baris') return gagal(kebanyakan);
  if (henti?.apa === 'kolom') return gagal(`Baris ${henti.no} punya lebih dari ${MAKS_KOLOM} kolom. Pastikan ini berkas daftar barang.`);
  if (henti) return gagal(henti.di ? `Tanda kutip yang dibuka di baris ${henti.no} sepertinya tidak ditutup. Perbaiki dulu berkasnya.` : `Isi satu kotak di baris ${henti.no} terlalu panjang. Pastikan ini berkas daftar barang.`);
  if (!rows.length) return gagal('Berkasnya kosong.');
  if (kutipTerbuka) return gagal(`Ada tanda kutip yang tidak ditutup, mulai baris ${kutipTerbuka}. Perbaiki dulu berkasnya.`);
  const judul = rows[0].sel.map((x) => kunci(x));
  for (const wajib of ['nama', 'satuan dasar']) if (!judul.includes(wajib)) return gagal(`Baris judul harus punya kolom "${wajib}". Unduh contoh berkas untuk melihat bentuknya.`);
  const kembar = judul.find((x, i) => x && judul.indexOf(x) !== i);
  if (kembar) return gagal(`Kolom "${kembar}" ada dua kali.`);
  if (rows.length - 1 > MAKS_BARIS_CSV) return gagal(kebanyakan);
  const peringatan = judul.filter((x) => x && !KOLOM.includes(x)).map((x) => `Kolom "${x}" tidak dikenal, isinya tidak dipakai.`);
  const data = rows.slice(1).map(({ no, sel }) => {
    const v = {};
    judul.forEach((k, i) => { v[k] = lepasJaga((sel[i] ?? '').trim()).trim(); });
    return { no, v, lebih: sel.slice(judul.length).some((x) => x.trim()) };
  });
  if (!cara) {
    for (const { no, v } of data) {
      const k = ANGKA.find((c) => v[c] && bacaTakaran(v[c]) === MENDUA);
      if (k) return { butuhCara: { no, kolom: k, teks: v[k] } };
    }
  }

  const kodeAda = new Map([...s.items.values()].map((i) => [kunci(i.code), i]));
  const namaAda = new Set([...s.items.values()].map((i) => kunci(i.name)));
  const lokasiAda = new Map([...s.places.values()].map((p) => [kunci(p.name), p]));
  const terpakai = (p) => s.docs.some((d) => d.place === p.id || d.to === p.id) || s.requests.some((r) => r.from === p.id || r.to === p.id);
  const bawaan = [...s.places.values()].find((p) => !p.arch && p.type === 'toko') || [...s.places.values()].find((p) => !p.arch);
  const items = new Map();
  const namaBerkas = new Map(); // nama -> apakah ada baris bernama itu tanpa kode (tanpa memindai semua barang tiap baris)
  const places = new Map();
  const galat = [];
  let sah = 0, tanpaLokasi = 0;
  for (const { no, v, lebih } of data) {
    try {
      const salah = (m) => { throw new Error(m); };
      if (lebih) salah('Kolomnya lebih banyak daripada baris judul. Cek tanda pemisah atau kutipnya.');
      const utuhTeks = kunci(v.utuh);
      if (!['', 'ya', 'tidak'].includes(utuhTeks)) salah('Kolom utuh diisi "ya", "tidak", atau kosong.');
      const kunciBaris = v.kode ? `k:${kunci(v.kode)}` : `n:${kunci(v.nama)}`;
      let x = items.get(kunciBaris);
      let baru = false;
      if (v.kode && kodeAda.has(kunci(v.kode))) salah(`Kode ${v.kode} sudah ada (${kodeAda.get(kunci(v.kode)).name}). Tidak ditimpa.`);
      if (!v.kode && namaAda.has(kunci(v.nama))) salah(`Barang "${v.nama}" sudah ada. Tidak ditimpa.`);
      if (!x) {
        if (namaBerkas.has(kunci(v.nama)) && (!v.kode || namaBerkas.get(kunci(v.nama)))) salah(`Nama "${v.nama}" sama dengan baris di atas, tapi kodenya hanya ditulis di salah satu. Samakan kodenya.`);
        x = { ...susunBarang({ code: v.kode, name: v.nama, cat: v.kategori, base: v['satuan dasar'], whole: utuhTeks === 'ya', min: v['batas minimum'], note: v.catatan,
          units: [2, 3, 4].map((i) => ({ name: v[`satuan ${i}`], size: v[`isi ${i}`] })) }, cara), stok: [] };
        baru = true;
      } else {
        const beda = (v.nama && kunci(v.nama) !== kunci(x.name)) || (v['satuan dasar'] && kunci(v['satuan dasar']) !== kunci(x.base))
          || (v.kategori && rapikan(v.kategori, 40) !== x.cat) || (utuhTeks && (utuhTeks === 'ya') !== x.whole)
          || (v.catatan && rapikan(v.catatan, 200) !== x.note) || (v['batas minimum'] && bacaAngkaAtauGabung(x, v['batas minimum'], cara) !== x.min)
          || [2, 3, 4].some((i) => v[`satuan ${i}`] && !x.units.some((u) => kunci(u.name) === kunci(v[`satuan ${i}`]) && u.size === bacaTakaran(v[`isi ${i}`], cara)));
        if (beda) salah(`Kode atau nama sama dengan baris di atas, tapi keterangan barangnya (nama, satuan, isi, minimum, atau lainnya) berbeda.`);
      }
      let stok = null, lokasiBaru = null;
      const n = v.jumlah ? bacaAngkaAtauGabung(x, v.jumlah, cara) : 0;
      if (v.lokasi || n) {
        const nama = rapikan(v.lokasi, 60) || (bawaan ? bawaan.name : 'Toko');
        if (!v.lokasi) tanpaLokasi += 1;
        const jenisTeks = kunci(v['jenis lokasi']);
        if (!Object.hasOwn(JENIS, jenisTeks)) salah('Jenis lokasi diisi toko, gudang, atau titipan.');
        const ada = lokasiAda.get(kunci(nama));
        const lain = places.get(kunci(nama));
        const type = jenisTeks ? JENIS[jenisTeks] : ada?.type || lain?.type || 'toko';
        if (ada?.arch) salah(`Lokasi ${ada.name} sudah diarsipkan.`);
        if (ada && ada.type !== type && terpakai(ada)) salah(`Lokasi ${ada.name} sudah dipakai sebagai ${ada.type}, bukan ${type}.`);
        if (lain && lain.type !== type) salah(`Lokasi ${nama} ditulis dengan dua jenis berbeda.`);
        lokasiBaru = { name: ada?.name || lain?.name || nama, type };
        if (x.stok.some((o) => kunci(o.lokasi) === kunci(nama))) salah(`Barang ini di ${nama} sudah ada di baris sebelumnya.`);
        stok = { lokasi: lokasiBaru.name, base: n };
      }
      if (baru) {
        if (items.size + s.items.size >= BATAS.barang) salah(`Melewati batas ${BATAS.barang} barang.`);
        items.set(kunciBaris, x);
        namaBerkas.set(kunci(x.name), namaBerkas.get(kunci(x.name)) || !x.code);
      }
      if (lokasiBaru) places.set(kunci(lokasiBaru.name), lokasiBaru);
      if (stok?.base) x.stok.push(stok);
      sah += 1;
    } catch (err) {
      galat.push({ no, pesan: err.message });
    }
  }
  const baruLokasi = [...places.values()].filter((p) => !lokasiAda.has(kunci(p.name))).length;
  if (s.places.size + baruLokasi > BATAS.lokasi) return gagal(`Berkas ini membuat lokasi melebihi ${BATAS.lokasi}.`);
  return { items: [...items.values()], places: [...places.values()], galat, peringatan, sah, total: data.length, tanpaLokasi, bawaan: bawaan?.name || 'Toko' };
}

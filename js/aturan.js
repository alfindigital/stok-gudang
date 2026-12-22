// Aturan pengisian formulir dan tampilan yang tidak butuh halaman. Murni.
import { urut, pasang } from './buku.js';

// Lokasi boleh terisi sendiri hanya kalau pilihannya cuma satu, dan tidak pernah gerai.
export const lokasiBawaan = (places) => (places.length === 1 && places[0].type !== 'titipan' ? places[0].id : '');
// Barang dari gerai hanya bisa kembali ke tempat milik sendiri.
export const lokasiKembali = (places) => places.filter((p) => !p.arch && p.type !== 'titipan');

// Isian tanggal dari halaman: { value, badInput }. Kosong tidak pernah berarti hari ini.
export function masalahTanggal({ value, badInput }, wajib) {
  if (badInput) return 'Tanggalnya belum lengkap atau tidak ada di kalender. Isi ulang.';
  if (wajib && !value) return 'Tanggal belum diisi.';
  return '';
}

// Hitung fisik terakhir di tujuan sesudah barang itu dikirim: barang kiriman bisa sudah ikut terhitung.
export function hitungUntukKiriman(docs, kirim, item) {
  // sehari dengan kiriman ikut ditanya walau dimasukkan lebih dulu: salah tanya tidak merugikan, salah diam menggandakan stok
  const calon = docs.filter((d) => d.type === 'hitung' && !d.void && d.place === kirim.to && d.day >= kirim.day && d.lines.some((l) => l.item === item)).sort(urut);
  return calon.at(-1) || null;
}
// Pasangan barang|lokasi yang benar-benar berubah stoknya (yang datang 0 atau sudah ikut hitung fisik tidak mengubah saldo).
export const pasanganBerubah = (doc, semua) => {
  if (doc.type !== 'terima') return semua;
  return new Set(doc.lines.filter((l) => l.base && !l.hitung).map((l) => pasang(l.item, doc.place)));
};

// Ketikan hitung yang tersisa: dipakai lagi hanya kalau barangnya belum bergerak dan drafnya masih seperti yang dilihat
// atau dikirim halaman ini (x.dari). Hitungan yang lebih baru dari tab lain selalu menang.
export const ketikanBerlaku = (x, mark, teksDraf = '') => (x && x.mark === mark && x.v.trim() !== teksDraf && x.dari?.includes(teksDraf) ? x.v : null);
export const tampilDiLokasi = (saldo, { lokasi, kosong, q }) => lokasi === 'semua' || saldo !== 0 || kosong || !!q.trim();

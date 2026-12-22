// Jumlah disimpan sebagai bilangan bulat seperseribu satuan dasar. Isian tidak sah jadi galat, tidak pernah 0.
export class Ditolak extends Error {}
export const tolak = (pesan) => { throw new Ditolak(pesan); };

export const MAKS_ANGKA = 10_000_000_000; // seperseribu: 10 juta satuan per angka yang diketik
export const MAKS_BASIS = 1_000_000_000_000; // 1 miliar satuan dasar
export const MENDUA = 'mendua';
const POLA_MENDUA = /^[1-9]\d{0,2}[.,]\d{3}$/;

// "0,15" -> 150. "1.500" bisa 1500 atau 1,5, jadi MENDUA kecuali sudah dipilih caranya (impor).
export function bacaTakaran(teks, cara, maks = MAKS_ANGKA) {
  let s = String(teks ?? '').trim();
  if (POLA_MENDUA.test(s)) {
    if (cara === 'ribuan') s = s.replace(/[.,]/, '');
    else if (cara === 'desimal') s = '0' + s;
    else return MENDUA;
  }
  if (/^[1-9]\d{0,2}(\.\d{3})+,\d{1,3}$/.test(s)) s = s.replace(/\./g, '');
  const m = /^(\d{1,10})(?:[.,](\d{1,3}))?$/.exec(s);
  if (!m) return null;
  const n = Number(m[1]) * 1000 + Number((m[2] || '').padEnd(3, '0'));
  return n <= maks ? n : null;
}

const kelompok = (s) => String(s).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
export function tulisAngka(milli) {
  const a = Math.abs(milli);
  const sisa = String(a % 1000).padStart(3, '0').replace(/0+$/, '');
  return (milli < 0 ? '-' : '') + kelompok(Math.floor(a / 1000)) + (sisa ? `,${sisa}` : '');
}
// Untuk kotak isian dan CSV: tanpa titik ribuan dan tidak pernah terbaca mendua.
export function isiAngka(milli) {
  const sisa = String(milli % 1000).padStart(3, '0').replace(/0+$/, '');
  if (!sisa) return String(Math.floor(milli / 1000));
  const s = `${Math.floor(milli / 1000)},${sisa}`;
  return POLA_MENDUA.test(s) ? '0' + s : s;
}

export const kunci = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().toLocaleLowerCase('id');
export const daftarSatuan = (item) => [{ name: item.base, size: 1000 }, ...item.units];
export const cariSatuan = (item, nama) => daftarSatuan(item).find((u) => kunci(u.name) === kunci(nama));

// Hasil satuan dasar dari [[satuan, isi, jumlah]]. Yang tidak pas seperseribu ditolak, tidak dibulatkan.
export function hitungBasis(item, parts) {
  let total = 0n;
  for (const [, size, qty] of parts) {
    const kali = BigInt(size) * BigInt(qty);
    if (kali % 1000n) tolak(`${item.name}: hasilnya tidak pas sampai seperseribu ${item.base}. Ubah jumlahnya.`);
    total += kali / 1000n;
  }
  if (total > BigInt(MAKS_BASIS)) tolak(`${item.name}: jumlahnya terlalu besar.`);
  const n = Number(total);
  if (item.whole && n % 1000) tolak(`${item.name} dihitung utuh per ${item.base}, tidak bisa pecahan.`);
  return n;
}

export const saranMendua = (teks) => `"${teks}" bisa dibaca dua cara. Tulis ${teks.replace(/[.,]/, '')} atau ${isiAngka(bacaTakaran(teks, 'desimal'))}.`;

// "3 sak + 12 kg", "3 sak 12 kg", atau "12" (satuan dasar). Mengembalikan { parts, base }.
export function bacaJumlah(item, teks, { nolBoleh = false } = {}) {
  let s = kunci(teks);
  const contoh = item.units.length ? `"3 ${item.units[0].name} + 2 ${item.base}"` : `"12" atau "12 ${item.base}"`;
  if (!s) tolak(`${item.name}: jumlahnya belum diisi.`);
  const satuan = daftarSatuan(item).map((u) => ({ ...u, k: kunci(u.name) })).sort((a, b) => b.k.length - a.k.length);
  const parts = [];
  while (s) {
    const m = /^(\d[\d.,]*)\s*/.exec(s);
    if (!m) tolak(`${item.name}: "${teks}" tidak terbaca. Contoh: ${contoh}.`);
    const qty = bacaTakaran(m[1]);
    if (qty === MENDUA) tolak(`${item.name}: ${saranMendua(m[1])}`);
    if (qty === null) tolak(`${item.name}: "${m[1]}" bukan angka yang bisa dipakai.`);
    s = s.slice(m[0].length);
    const u = satuan.find((x) => s.startsWith(x.k) && /^($|\s|\+)/.test(s.slice(x.k.length)));
    if (u) s = s.slice(u.k.length).trim();
    else if (s || parts.length) tolak(`${item.name}: satuan di "${teks}" tidak dikenal. Satuannya: ${daftarSatuan(item).map((x) => x.name).join(', ')}.`);
    if (s.startsWith('+')) { s = s.slice(1).trim(); if (!s) tolak(`${item.name}: ada tanda + tanpa angka sesudahnya.`); }
    parts.push(u ? [u.name, u.size, qty] : [item.base, 1000, qty]);
  }
  const base = hitungBasis(item, parts);
  if (!base && !nolBoleh) tolak(`${item.name}: jumlahnya harus lebih dari 0.`);
  return { parts, base };
}

export const tulisDasar = (item, n) => `${tulisAngka(n)} ${item.base}`;
// Tampilan campuran: 492 kg dengan sak 40 kg -> "12 sak 12 kg".
export function campuran(item, n) {
  let sisa = Math.abs(n);
  const out = [];
  for (const u of [...item.units].sort((a, b) => b.size - a.size)) {
    // hanya kelipatan utuh satuan itu
    const k = Math.floor(sisa / u.size);
    if (k) { out.push(`${tulisAngka(k * 1000)} ${u.name}`); sisa -= k * u.size; }
  }
  if (sisa || !out.length) out.push(`${tulisAngka(sisa)} ${item.base}`);
  return (n < 0 ? '-' : '') + out.join(' ');
}
export const lengkap = (item, n) => {
  const c = campuran(item, n);
  const d = tulisDasar(item, n);
  return c === d ? d : `${c} (${d})`;
};
// Isian yang menghasilkan n lagi dengan isi satuan sekarang.
export const isiJumlah = (parts) => parts.map(([u, , q]) => `${isiAngka(q)} ${u}`).join(' + ');
export const tulisParts = (parts) => parts.map(([u, , q]) => `${tulisAngka(q)} ${u}`).join(' + ');
// Mengisi ulang kotak dari catatan lama: satuan asli dipakai hanya kalau nama dan isinya masih sama,
// kalau tidak, satuan dasar yang tercatat. Jadi "5 sak" lama tidak pernah dibaca dengan isi sak yang baru.
export function isiUlang(item, parts, base) {
  const sama = parts.length && parts.every(([u, size]) => cariSatuan(item, u)?.size === size);
  return sama ? isiJumlah(parts) : `${isiAngka(base)} ${item.base}`;
}

// Teks bersama: CSV aman, pembacaan CSV, nama berkas. Murni.
export const utuh = (s) => String(s).replace(/[\uD800-\uDFFF]/gu, '');
export const potong = (s, n) => Array.from(String(s)).slice(0, n).join('');
export const rapikan = (s, n = 200) => potong(utuh(s ?? '').replace(/\s+/g, ' ').trim(), n).trim();

// Teks yang bisa dibaca spreadsheet sebagai rumus diberi kutip tunggal. Angka asli dibiarkan.
export function selCsv(v) {
  if (typeof v === 'number') return String(v);
  let s = String(v ?? '');
  if (/^'*(\s*[=+\-@]|[\t\r\n])/.test(s)) s = "'" + s;
  // Excel berbahasa Indonesia memisah kolom di titik koma, jadi awal potongannya ikut dijaga.
  s = s.replace(/[;\t\r\n](?=[\s"]*[=+\-@])/g, "$&'");
  return /[",;\r\n\t]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
// Kebalikan penjagaan di atas, supaya ekspor lalu impor tidak mengubah teks.
export const lepasJaga = (s) => s.replace(/^'(?='*(\s*[=+\-@]|[\t\r\n]))/, '').replace(/([;\t\r\n])'(?=[\s"]*[=+\-@])/g, '$1');
export const csv = (rows) => '\uFEFF' + rows.map((r) => r.map(selCsv).join(',')).join('\r\n') + '\r\n';

// UTF-8 (dengan atau tanpa BOM), atau windows-1252 kalau bukan UTF-8 yang sah.
export function bacaHuruf(bytes) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('windows-1252').decode(bytes); }
}
// Koma atau titik koma (ditebak dari baris judul), kutip ganda, baris baru di dalam kutip.
// Mengembalikan [{ no, sel }] dengan no = nomor baris di berkas tempat catatan itu mulai.
// Berhenti di awal kalau bentuknya tidak wajar, supaya berkas yang salah tidak membekukan halaman.
export const MAKS_KOLOM = 100;
export const MAKS_SEL = 10000;
export function uraiCsv(teks, maksBaris = Infinity) {
  const s = teks.replace(/^\uFEFF/, '');
  let koma = 0, titik = 0, kutip = false;
  for (const c of s.slice(0, MAKS_KOLOM * MAKS_SEL)) {
    if (c === '"') kutip = !kutip;
    else if (!kutip && (c === '\n' || c === '\r')) break;
    else if (!kutip && c === ',') koma += 1;
    else if (!kutip && c === ';') titik += 1;
  }
  const pisah = titik > koma ? ';' : ',';
  const out = [];
  let sel = [], isi = '', di = false, baris = 1, mulai = 1;
  const tutup = () => {
    sel.push(isi);
    if (sel.some((x) => x.trim() !== '')) out.push({ no: mulai, sel });
    sel = []; isi = '';
  };
  for (let i = 0; i < s.length; i += 1) {
    const c = s[i];
    if (isi.length > MAKS_SEL) return { rows: [], kutipTerbuka: 0, henti: { apa: 'sel', no: mulai, di } };
    if (sel.length >= MAKS_KOLOM) return { rows: [], kutipTerbuka: 0, henti: { apa: 'kolom', no: mulai } };
    if (out.length > maksBaris) return { rows: [], kutipTerbuka: 0, henti: { apa: 'baris', no: mulai } };
    if (di) {
      if (c === '"' && s[i + 1] === '"') { isi += '"'; i += 1; } else if (c === '"') di = false;
      else { if (c === '\n' || (c === '\r' && s[i + 1] !== '\n')) baris += 1; isi += c; }
    } else if (c === '"' && isi === '') di = true;
    else if (c === pisah) { sel.push(isi); isi = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i += 1;
      tutup(); baris += 1; mulai = baris;
    } else isi += c;
  }
  const terbuka = di ? mulai : 0;
  if (isi !== '' || sel.length) tutup();
  return { rows: out, kutipTerbuka: terbuka };
}
export const namaBerkas = (awal, hari, akhiran) => `stok-gudang-${awal}-${hari}.${akhiran}`;

// Mengurai pesan "minta barang" jadi draf. Tidak menebak: yang tidak pasti dibiarkan untuk dipilih pengguna. Murni.
import { kunci, bacaJumlah } from './angka.js';

const kata = (s) => kunci(s).split(/[^\p{L}\p{N}.,]+/u).map((x) => x.replace(/^[.,]+|[.,]+$/g, '')).filter(Boolean);
export function bersihkanBaris(baris) {
  return baris
    .replace(/^\s*\[[^\]]*\]\s*[^:]{0,40}:\s*/, '') // cap waktu salinan WhatsApp
    .replace(/^\s*\/?minta(@\w+)?\b\s*:?/i, '')
    .replace(/^\s*(?:[-*•]|\d{1,2}[.)](?=\s))\s*/, '')
    .replace(/[,;.]+\s*$/, '')
    .trim();
}
const persis = (items, nama) => items.filter((it) => kunci(it.name) === kunci(nama) || kunci(it.code) === kunci(nama));
const sebagian = (items, nama) => {
  const k = kata(nama);
  if (!k.length) return [];
  return items.filter((it) => { const ada = new Set(kata(it.name)); return k.every((w) => ada.has(w)); });
};
const muat = (it, teks) => { try { bacaJumlah(it, teks); return true; } catch { return false; } };

// Semua cara memotong baris jadi nama + jumlah (jumlah di belakang atau di depan).
function potongan(teks) {
  const out = [];
  const t = teks.split(/\s+/);
  for (let i = 1; i < t.length; i += 1) {
    const depan = t.slice(0, i).join(' ');
    const belakang = t.slice(i).join(' ');
    if (/^\d/.test(belakang)) out.push({ nama: depan, jumlah: belakang });
    if (/^\d/.test(depan)) out.push({ nama: belakang, jumlah: depan });
  }
  return out;
}

function satuBaris(teks, items) {
  const hasil = (item, jumlah, calon = [], catatan = '') => ({ asli: teks, item, jumlah, calon, catatan });
  // 1. Seluruh baris adalah nama barang: angkanya bagian dari nama.
  const utuhPersis = persis(items, teks);
  if (utuhPersis.length === 1) return hasil(utuhPersis[0].id, '', [utuhPersis[0].id], 'Jumlahnya belum ditulis.');
  const cara = potongan(teks);
  // 2. Nama persis + jumlah yang cocok dengan satuan barang itu. Nama terpanjang menang.
  const pasti = cara.flatMap((c) => persis(items, c.nama).filter((it) => muat(it, c.jumlah)).map((it) => ({ ...c, it })))
    .sort((a, b) => b.nama.length - a.nama.length);
  const utuhSebagian = sebagian(items, teks);
  if (pasti.length && !utuhSebagian.length) {
    const sama = pasti.filter((p) => p.nama === pasti[0].nama);
    if (sama.length === 1) return hasil(sama[0].it.id, sama[0].jumlah, [sama[0].it.id], /^[\d.,]+$/.test(sama[0].jumlah) ? `Tanpa satuan, dibaca ${sama[0].it.base}. Periksa.` : '');
    return hasil('', sama[0].jumlah, sama.map((p) => p.it.id), 'Cocok lebih dari satu barang. Pilih.');
  }
  // 3. Sebagian nama.
  const kira = cara.flatMap((c) => sebagian(items, c.nama).filter((it) => muat(it, c.jumlah)).map((it) => ({ ...c, it })))
    .sort((a, b) => b.nama.length - a.nama.length);
  if (utuhSebagian.length) {
    const calon = [...new Set([...utuhSebagian, ...pasti.map((p) => p.it), ...kira.map((p) => p.it)].map((i) => i.id))];
    return hasil('', '', calon, 'Angkanya bisa bagian nama atau jumlah. Pilih barang dan isi jumlahnya.');
  }
  if (kira.length) {
    const sama = kira.filter((p) => p.nama === kira[0].nama);
    const calon = [...new Set(sama.map((p) => p.it.id))];
    return hasil(calon.length === 1 ? calon[0] : '', sama[0].jumlah, calon, calon.length === 1 ? 'Nama tidak persis. Periksa barangnya.' : 'Cocok lebih dari satu barang. Pilih.');
  }
  // 4. Tidak dikenal, atau satuannya tidak cocok.
  const m = /^(.*?)\s+(\d[\d.,]*\s*[^\d\s+]*(?:\s*\+\s*\d[\d.,]*\s*[^\d\s+]*)*)$/.exec(teks);
  const nama = m ? m[1] : teks;
  const calon = [...persis(items, nama), ...sebagian(items, nama)].map((i) => i.id);
  const unik = [...new Set(calon)];
  if (unik.length) return hasil('', m ? m[2] : '', unik, 'Satuannya tidak dikenal untuk barang ini. Pilih barang dan betulkan jumlahnya.');
  return hasil('', m ? m[2] : '', [], 'Barang tidak dikenal. Pilih sendiri.');
}

export function uraiTempel(teks, items) {
  const aktif = items.filter((i) => !i.arch);
  return String(teks).split(/\r?\n/).map(bersihkanBaris).filter(Boolean).slice(0, 200).map((b) => satuBaris(b, aktif));
}

// Memeriksa isian barang. Dipakai formulir barang dan impor, supaya aturannya satu.
import { tolak, bacaTakaran, bacaJumlah, kunci, saranMendua, MENDUA, MAKS_BASIS } from './angka.js';
import { rapikan } from './teks.js';

const namaSatuan = (nm) => {
  if (/[+]|^\d/.test(nm)) tolak(`Nama satuan "${nm}" tidak boleh diawali angka atau memakai tanda +.`);
  return nm;
};

// cara: untuk impor, arti "1.500" ('ribuan' atau 'desimal').
export function susunBarang(f, cara) {
  const name = rapikan(f.name, 80) || tolak('Nama barang harus diisi.');
  const base = namaSatuan(rapikan(f.base, 20) || tolak('Satuan dasar harus diisi, misalnya kg, meter, atau buah.'));
  const whole = !!f.whole;
  const units = [];
  for (const u of f.units || []) {
    const nm = rapikan(u.name, 20);
    const isi = String(u.size ?? '').trim();
    if (!nm && !isi) continue;
    if (!nm || !isi) tolak('Satuan lain harus diisi nama dan isinya, atau dikosongkan keduanya.');
    namaSatuan(nm);
    const size = bacaTakaran(isi, cara);
    if (size === MENDUA) tolak(`Isi ${nm}: ${saranMendua(isi)}`);
    if (size === null || size <= 1000) tolak(`Isi 1 ${nm} harus angka lebih dari 1 ${base}.`);
    if (whole && size % 1000) tolak(`Barang utuh: isi 1 ${nm} harus bilangan bulat.`);
    units.push({ name: nm, size });
  }
  if (units.length > 3) tolak('Paling banyak 3 satuan lain.');
  if (new Set([base, ...units.map((u) => u.name)].map(kunci)).size !== units.length + 1) tolak('Nama satuan tidak boleh sama.');
  const x = { code: rapikan(f.code, 40), name, cat: rapikan(f.cat, 40), base, whole, units, min: 0, note: rapikan(f.note, 200) };
  const min = String(f.min ?? '').trim();
  if (min) x.min = bacaAngkaAtauGabung(x, min, cara);
  return x;
}

// Satu angka (boleh memakai pilihan cara) atau gabungan satuan.
export function bacaAngkaAtauGabung(item, teks, cara) {
  if (/^\d[\d.,]*$/.test(teks)) {
    const n = bacaTakaran(teks, cara, MAKS_BASIS);
    if (n === MENDUA) tolak(saranMendua(teks));
    if (n === null) tolak(`"${teks}" bukan angka yang bisa dipakai.`);
    if (item.whole && n % 1000) tolak(`${item.name} dihitung utuh, tidak bisa pecahan.`);
    return n;
  }
  return bacaJumlah(item, teks, { nolBoleh: true }).base;
}

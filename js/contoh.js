// Data contoh, semuanya karangan. Diisi lewat operasi biasa ke basis data terpisah.
import { geserHari } from './tanggal.js';

export async function isiContoh(repo) {
  await repo.hapusSemua();
  const hari = repo.hariIni();
  const gudang = await repo.simpanLokasi({ name: 'Gudang belakang', type: 'gudang' });
  const gerai = await repo.simpanLokasi({ name: 'Warung Bu Contoh', type: 'titipan' });
  const barang = (f) => repo.simpanBarang({ units: [], ...f });
  const semen = await barang({ code: 'SMN40', name: 'Semen abu 40 kg', cat: 'Bahan', base: 'kg', units: [{ name: 'sak', size: '40' }], min: '10 sak' });
  const paku = await barang({ code: 'PK5', name: 'Paku 5 cm', cat: 'Bahan', base: 'kg', units: [{ name: 'dus', size: '25' }], min: '1 dus' });
  const kabel = await barang({ code: 'KBL', name: 'Kabel listrik 2x1,5', cat: 'Listrik', base: 'meter', units: [{ name: 'rol', size: '50' }] });
  const cat = await barang({ code: 'CAT5', name: 'Cat tembok putih 5 kg', cat: 'Cat', base: 'kaleng', whole: true, units: [{ name: 'dus', size: '4' }], min: '8' });
  let n = 0;
  const catat = (type, place, lines, extra = {}) => repo.catat({ key: `contoh-${(n += 1)}`, type, place, lines: lines.map(([b, text, lain]) => ({ item: b.id, text, ...lain })), day: geserHari(hari, extra.mundur || 0), ...extra });
  await catat('awal', gudang.id, [[semen, '60 sak'], [paku, '4 dus'], [kabel, '6 rol'], [cat, '10 dus']], { mundur: -12 });
  await catat('pindah', gudang.id, [[semen, '15 sak'], [paku, '2 dus'], [cat, '12'], [kabel, '2 rol']], { mundur: -10, to: 'toko', mode: 'langsung' });
  await catat('keluar', 'toko', [[semen, '7 sak + 15 kg'], [paku, '8 kg'], [cat, '7'], [kabel, '23 meter']], { mundur: -6 });
  await catat('pindah', gudang.id, [[cat, '3 dus']], { mundur: -5, to: gerai.id, mode: 'langsung', due: geserHari(hari, -1) });
  await catat('lapor', gerai.id, [[cat, '5', { aksi: 'jual' }], [cat, '1', { aksi: 'rusak' }]], { mundur: -2 });
  await repo.setor({ key: 'contoh-setor', day: hari, place: gerai.id, lines: [{ item: cat.id, text: '3' }] });
  await catat('pindah', gudang.id, [[semen, '10 sak']], { mundur: -1, to: 'toko', mode: 'kirim' });
  await repo.minta({ key: 'contoh-minta', from: 'toko', to: gudang.id, lines: [{ item: paku.id, text: '1 dus' }] });
}

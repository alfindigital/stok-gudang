import assert from 'node:assert/strict';
import { createRepo } from '../js/repo.js';
import { memDb } from './memdb.js';

export const jam = (hari) => new Date(`${hari}T12:00:00`).getTime();
export const t = (n) => `2026-03-${String(n).padStart(2, '0')}`;

export async function siapkan(db = memDb(), mulai = t(20)) {
  let sekarang = jam(mulai);
  let n = 0;
  const repo = createRepo({ db, now: () => sekarang, newId: () => `id${(n += 1)}x${Math.random().toString(36).slice(2, 8)}` });
  await repo.mulai();
  // tes yang tidak mempersoalkan tanggal memakai hari ini; day: '' atau day: undefined tetap diteruskan apa adanya
  for (const nama of ['catat', 'terima', 'setor']) {
    const asli = repo[nama];
    repo[nama] = (f) => asli({ day: repo.hariIni(), ...f });
  }
  let k = 0;
  const kunci = () => `k${(k += 1)}-${Math.random().toString(36).slice(2, 10)}`;
  const x = {
    db, repo, kunci,
    keHari: (h) => { sekarang = jam(h); },
    barang: (f) => repo.simpanBarang({ base: 'kg', units: [], ...f }),
    lokasi: (name, type = 'gudang') => repo.simpanLokasi({ name, type }),
    catat: async (type, lines, extra = {}) => (await repo.catat({ key: kunci(), type, place: 'toko', lines: lines.map(([item, text, more]) => ({ item: item.id, text, ...more })), ...extra })).doc,
    saldo: async (item, place = 'toko') => (await repo.muat()).buku.saldo.get(`${item.id}|${place.id || place}`) || 0,
    s: () => repo.muat(),
  };
  return x;
}
export const ditolak = (p, pola) => assert.rejects(p, (e) => { assert.match(e.message, pola); return true; });

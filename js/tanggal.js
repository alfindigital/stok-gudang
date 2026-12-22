// Tanggal setempat berbentuk YYYY-MM-DD. Tidak ada jam di catatan stok.
const p = (n) => String(n).padStart(2, '0');
export const hariDari = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
export function hariSah(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const x = new Date(Date.UTC(y, m - 1, d));
  return y >= 2000 && y <= 2200 && x.getUTCMonth() === m - 1 && x.getUTCDate() === d;
}
const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
export const tulisHari = (s) => (hariSah(s) ? `${Number(s.slice(8))} ${BULAN[Number(s.slice(5, 7)) - 1]} ${s.slice(0, 4)}` : '');
export const geserHari = (s, n) => { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };

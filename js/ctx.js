// Keadaan aplikasi: penyimpanan aktif (asli atau contoh), isian yang belum disimpan, tema.
import { openDb, deleteDb } from './db.js';
import { createRepo, idBaru } from './repo.js';
import { isiContoh } from './contoh.js';
import { Ditolak } from './angka.js';
import { beriTahu } from './ui.js';

export const DB_ASLI = 'stokgudang';
export const DB_CONTOH = 'stokgudang-contoh';
const MODE = 'stokgudang:mode';
const TEMA = 'stokgudang:tema';
const FORM = 'stokgudang:isian';

const ambil = (box, k) => { try { return box().getItem(k); } catch { return null; } };
const taruh = (box, k, v) => { try { if (v) box().setItem(k, v); else box().removeItem(k); } catch { /* bukan data penting */ } };
const lokal = () => localStorage;
const sesiTab = () => sessionStorage;

export const hooks = { render: async () => {}, kabar() {}, lain() {} };
const saluran = 'BroadcastChannel' in self ? new BroadcastChannel('stokgudang') : null;
export const app = { db: null, repo: null, contoh: false, persisted: false };

// ---------- isian yang belum disimpan ----------
// Bertahan saat pindah menu, saat tab lain berubah, dan saat halaman dimuat ulang (selama tab ini terbuka).
let isian = {};
const kunciForm = () => FORM + (app.contoh ? ':contoh' : '');
export const simpanIsian = () => taruh(sesiTab, kunciForm(), Object.keys(isian).length ? JSON.stringify(isian) : '');
export function draf(nama, awal) {
  if (!isian[nama] && awal) isian[nama] = awal();
  return isian[nama];
}
export const gantiDraf = (nama, isi) => { isian[nama] = isi; simpanIsian(); return isi; };
export const buangDraf = (nama) => { delete isian[nama]; simpanIsian(); };
// ketikan hitung fisik yang belum masuk draf (js/view-hitung.js)
export const kunciKetikan = () => `stokgudang:ketikan${app.contoh ? ':contoh' : ''}`;
// Semua data diganti: isian lama tidak boleh menempel ke data yang baru.
export function buangSemuaIsian() {
  isian = {};
  simpanIsian();
  taruh(lokal, kunciKetikan(), '');
}
export const semuaDraf = () => Object.entries(isian);
export { idBaru };

export async function buka() {
  app.contoh = ambil(lokal, MODE) === 'contoh';
  const nama = app.contoh ? DB_CONTOH : DB_ASLI;
  app.db?.close();
  app.db = await openDb(nama);
  app.repo = createRepo({ db: app.db, onChange: () => saluran?.postMessage({ db: nama }) });
  await app.repo.mulai();
  try { isian = JSON.parse(ambil(sesiTab, kunciForm()) || '{}'); } catch { isian = {}; }
}

saluran?.addEventListener('message', (e) => {
  if (e.data?.mode) hooks.lain('mode');
  else if (e.data?.db === (app.contoh ? DB_CONTOH : DB_ASLI)) hooks.lain('data');
});

const bersihContoh = () => { taruh(sesiTab, `${FORM}:contoh`, ''); taruh(lokal, 'stokgudang:ketikan:contoh', ''); };
export async function mulaiContoh() {
  const db = await openDb(DB_CONTOH);
  try { await isiContoh(createRepo({ db })); } finally { db.close(); }
  bersihContoh();
  taruh(lokal, MODE, 'contoh');
  await buka();
  saluran?.postMessage({ mode: true });
}
export async function tutupContoh() {
  bersihContoh();
  taruh(lokal, MODE, '');
  await buka();
  saluran?.postMessage({ mode: true });
  await deleteDb(DB_CONTOH);
}

export const GAGAL_SIMPAN = 'GAGAL DISIMPAN. Penyimpanan browser mungkin penuh atau diblokir. Langkah terakhir TIDAK masuk, isianmu tetap ada. Kosongkan ruang, unduh cadangan, lalu coba lagi.';
export function jelaskan(err) {
  if (err instanceof Ditolak) return err.message;
  console.warn(err);
  return GAGAL_SIMPAN;
}
// Jalankan satu aksi. Gagal selalu diberitahukan, tidak pernah diam.
export async function aksi(fn) {
  try {
    await fn();
    return true;
  } catch (err) {
    const pesan = jelaskan(err);
    if (!(err instanceof Ditolak)) beriTahu('Belum tersimpan', pesan);
    else beriTahu('Belum bisa', pesan);
    return false;
  }
}
// Untuk dialog: galat penyimpanan diubah jadi kalimat yang jelas.
export async function dalamDialog(fn) {
  try { return await fn(); } catch (err) { throw new Error(jelaskan(err)); }
}

export const tema = {
  get: () => ambil(lokal, TEMA) || '',
  set(v) { taruh(lokal, TEMA, v); this.apply(); },
  apply() {
    const v = this.get();
    if (v === 'terang' || v === 'gelap') document.documentElement.dataset.theme = v;
    else delete document.documentElement.dataset.theme;
  },
};
export const pergi = (hash) => { if (location.hash === hash) hooks.render(); else location.hash = hash; };

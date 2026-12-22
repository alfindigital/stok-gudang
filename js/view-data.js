// Data: lokasi, cadangan, CSV, impor, tampilan, contoh, hapus.
import { h, button, link, hint, note, peringatan, actions, section, judul, field, teks, pilih, radio, dialog, table, unduh } from './ui.js';
import { app, aksi, dalamDialog, hooks, tema, draf, buangDraf, buangSemuaIsian, idBaru, mulaiContoh } from './ctx.js';
import { bacaCadangan, BATAS } from './skema.js';
import { csvStok, csvCatatan, csvKartu, csvJalan, csvContoh, TIPE } from './ekspor.js';
import { rencanaImpor, MAKS_BERKAS_CSV } from './impor.js';
import { bacaHuruf, namaBerkas } from './teks.js';
import { campuran, tulisAngka, tolak } from './angka.js';
import { tulisHari, hariDari } from './tanggal.js';
import { peringatanBatas } from './view-stok.js';

const MAKS_BERKAS = 100 * 1024 * 1024;
const impor = { teks: '', nama: '', cara: '', key: '', sibuk: '', hasil: null, rev: -1 };
// beri kesempatan halaman menampilkan tanda sedang bekerja sebelum pekerjaan berat
const jeda = () => new Promise((r) => { setTimeout(r, 60); });
async function susunRencana() {
  impor.sibuk = 'Sedang memeriksa berkas. Berkas besar bisa butuh beberapa detik.';
  await hooks.render();
  await jeda();
  const s = await app.repo.muat();
  impor.hasil = rencanaImpor(impor.teks, s, impor.cara);
  impor.rev = s.rev;
  impor.sibuk = '';
  await hooks.render();
}
const namaRusak = { places: 'lokasi', items: 'barang', docs: 'catatan', requests: 'permintaan', drafts: 'draf hitung', kv: 'pengaturan' };

export async function unduhCadangan() {
  const file = await app.repo.cadangan();
  unduh(namaBerkas('cadangan', app.repo.hariIni(), 'json'), JSON.stringify(file), 'application/json');
  if (!app.contoh) await app.repo.tandaiCadangan(file.data);
}

async function pulihkan(berkas) {
  let obj = null;
  try {
    if (berkas.size <= MAKS_BERKAS) obj = JSON.parse(await berkas.text());
  } catch { /* ditangani di bawah */ }
  const { data, problem } = bacaCadangan(obj);
  if (problem) { dialog('Cadangan ditolak', h('p', {}, `${problem} Datamu tidak diubah sama sekali.`), [], 'Mengerti'); return; }
  const rusak = Array.isArray(obj.rusak) ? obj.rusak.length : 0;
  dialog('Ganti SEMUA data?', h('div', {},
    h('p', {}, `Cadangan ini berisi ${data.items.length} barang, ${data.places.length} lokasi, ${data.docs.length} catatan. Dibuat ${tulisHari(hariDari(Number(obj.made) || 0))}.`),
    h('p', { class: 'problem' }, 'Semua data yang sekarang ada di browser ini akan diganti, bukan digabung.'),
    rusak ? h('p', { class: 'note' }, `Berkas ini membawa ${rusak} catatan rusak yang tidak ikut dipulihkan. Stok yang terpengaruh akan ditandai "perlu hitung fisik".`) : null,
    actions(button('Unduh dulu cadangan data sekarang', () => aksi(unduhCadangan)))),
  [['Ganti semua', () => dalamDialog(async () => { await app.repo.pulihkan(obj); buangSemuaIsian(); hooks.kabar('Data dipulihkan.'); await hooks.render(); }), 'btn--danger']]);
}

function pilihBerkas(id, label, accept, fn) {
  const input = h('input', { id, type: 'file', accept });
  input.addEventListener('change', () => { const f = input.files[0]; input.value = ''; if (f) aksi(() => fn(f)); });
  return field(label, input);
}

function formLokasi(p) {
  const f = { name: p?.name || '', type: p?.type || 'gudang' };
  dialog(p ? 'Ubah lokasi' : 'Lokasi baru', h('div', {},
    field('Nama lokasi', teks('lok-nama', f, 'name', { maxlength: '60' })),
    field('Jenis', pilih('lok-jenis', f, 'type', [['toko', 'Toko'], ['gudang', 'Gudang'], ['titipan', 'Gerai titipan (tempat orang lain memajang barang kita)']]))),
  [['Simpan lokasi', () => dalamDialog(async () => { await app.repo.simpanLokasi({ id: p?.id, ...f }); await hooks.render(); })]]);
}

function pratinjauImpor(s) {
  if (impor.sibuk) return h('p', { class: 'note', role: 'status', id: 'impor-sibuk' }, impor.sibuk);
  if (!impor.teks) return null;
  if (!impor.hasil || impor.rev !== s.rev) { impor.hasil = rencanaImpor(impor.teks, s, impor.cara); impor.rev = s.rev; }
  const r = impor.hasil;
  const tutup = () => { impor.teks = ''; impor.cara = ''; impor.hasil = null; hooks.render(); };
  const kepala = h('h3', { id: 'pratinjau' }, `Pratinjau ${impor.nama}`);
  if (r.fatal) return h('div', {}, kepala, peringatan(r.fatal), actions(button('Tutup', tutup, '', { id: 'imp-tutup' })));
  if (r.butuhCara) {
    const { no, kolom, teks: t } = r.butuhCara;
    const angka = t.replace(/[.,]/, '');
    return h('div', {}, kepala,
      note(`Baris ${no}, kolom ${kolom}: "${t}" bisa dibaca dua cara. Pilih untuk seluruh berkas.`),
      actions(button(`${t} artinya ${tulisAngka(Number(angka) * 1000)} (pemisah ribuan)`, () => { impor.cara = 'ribuan'; aksi(susunRencana); }, '', { id: 'imp-ribuan' }),
        button(`${t} artinya ${t.replace('.', ',')} (desimal)`, () => { impor.cara = 'desimal'; aksi(susunRencana); }, '', { id: 'imp-desimal' }),
        button('Batal impor', tutup, '', { id: 'imp-tutup' })));
  }
  const jalankan = () => aksi(async () => {
    impor.sibuk = `Sedang mengimpor ${r.items.length} barang. Jangan tutup halaman.`;
    await hooks.render();
    await jeda();
    let hasil;
    try { hasil = await app.repo.impor(r, impor.key); } finally { impor.sibuk = ''; await hooks.render(); }
    impor.hasil = null;
    hooks.kabar(hasil.sudah ? 'Berkas ini sudah diimpor.' : `${hasil.barang} barang diimpor.`);
    impor.teks = '';
    impor.cara = '';
    await hooks.render();
  });
  return h('div', {}, kepala,
    h('p', {}, `${r.total} baris data: ${r.sah} sah, ${r.galat.length} bermasalah. Akan dibuat ${r.items.length} barang.`),
    r.tanpaLokasi ? note(`${r.tanpaLokasi} baris berisi jumlah tanpa nama lokasi, masuk ke ${r.bawaan}.`) : null,
    r.peringatan.map((t) => note(t)),
    r.galat.length ? h('div', {}, table('Baris bermasalah (tidak akan diimpor)', ['Baris', 'Masalah'], r.galat.slice(0, 200).map((g) => [String(g.no), g.pesan]), ['angka', 'lebar']),
      r.galat.length > 200 ? hint(`Tampil 200 dari ${r.galat.length} masalah.`) : null) : null,
    r.items.length ? table('Contoh barang yang akan masuk', ['Barang', 'Stok awal'], r.items.slice(0, 20).map((x) => [x.name, x.stok.map((st) => `${st.lokasi}: ${campuran(x, st.base)}`).join('; ') || 'kosong']), ['', 'lebar']) : null,
    actions(r.items.length ? button(r.galat.length ? `Impor yang sah saja (${r.items.length} barang)` : `Impor ${r.items.length} barang`, jalankan, 'btn--primary', { id: 'imp-jalan' }) : null,
      button('Batal impor', tutup, '', { id: 'imp-tutup' })));
}

export function viewData(s) {
  const hari = app.repo.hariIni();
  const csv = (nama, buat) => () => aksi(async () => { unduh(namaBerkas(nama, hari, 'csv'), buat(await app.repo.muat()), 'text/csv;charset=utf-8'); hooks.kabar('CSV diunduh.'); });
  const temaDraf = { v: tema.get() };
  return [
    judul('Data'),
    note('Aplikasi ini bukan pembukuan pajak dan tidak menghitung nilai persediaan. Tidak ada harga atau uang di dalamnya.'),
    hint('Data hanya ada di browser ini. Hapus data situs berarti hilang, jadi cadangkan secara rutin.'),
    ...peringatanBatas(s),
    section('Lokasi',
      h('ul', { class: 'daftar' }, [...s.places.values()].map((p) => h('li', { class: 'lokasi' },
        h('span', {}, h('strong', {}, p.name), h('small', {}, `${TIPE[p.type]}${p.arch ? ' · diarsipkan' : ''}`)),
        h('span', { class: 'actions' }, button('Ubah', () => formLokasi(p), 'btn--small', { id: `ubah-lok-${p.id}`, 'aria-label': `Ubah ${p.name}` }),
          button(p.arch ? 'Buka arsip' : 'Arsipkan', () => aksi(async () => { await app.repo.arsipLokasi(p.id, !p.arch); await hooks.render(); }), 'btn--small', { id: `arsip-lok-${p.id}`, 'aria-label': `${p.arch ? 'Buka arsip' : 'Arsipkan'} ${p.name}` }))))),
      actions(button('Tambah lokasi', () => formLokasi(null), '', { id: 'tambah-lokasi' }))),
    section('Cadangan',
      s.rusak.length ? h('div', { class: 'problem' }, h('p', {}, `${s.rusak.length} catatan rusak, tidak ikut dihitung:`),
        h('ul', {}, s.rusak.slice(0, 20).map((r) => h('li', {}, `${namaRusak[r.store]} ${r.row?.no ? `#${r.row.no}` : r.row?.name || r.row?.id || r.row?.k || ''}`)))) : null,
      s.kv.hilang ? note(`${s.kv.hilang} catatan rusak tidak ikut saat pemulihan dulu. Barang bertanda "perlu hitung fisik" belum bisa dipercaya.`) : null,
      h('p', {}, `${s.items.size} barang, ${s.docs.length} catatan. Cadangan terakhir: ${s.kv.backup ? tulisHari(hariDari(s.kv.backup.at)) : 'belum pernah'}.`),
      hint('Cadangan berisi semua data dan tidak dikunci kata sandi. Simpan di tempat aman.'),
      actions(button('Unduh cadangan', () => aksi(async () => { await unduhCadangan(); hooks.kabar('Cadangan diunduh.'); await hooks.render(); }), 'btn--primary', { id: 'cadangan' })),
      app.contoh ? hint('Keluar dari contoh dulu untuk memulihkan cadangan.') : pilihBerkas('pulihkan', 'Pulihkan dari cadangan (berkas .json)', '.json,application/json', pulihkan)),
    section('Impor barang dan stok awal (CSV)',
      hint('Kode yang sudah ada tidak ditimpa. Baris bermasalah disebut dengan nomor barisnya.'),
      actions(button('Unduh contoh berkas', () => unduh('stok-gudang-contoh-impor.csv', csvContoh(), 'text/csv;charset=utf-8'), '', { id: 'contoh-csv' })),
      pilihBerkas('impor', 'Pilih berkas CSV', '.csv,text/csv', async (f) => {
        if (f.size > MAKS_BERKAS_CSV) { dialog('Berkas terlalu besar', h('p', {}, `Paling besar ${Math.floor(MAKS_BERKAS_CSV / 1048576)} MB. Pecah berkasnya.`), [], 'Mengerti'); return; }
        Object.assign(impor, { teks: '', hasil: null, sibuk: 'Sedang membaca berkas.' });
        await hooks.render();
        await jeda();
        Object.assign(impor, { teks: bacaHuruf(new Uint8Array(await f.arrayBuffer())) || ' ', nama: f.name, cara: '', key: idBaru(), sibuk: '' });
        await susunRencana();
        document.getElementById('pratinjau')?.scrollIntoView({ block: 'start' });
      }),
      pratinjauImpor(s)),
    section('Ekspor CSV untuk Excel atau Sheets',
      actions(button('Stok sekarang', csv('stok', csvStok), '', { id: 'csv-stok' }), button('Semua catatan', csv('catatan', csvCatatan), '', { id: 'csv-catatan' }),
        button('Semua kartu stok', csv('kartu', (q) => csvKartu(q, [...q.buku.riwayat.keys()].map((k) => k.split('|')).filter(([i, p]) => q.items.has(i) && q.places.has(p)))), '', { id: 'csv-semua-kartu' }),
        button('Barang di jalan', csv('di-jalan', csvJalan), '', { id: 'csv-jalan' })),
      s.buku.jalan.length ? note('Ada barang di jalan. Itu tidak ikut di CSV stok sekarang: unduh juga "Barang di jalan".') : null),
    section('Tampilan', field('Tema', pilih('tema', temaDraf, 'v', [['', 'Ikut perangkat'], ['terang', 'Terang'], ['gelap', 'Gelap']], (v) => tema.set(v)))),
    section('Penyimpanan',
      h('p', { class: app.persisted ? 'note' : 'problem' }, app.persisted
        ? 'Browser sudah berjanji tidak menghapus data ini sendiri. Tetap buat cadangan: perangkat bisa hilang atau rusak.'
        : 'Browser belum berjanji menyimpan permanen. Data bisa terhapus kalau ruang sempit. Pasang ke layar utama dan sering buat cadangan.'),
      app.persisted ? null : actions(button('Minta simpan permanen', () => aksi(async () => {
        app.persisted = (await navigator.storage?.persist?.()) || false;
        await hooks.render();
        hooks.kabar(app.persisted ? 'Diizinkan.' : 'Browser belum mengizinkan.');
      }), '', { id: 'persist' })),
      hint(`Batas: ${BATAS.barang.toLocaleString('id')} barang, ${BATAS.lokasi} lokasi, ${BATAS.baris.toLocaleString('id')} baris catatan. Diperingatkan sejak 90%.`)),
    section('Contoh dan hapus', actions(
      app.contoh ? null : button('Lihat data contoh', () => aksi(async () => { await mulaiContoh(); location.hash = '#/'; await hooks.render(); }), '', { id: 'contoh' }),
      button('Hapus semua data', () => {
        const f = { kata: '' };
        dialog('Hapus semua data?', h('div', {},
          h('p', {}, `${s.items.size} barang dan ${s.docs.length} catatan akan hilang. Tidak bisa dikembalikan tanpa cadangan.`),
          actions(button('Unduh cadangan dulu', () => aksi(unduhCadangan))),
          field('Ketik HAPUS untuk melanjutkan', teks('hapus-kata', f, 'kata', { maxlength: '10' }))),
        [['Hapus semua', () => dalamDialog(async () => {
          if (f.kata.trim() !== 'HAPUS') tolak('Ketik HAPUS dengan huruf besar.');
          await app.repo.hapusSemua();
          buangSemuaIsian();
          await hooks.render();
        }), 'btn--danger']]);
      }, 'btn--danger', { id: 'hapus-semua' }))),
  ];
}

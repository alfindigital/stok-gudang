// Hitung fisik. Kosong berarti belum dihitung. Angka sistem disembunyikan dulu.
import { h, fill, button, link, hint, note, peringatan, actions, section, judul, field, teks, centang, dialog, table } from './ui.js';
import { app, aksi, dalamDialog, hooks, jelaskan, kunciKetikan } from './ctx.js';
import { campuran, lengkap, bacaJumlah, tulisAngka } from './angka.js';
import { saldoDi } from './buku.js';
import { barisBasi, tandaGerak } from './repo.js';
import { ketikanBerlaku } from './aturan.js';
import { cocokCari, TIPE } from './ekspor.js';
import { tersimpan } from './view-catat.js';

const layar = { q: '', sistem: false, tinjau: '', batas: 80 };
const ketikan = new Map(); // isian yang belum masuk draf, per lokasi|barang: { v, mark, dari: [isi draf yang dikenal halaman ini] }
// Ditulis seketika ke penyimpanan lokal: tab yang ditutup sebelum draf tersimpan tidak menghilangkannya.
// Selalu dibaca ulang dulu, karena tab lain bisa sudah mengubah atau membuangnya.
function muatKetikan() {
  try {
    const isi = JSON.parse(localStorage.getItem(kunciKetikan()) || '[]');
    ketikan.clear();
    for (const [k, x] of isi) if (typeof x?.v === 'string') ketikan.set(k, x);
  } catch { /* penyimpanan diblokir: pakai yang di memori */ }
}
function ubahKetikan(fn) {
  muatKetikan();
  fn(ketikan);
  try { if (ketikan.size) localStorage.setItem(kunciKetikan(), JSON.stringify([...ketikan])); else localStorage.removeItem(kunciKetikan()); } catch { /* penyimpanan penuh */ }
}
let antre = Promise.resolve(); // penyimpanan draf berurutan

// Kalau isi satuannya sudah berubah, tombolnya menyebut arti isian itu sekarang.
const lihatUlang = (it, teks) => { try { return ` (= ${tulisAngka(bacaJumlah(it, teks, { nolBoleh: true }).base)} ${it.base})`; } catch { return ''; } };

// ketikan yang belum masuk draf disimpan saat halaman ditinggalkan
const tunggu = new Set();
const simpanSemua = () => { for (const f of tunggu) f(); };
window.addEventListener('pagehide', simpanSemua);
document.addEventListener('visibilitychange', () => { if (document.hidden) simpanSemua(); });

export function viewHitung(s, [id]) {
  tunggu.clear();
  muatKetikan();
  const lokasi = [...s.places.values()].filter((p) => !p.arch);
  const p = s.places.get(id);
  if (!p || p.arch) {
    return [judul('Hitung fisik'),
      hint('Hitung fisik (disebut juga opname): hitung barang yang benar-benar ada, lalu aplikasi mencatat selisihnya. Pilih lokasi.'),
      h('div', { class: 'jenis' }, lokasi.map((q) => link(`${q.name} (${TIPE[q.type]})${s.drafts.get(q.id)?.lines.length ? ` · draf ${s.drafts.get(q.id).lines.length} barang` : ''}`, `#/hitung/${q.id}`, 'btn--besar', { id: `hitung-${q.id}` })))];
  }
  const d = s.drafts.get(id);
  const isi = new Map((d?.lines || []).map((l) => [l.item, l]));
  const aktif = [...s.items.values()].filter((i) => !i.arch);
  const daftar = h('ul', { class: 'daftar' });
  const info = h('p', { class: 'hint', role: 'status' });
  const basi = (l) => barisBasi(s, id, l);

  const simpanBaris = (it, value, status, dikenal) => {
    const k = `${id}|${it.id}`;
    dikenal.push(value.trim());
    ubahKetikan((m) => { if (m.has(k)) m.set(k, { ...m.get(k), dari: [...dikenal] }); });
    antre = antre.then(async () => {
      try {
        await app.repo.isiDraf(id, it.id, value);
        ubahKetikan((m) => { if (m.get(k)?.v === value) m.delete(k); });
        const t = String(value).trim();
        status.textContent = t ? `Tersimpan di draf: ${lengkap(it, bacaJumlah(it, t, { nolBoleh: true }).base)}` : 'Belum dihitung.';
        status.className = 'hint';
      } catch (err) {
        // angka lama tidak boleh tetap tampak sah: barisnya keluar dari draf sampai isiannya terbaca
        await app.repo.isiDraf(id, it.id, '').catch(() => {});
        dikenal.push('');
        ubahKetikan((m) => { if (m.has(k)) m.set(k, { ...m.get(k), dari: [...dikenal] }); });
        status.textContent = `${jelaskan(err)} Belum masuk draf.`;
        status.className = 'problem';
      }
    });
    return antre;
  };

  const barisBarang = (it) => {
    const l = isi.get(it.id);
    const k = `${id}|${it.id}`;
    const stale = l && basi(l);
    const sisa = ketikanBerlaku(ketikan.get(k), tandaGerak(s, it.id, id), l?.text ?? '');
    if (ketikan.has(k) && sisa === null) ubahKetikan((m) => m.delete(k));
    const dikenal = [l?.text ?? ''];
    const status = h('p', { class: 'hint', 'aria-live': 'polite' }, sisa !== null ? 'Belum masuk draf.' : l ? `Tersimpan di draf: ${lengkap(it, l.base)}` : 'Belum dihitung.');
    const input = h('input', { id: `h-${it.id}`, type: 'text', autocomplete: 'off', maxlength: '80', inputmode: it.units.length ? 'text' : 'decimal', value: sisa ?? l?.text ?? '',
      placeholder: it.units.length ? `3 ${it.units[0].name} + 2 ${it.base}` : it.base, enterkeyhint: 'next' });
    let jeda = 0;
    let terakhir = sisa === null ? input.value : null;
    const kirim = () => {
      clearTimeout(jeda);
      if (input.value === terakhir) return;
      terakhir = input.value;
      simpanBaris(it, input.value, status, dikenal).then(() => perbaruiSelisih());
    };
    tunggu.add(kirim);
    input.addEventListener('input', () => { ubahKetikan((m) => m.set(k, { v: input.value, mark: tandaGerak(s, it.id, id), dari: [...dikenal] })); clearTimeout(jeda); jeda = setTimeout(kirim, 250); });
    input.addEventListener('change', kirim);
    if (sisa !== null) jeda = setTimeout(kirim, 0);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); kirim(); } });
    return h('li', { class: `hitung${stale ? ' hitung--basi' : ''}` },
      h('label', { for: `h-${it.id}` }, h('strong', {}, it.name), ` ${it.code}`),
      layar.sistem ? h('p', { class: 'hint' }, `Sistem: ${lengkap(it, saldoDi(s.buku, it.id, id))}`) : null,
      stale ? h('div', { class: 'problem' }, h('p', {}, 'Hitung ulang: barang ini bergerak (atau isi satuannya berubah) sesudah dihitung. Tidak ikut disimpan.'),
        button(`Sudah kuhitung lagi, tetap ${l.text}${lihatUlang(it, l.text)}`, () => aksi(async () => { await app.repo.isiDraf(id, it.id, l.text); await hooks.render(); }), 'btn--small', { id: `ulang-${it.id}` })) : null,
      input, status);
  };

  const gambar = () => {
    const cocok = aktif.filter((i) => (layar.q ? cocokCari(i, layar.q) : isi.has(i.id) || saldoDi(s.buku, i.id, id) || ketikan.has(`${id}|${i.id}`)));
    fill(daftar, cocok.slice(0, layar.batas).map(barisBarang));
    info.textContent = !cocok.length ? (layar.q ? 'Tidak ada barang yang cocok.' : 'Tidak ada stok tercatat di sini. Cari nama barang untuk menghitungnya.')
      : cocok.length > layar.batas ? `Tampil ${layar.batas} dari ${cocok.length}. Cari nama untuk mempersempit.` : layar.q ? '' : 'Barang lain yang tercatat 0 bisa dicari di kotak di atas.';
  };
  const cari = h('input', { id: 'cari-hitung', type: 'search', autocomplete: 'off', value: layar.q, placeholder: 'Cari atau pindai barang', 'aria-label': 'Cari barang untuk dihitung' });
  cari.addEventListener('input', () => { layar.q = cari.value; gambar(); });
  gambar();

  // daftar selisih mengikuti draf; tombol simpan hanya menyimpan baris yang sedang tampil di daftar itu
  let bagian = layar.tinjau === id ? selisih(s, p, d, basi) : null;
  let diperbarui = 0;
  const baruSaja = () => performance.now() - diperbarui < 900;
  const perbaruiSelisih = async () => {
    if (layar.tinjau !== id || !bagian?.isConnected) return;
    const kini = await app.repo.muat();
    const baru = selisih(kini, p, kini.drafts.get(id), (l) => barisBasi(kini, id, l), baruSaja);
    if (baru.textContent === bagian.textContent) return;
    const fokus = bagian.contains(document.activeElement) ? document.activeElement.id : '';
    const isian = [...bagian.querySelectorAll('input')].map((e) => [e.id, e.value]);
    bagian.replaceWith(baru);
    bagian = baru;
    for (const [i, v] of isian) { const e = document.getElementById(i); if (e) e.value = v; }
    if (fokus) document.getElementById(fokus)?.focus();
    diperbarui = performance.now();
  };
  if (bagian) bagian = selisih(s, p, d, basi, baruSaja);

  return [
    judul(`Hitung fisik: ${p.name}`),
    hint('Kosong berarti belum dihitung, bukan 0. Tulis 0 kalau memang habis. Draf tersimpan sendiri dan bisa dilanjutkan.'),
    centang('lihat-sistem', 'Tampilkan angka sistem', layar.sistem, (v) => { layar.sistem = v; hooks.render(); }),
    cari, daftar, info,
    actions(button('Lihat selisih', async () => { await antre; layar.tinjau = id; await hooks.render(); document.getElementById('selisih')?.scrollIntoView({ block: 'start' }); }, 'btn--primary btn--besar', { id: 'tinjau' }),
      d?.lines.length ? button('Buang draf', () => dialog('Buang draf hitung?', h('p', {}, `${d.lines.length} hasil hitung di ${p.name} akan dibuang. Stok tidak berubah.`),
        [['Buang draf', () => dalamDialog(async () => { await app.repo.buangDraf(id); ubahKetikan((m) => { for (const k of [...m.keys()]) if (k.startsWith(`${id}|`)) m.delete(k); }); layar.tinjau = ''; await hooks.render(); }), 'btn--danger']]), '', { id: 'buang-draf' }) : null),
    bagian,
  ];
}

function selisih(s, p, d, basi, baruSaja = () => false) {
  const lines = (d?.lines || []).filter((l) => s.items.has(l.item) && !s.items.get(l.item).arch);
  const siap = lines.filter((l) => !basi(l));
  const tunda = lines.filter(basi);
  let sibuk = false;
  return h('section', { class: 'block', id: 'selisih' }, h('h2', {}, 'Daftar selisih'),
    tunda.length ? peringatan(`Perlu dihitung ulang, tidak ikut disimpan: ${tunda.map((l) => s.items.get(l.item).name).join(', ')}.`) : null,
    siap.length ? h('ul', { class: 'daftar' }, siap.map((l) => {
      const it = s.items.get(l.item);
      const sistem = saldoDi(s.buku, l.item, p.id);
      const beda = l.base - sistem;
      const alasan = h('input', { id: `a-${it.id}`, type: 'text', autocomplete: 'off', maxlength: '200', value: l.reason });
      alasan.addEventListener('change', () => { l.reason = alasan.value; antre = antre.then(() => app.repo.alasanDraf(p.id, it.id, alasan.value)).catch((err) => hooks.kabar(jelaskan(err))); });
      return h('li', { class: 'kartu-baris' }, h('p', {}, h('strong', {}, it.name)),
        h('p', {}, `Sistem ${campuran(it, sistem)} · hitungan ${campuran(it, l.base)}`),
        h('p', {}, h('span', { class: `tanda${beda ? ' tanda--kurang' : ''}` }, beda ? `${beda > 0 ? 'lebih' : 'kurang'} ${lengkap(it, Math.abs(beda))}` : 'cocok')),
        beda ? field('Alasan (boleh kosong)', alasan) : null);
    })) : hint('Belum ada barang yang siap disimpan.'),
    siap.length ? actions(button(`Simpan hitung fisik (${siap.length} barang)`, async () => {
      if (sibuk) return;
      if (baruSaja()) { hooks.kabar('Daftar selisih baru saja berubah. Periksa dulu, lalu tekan simpan.'); return; }
      sibuk = true;
      await antre;
      const ok = await aksi(async () => {
        const hasil = await app.repo.simpanHitung(p.id, { key: d.key, lihat: siap.map((l) => ({ item: l.item, base: l.base })) });
        layar.tinjau = '';
        tersimpan(hasil);
      });
      sibuk = false;
      if (!ok) await hooks.render();
    }, 'btn--primary btn--besar', { id: 'simpan-hitung' })) : null);
}

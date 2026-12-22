// Hitung fisik. Kosong berarti belum dihitung. Angka sistem disembunyikan dulu.
import { h, fill, button, link, hint, note, peringatan, actions, section, judul, field, teks, centang, dialog, table } from './ui.js';
import { app, aksi, dalamDialog, hooks, jelaskan, pergi } from './ctx.js';
import { campuran, lengkap, bacaJumlah, tulisAngka } from './angka.js';
import { saldoDi } from './buku.js';
import { barisBasi } from './repo.js';
import { cocokCari, TIPE } from './ekspor.js';
import { tersimpan } from './view-catat.js';

const layar = { q: '', sistem: false, tinjau: '', batas: 80 };
const ketikan = new Map(); // isian yang belum bisa dibaca, per lokasi|barang
let antre = Promise.resolve(); // penyimpanan draf berurutan

export function viewHitung(s, [id]) {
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

  const simpanBaris = (it, value, status) => {
    antre = antre.then(async () => {
      try {
        await app.repo.isiDraf(id, it.id, value);
        ketikan.delete(`${id}|${it.id}`);
        const t = String(value).trim();
        status.textContent = t ? `Tersimpan di draf: ${lengkap(it, bacaJumlah(it, t, { nolBoleh: true }).base)}` : 'Belum dihitung.';
        status.className = 'hint';
      } catch (err) {
        // angka lama tidak boleh tetap tampak sah: barisnya keluar dari draf sampai isiannya terbaca
        await app.repo.isiDraf(id, it.id, '').catch(() => {});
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
    const status = h('p', { class: 'hint', 'aria-live': 'polite' }, ketikan.has(k) ? 'Belum masuk draf.' : l ? `Tersimpan di draf: ${lengkap(it, l.base)}` : 'Belum dihitung.');
    const input = h('input', { id: `h-${it.id}`, type: 'text', autocomplete: 'off', maxlength: '80', inputmode: it.units.length ? 'text' : 'decimal', value: ketikan.get(k) ?? l?.text ?? '',
      placeholder: it.units.length ? `3 ${it.units[0].name} + 2 ${it.base}` : it.base, enterkeyhint: 'next' });
    let jeda = 0;
    let terakhir = input.value;
    const kirim = () => {
      clearTimeout(jeda);
      if (input.value === terakhir) return;
      terakhir = input.value;
      simpanBaris(it, input.value, status);
    };
    input.addEventListener('input', () => { ketikan.set(k, input.value); clearTimeout(jeda); jeda = setTimeout(kirim, 700); });
    input.addEventListener('change', kirim);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); kirim(); } });
    return h('li', { class: `hitung${stale ? ' hitung--basi' : ''}` },
      h('label', { for: `h-${it.id}` }, h('strong', {}, it.name), ` ${it.code}`),
      layar.sistem ? h('p', { class: 'hint' }, `Sistem: ${lengkap(it, saldoDi(s.buku, it.id, id))}`) : null,
      stale ? h('div', { class: 'problem' }, h('p', {}, 'Hitung ulang: barang ini bergerak (atau isi satuannya berubah) sesudah dihitung. Tidak ikut disimpan.'),
        button(`Sudah kuhitung lagi, tetap ${l.text}`, () => aksi(async () => { await app.repo.isiDraf(id, it.id, l.text); await hooks.render(); }), 'btn--small', { id: `ulang-${it.id}` })) : null,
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

  return [
    judul(`Hitung fisik: ${p.name}`),
    hint('Kosong berarti belum dihitung, bukan 0. Tulis 0 kalau memang habis. Draf tersimpan sendiri dan bisa dilanjutkan.'),
    centang('lihat-sistem', 'Tampilkan angka sistem', layar.sistem, (v) => { layar.sistem = v; hooks.render(); }),
    cari, daftar, info,
    actions(button('Lihat selisih', async () => { await antre; layar.tinjau = id; await hooks.render(); document.getElementById('selisih')?.scrollIntoView({ block: 'start' }); }, 'btn--primary btn--besar', { id: 'tinjau' }),
      d?.lines.length ? button('Buang draf', () => dialog('Buang draf hitung?', h('p', {}, `${d.lines.length} hasil hitung di ${p.name} akan dibuang. Stok tidak berubah.`),
        [['Buang draf', () => dalamDialog(async () => { await app.repo.buangDraf(id); ketikan.clear(); layar.tinjau = ''; await hooks.render(); }), 'btn--danger']]), '', { id: 'buang-draf' }) : null),
    layar.tinjau === id ? selisih(s, p, d, basi) : null,
  ];
}

function selisih(s, p, d, basi) {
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

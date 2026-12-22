// Permintaan antar cabang. Tidak tersambung ke Telegram atau WhatsApp.
import { h, button, link, hint, note, actions, section, judul, field, teks, pilih, dialog } from './ui.js';
import { app, dalamDialog, hooks, draf, buangDraf, idBaru, simpanIsian } from './ctx.js';
import { isiUlang, tulisParts, tulisDasar, lengkap, bacaJumlah } from './angka.js';
import { namaLokasi, namaBarang } from './ekspor.js';
import { tulisHari } from './tanggal.js';
import { statusMinta } from './repo.js';
import { uraiTempel } from './tempel.js';
import { pratinjau } from './baris.js';
import { pilihBarang } from './pilih-barang.js';
import { opsiLokasi, formulir } from './view-catat.js';

const STATUS = { diminta: 'diminta', disetujui: 'disetujui, DI JALAN', ditolak: 'ditolak', diterima: 'diterima' };
const tampil = { batas: 30 };

function kartuMinta(s, r) {
  const status = statusMinta(r, s);
  const kirim = s.docs.find((d) => d.id === r.ship);
  const isi = r.lines.map((l) => `${namaBarang(s, l.item)} ${tulisParts(l.parts)}`).join(', ');
  const setujui = () => {
    const f = { key: idBaru(), lines: r.lines.map((l) => ({ text: s.items.has(l.item) ? isiUlang(s.items.get(l.item), l.parts, l.base) : '' })) };
    dialog(`Setujui permintaan #${r.no}`, h('div', {},
      h('p', {}, `Dikirim dari ${namaLokasi(s, r.to)} ke ${namaLokasi(s, r.from)}. Jumlah boleh dikurangi. Tulis 0 kalau tidak dikirim.`),
      r.lines.map((l, i) => {
        const it = s.items.get(l.item);
        const kirimnya = h('p', { class: 'hint', 'aria-live': 'polite' });
        const kotakJml = teks(`setuju-${i}`, f.lines[i], 'text', { maxlength: '80' });
        const hitung = () => {
          try { kirimnya.textContent = `Akan dikirim: ${lengkap(it, bacaJumlah(it, f.lines[i].text, { nolBoleh: true }).base)}`; } catch (err) { kirimnya.textContent = err.message; }
        };
        kotakJml.addEventListener('input', hitung);
        if (it) hitung();
        return h('div', {}, field(namaBarang(s, l.item), kotakJml), it ? h('p', { class: 'hint' }, `Diminta ${tulisDasar(it, l.base)} (ditulis ${tulisParts(l.parts)})`) : null, kirimnya);
      })),
    [['Setujui dan kirim', () => dalamDialog(async () => { await app.repo.setujui(r.id, f); hooks.kabar('Disetujui. Barangnya sekarang di jalan.'); await hooks.render(); })]]);
  };
  const tolakkan = () => {
    const f = { alasan: '' };
    dialog(`Tolak permintaan #${r.no}`, field('Alasan', teks('tolak-alasan', f, 'alasan', { maxlength: '200' })),
      [['Tolak permintaan', () => dalamDialog(async () => { await app.repo.tolakMinta(r.id, f.alasan); await hooks.render(); }), 'btn--danger']]);
  };
  return h('li', { class: 'kartu-baris' },
    h('p', {}, h('strong', {}, `#${r.no} ${namaLokasi(s, r.from)} minta ke ${namaLokasi(s, r.to)}`), ` · ${tulisHari(r.day)}`),
    h('p', {}, isi), r.note ? h('p', { class: 'hint' }, r.note) : null,
    h('p', {}, h('span', { class: 'tanda' }, STATUS[status]), r.reason ? ` ${r.reason}` : ''),
    actions(
      status === 'diminta' ? button('Setujui', setujui, 'btn--primary btn--small', { id: `setujui-${r.id}` }) : null,
      status === 'diminta' ? button('Tolak', tolakkan, 'btn--small', { id: `tolak-${r.id}` }) : null,
      status === 'disetujui' ? link('Terima kiriman', `#/terima/${r.ship}`, 'btn--primary btn--small') : null,
      kirim ? link(`Catatan kirim #${kirim.no}`, `#/c/${kirim.id}`, 'btn--small') : null));
}

export function viewMinta(s) {
  const d = draf('minta', () => ({ key: idBaru(), from: '', to: '', note: '', tempel: '', lines: [] }));
  const barang = [...s.items.values()].filter((i) => !i.arch);
  const opsiBarang = (l) => {
    const calon = (l.calon || []).map((id) => s.items.get(id)).filter((i) => i && !i.arch);
    const lain = barang.filter((i) => !calon.includes(i));
    return [...calon.map((i) => [i.id, `${i.name} (cocok)`]), ...lain.slice(0, 400).map((i) => [i.id, i.name])];
  };
  const kotak = teks('tempel', d, 'tempel', { rows: '4', maxlength: '5000', placeholder: '/minta semen 10 sak\npaku 5 cm 2 dus' });
  const urai = () => {
    const hasil = uraiTempel(d.tempel, barang);
    if (!hasil.length) { hooks.kabar('Tidak ada baris yang bisa dibaca.'); return; }
    d.lines.push(...hasil.map((x) => ({ item: x.item, text: x.jumlah, asli: x.asli, catatan: x.catatan, calon: x.calon })));
    d.tempel = '';
    simpanIsian();
    hooks.render().then(() => document.getElementById('draf-minta')?.scrollIntoView({ block: 'start' }));
  };
  const belumAda = lokasiKurang(s);
  return [
    judul('Permintaan antar cabang'),
    note('Tidak tersambung ke Telegram atau WhatsApp dan tidak mengirim apa pun. Ini satu perangkat; persetujuan di sini bukan pengamanan login.'),
    belumAda ? note('Permintaan butuh dua lokasi. ', h('a', { href: '#/data' }, 'Tambah lokasi di menu Data.')) : null,
    section('Permintaan baru',
      field('Tempel permintaan dari chat', kotak, 'Satu barang satu baris. Hasilnya jadi draf untuk kamu periksa dulu.'),
      actions(button('Urai jadi draf', urai, '', { id: 'urai' })),
      h('h3', { id: 'draf-minta' }, 'Draf'),
      formulir(async () => {
        await app.repo.minta({ key: d.key, from: d.from, to: d.to, note: d.note, lines: d.lines.map((l) => ({ item: l.item, text: l.text })) });
        buangDraf('minta');
        hooks.kabar('Permintaan tersimpan. Stok belum berubah.');
        await hooks.render();
      }, 'Simpan permintaan',
      field('Yang meminta', pilih('dari', d, 'from', opsiLokasi(s))),
      field('Diminta ke', pilih('ke', d, 'to', opsiLokasi(s))),
      h('ol', { class: 'baris' }, d.lines.map((l, i) => {
        const it = s.items.get(l.item);
        const info = h('p', { class: 'hint', 'aria-live': 'polite' }, it ? pratinjau(it, l.text, null) : 'Pilih barangnya dulu.');
        const jml = teks(`m-jml-${i}`, l, 'text', { maxlength: '80' });
        jml.addEventListener('input', () => { if (it) info.textContent = pratinjau(it, l.text, null); });
        return h('li', {},
          h('div', { class: 'baris__kepala' }, h('strong', {}, l.asli ? `"${l.asli}"` : it?.name || 'Baris'), button('Buang baris', () => { d.lines.splice(i, 1); simpanIsian(); hooks.render(); }, 'btn--small', { id: `m-buang-${i}` })),
          l.catatan ? h('p', { class: 'note' }, l.catatan) : null,
          field('Barang', pilih(`m-item-${i}`, l, 'item', opsiBarang(l), () => hooks.render())),
          field('Jumlah', jml), info);
      })),
      pilihBarang(s, 'tambah-barang', 'Tambah barang', (it) => { d.lines.push({ item: it.id, text: '' }); simpanIsian(); hooks.render().then(() => document.getElementById(`m-jml-${d.lines.length - 1}`)?.focus()); }),
      field('Keterangan (boleh kosong)', teks('ket', d, 'note', { maxlength: '200' }))),
      actions(button('Buang draf', () => { buangDraf('minta'); hooks.render(); }, 'btn--small', { id: 'buang-isian' }))),
    section('Daftar permintaan', s.requests.length ? h('ul', { class: 'daftar' }, s.requests.slice(0, tampil.batas).map((r) => kartuMinta(s, r))) : hint('Belum ada permintaan.'),
      s.requests.length > tampil.batas ? actions(button('Tampilkan lebih lama', () => { tampil.batas += 100; hooks.render(); }, '', { id: 'minta-lama' })) : null),
  ];
}
const lokasiKurang = (s) => [...s.places.values()].filter((p) => !p.arch).length < 2;

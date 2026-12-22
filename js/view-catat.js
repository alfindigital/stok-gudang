// Halaman Catat: pilih jenis, formulir, paket hadiah, rincian catatan, terima kiriman.
import { h, fill, button, link, hint, note, peringatan, actions, section, judul, field, teks, pilih, radio, dialog, table } from './ui.js';
import { app, aksi, dalamDialog, hooks, draf, gantiDraf, buangDraf, semuaDraf, idBaru, pergi, simpanIsian } from './ctx.js';
import { campuran, lengkap, tulisParts, isiJumlah, tolak } from './angka.js';
import { JUDUL, judulCatatan, namaLokasi, namaBarang } from './ekspor.js';
import { tulisHari } from './tanggal.js';
import { daftarBaris, lihatBasis } from './baris.js';
import { cetakBeritaAcara, cetakLabel, cetakPaket } from './cetak.js';

export const lokasiAktif = (s) => [...s.places.values()].filter((p) => !p.arch);
export const opsiLokasi = (s, filter = () => true) => lokasiAktif(s).filter(filter).map((p) => [p.id, p.type === 'titipan' ? `${p.name} (gerai)` : p.name]);
const lokasiAwal = (s) => (lokasiAktif(s).find((p) => p.type === 'toko') || lokasiAktif(s)[0])?.id || '';
export const awalCatat = () => ({ key: idBaru(), day: '', note: '', place: '', to: '', mode: '', due: '', lines: [] });

// Tanggal kosong di draf berarti "hari ini saat disimpan", jadi lewat tengah malam tetap benar.
export function isianTanggal(d, id = 'tanggal') {
  const hari = app.repo.hariIni();
  const el = h('input', { id, type: 'date', max: hari, value: d.day || hari });
  if (!d.day) el.dataset.ikut = '1';
  el.addEventListener('change', () => { d.day = el.value === app.repo.hariIni() ? '' : el.value; if (d.day) delete el.dataset.ikut; else el.dataset.ikut = '1'; simpanIsian(); });
  return field('Tanggal', el);
}

// Formulir dengan satu tombol simpan yang tidak bisa jalan dua kali.
export function formulir(kirim, label, ...isi) {
  const pesan = h('p', { class: 'problem', role: 'alert', hidden: true });
  const tombol = h('button', { type: 'submit', class: 'btn btn--primary btn--besar', id: 'simpan' }, label);
  let sibuk = false;
  return h('form', { novalidate: true, onsubmit: async (e) => {
    e.preventDefault();
    if (sibuk) return;
    sibuk = true;
    pesan.hidden = true;
    // lewat tengah malam: yang tersimpan tidak boleh beda dari tanggal yang terlihat
    const tgl = e.target.querySelector('input[type="date"][data-ikut]');
    const hari = app.repo.hariIni();
    if (tgl && tgl.value && tgl.value !== hari) {
      tgl.value = hari;
      tgl.max = hari;
      pesan.textContent = `Hari sudah berganti. Tanggal diisi ${tulisHari(hari)}. Periksa, lalu tekan simpan lagi.`;
      pesan.hidden = false;
      sibuk = false;
      return;
    }
    try {
      await dalamDialog(kirim);
    } catch (err) {
      pesan.textContent = err.message;
      pesan.hidden = false;
      pesan.scrollIntoView({ block: 'nearest' });
      sibuk = false;
    }
  } }, isi, pesan, actions(tombol));
}
export const tersimpan = (hasil) => {
  hooks.kabar(hasil.sudah ? `Sudah tersimpan sebagai catatan #${hasil.doc.no}.` : `Tersimpan: catatan #${hasil.doc.no}.`);
  pergi(`#/c/${hasil.doc.id}`);
};

const TOMBOL = [['masuk', 'Barang masuk'], ['keluar', 'Keluar (terjual atau dipakai)'], ['pindah', 'Pindah atau titip'], ['rusak', 'Rusak atau hilang'], ['awal', 'Stok awal']];
const LABEL_DRAF = (s, nama) => {
  const [a, b] = nama.split(':');
  if (a === 'catat') return [JUDUL[b], `#/tulis/${b}`];
  if (a === 'paket') return ['Paket hadiah', '#/paket'];
  if (a === 'minta') return ['Permintaan', '#/minta'];
  if (a === 'lapor') return [`Laporan gerai ${namaLokasi(s, b)}`, `#/lapor/${b}`];
  if (a === 'setor') return [`Setoran ${namaLokasi(s, b)}`, `#/setor/${b}`];
  return null;
};
const riwayat = { batas: 30 };

export function viewCatat(s) {
  const belum = semuaDraf().map(([nama, d]) => {
    const x = LABEL_DRAF(s, nama);
    const isi = d.lines?.length || d.tempel || Object.values(d.nilai || {}).some((v) => Object.values(v).some(Boolean)) || Object.values(d.jml || {}).some(Boolean);
    return x && isi ? [nama, ...x] : null;
  }).filter(Boolean);
  const terbaru = [...s.docs].sort((a, b) => b.no - a.no);
  const jalan = [...new Set(s.buku.jalan.map((j) => j.doc))];
  return [
    judul('Catat'),
    h('div', { class: 'jenis' }, TOMBOL.map(([t, label]) => link(label, `#/tulis/${t}`, t === 'masuk' || t === 'keluar' ? 'btn--primary btn--besar' : 'btn--besar', { id: `jenis-${t}` })),
      link('Paket hadiah', '#/paket', 'btn--besar', { id: 'jenis-paket' }), link('Permintaan antar cabang', '#/minta', 'btn--besar', { id: 'jenis-minta' })),
    hint('Hitung fisik ada di menu Hitung. Laporan gerai dan setoran ada di menu Titipan.'),
    belum.length ? section('Belum disimpan', h('ul', { class: 'daftar' }, belum.map(([nama, label, ke]) => h('li', { class: 'draf' }, link(`Lanjutkan: ${label}`, ke), button('Buang', () => { buangDraf(nama); hooks.render(); }, 'btn--small', { id: `buang-${nama.replace(':', '-')}` }))))) : null,
    jalan.length ? section('Di jalan, belum diterima', h('ul', { class: 'daftar' }, jalan.map((d) => h('li', {}, barisDoc(s, d), actions(link(`Terima #${d.no}`, `#/terima/${d.id}`, 'btn--primary btn--small'))))) ) : null,
    section('Riwayat catatan', terbaru.length ? h('ul', { class: 'daftar' }, terbaru.slice(0, riwayat.batas).map((d) => h('li', {}, barisDoc(s, d)))) : hint('Belum ada catatan.'),
      terbaru.length > riwayat.batas ? actions(button('Tampilkan lebih lama', () => { riwayat.batas += 100; hooks.render(); }, '', { id: 'lebih-lama' })) : null),
  ];
}
function barisDoc(s, d) {
  const barang = d.lines.slice(0, 3).map((l) => `${namaBarang(s, l.item)} ${tulisParts(l.parts)}`).join(', ');
  return h('a', { href: `#/c/${d.id}`, class: `baris-barang${d.void ? ' batal' : ''}` },
    h('span', { class: 'nama' }, h('strong', {}, `#${d.no} ${judulCatatan(s, d)}`), h('small', {}, `${tulisHari(d.day)} · ${barang}${d.lines.length > 3 ? `, dan ${d.lines.length - 3} lagi` : ''}`),
      d.void ? h('span', { class: 'tanda tanda--kurang' }, 'BATAL') : d.type === 'pindah' && d.mode === 'kirim' && !s.buku.diterima.has(d.id) ? h('span', { class: 'tanda' }, 'DI JALAN') : null));
}

export function viewForm(s, [type, itemId]) {
  if (!['awal', 'masuk', 'keluar', 'rusak', 'pindah'].includes(type)) return [judul('Halaman tidak ada'), link('Ke Catat', '#/catat', 'btn--primary')];
  const nama = `catat:${type}`;
  const d = draf(nama, awalCatat);
  if (itemId && s.items.has(itemId) && !d.lines.some((l) => l.item === itemId)) d.lines.push({ item: itemId, text: '', ket: '' });
  if (!d.place && !d.placeDipilih) d.place = lokasiAwal(s);
  const tujuanGerai = s.places.get(d.to)?.type === 'titipan';
  const kirim = async () => {
    const hasil = await app.repo.catat({ key: d.key, type, day: d.day, note: d.note, place: d.place, to: d.to, mode: d.mode, due: tujuanGerai ? d.due : '',
      lines: d.lines.map((l) => ({ ...l, lihat: s.items.has(l.item) ? lihatBasis(s.items.get(l.item), l.text) : undefined })) });
    buangDraf(nama);
    tersimpan(hasil);
  };
  return [
    judul(type === 'pindah' ? 'Pindah atau titip' : JUDUL[type]),
    formulir(kirim, 'Simpan catatan',
      field(type === 'pindah' ? 'Dari' : 'Lokasi', pilih('lokasi', d, 'place', opsiLokasi(s), () => { d.placeDipilih = true; hooks.render(); })),
      type === 'pindah' ? field('Ke', pilih('tujuan', d, 'to', opsiLokasi(s, (p) => p.id !== d.place), () => hooks.render())) : null,
      type === 'pindah' && lokasiAktif(s).length < 2 ? note('Baru ada satu lokasi. ', h('a', { href: '#/data' }, 'Tambah lokasi di menu Data.')) : null,
      type === 'pindah' ? h('fieldset', {}, h('legend', {}, 'Sampainya'), radio('cara', d, 'mode', [['langsung', 'Langsung sampai'], ['kirim', 'Kirim dulu (di jalan sampai diterima)']])) : null,
      tujuanGerai ? field('Tanggal kembali (boleh kosong)', teks('kembali', d, 'due', { type: 'date' }), 'Sisa titipan yang lewat tanggal ini akan ditandai.') : null,
      daftarBaris(s, d.lines, { place: d.place, ket: type === 'pindah' ? 'Keterangan baris (boleh kosong, mis. berat dan kadar)' : '' }),
      isianTanggal(d),
      catatanHitung(s, d),
      field('Keterangan (boleh kosong)', teks('ket', d, 'note', { maxlength: '200' }))),
    actions(button('Buang isian ini', () => { buangDraf(nama); pergi('#/catat'); }, 'btn--small', { id: 'buang-isian' })),
  ];
}

// Catatan bertanggal sama dengan hitung fisik selalu dianggap terjadi sesudahnya: katakan sebelum disimpan.
function catatanHitung(s, d) {
  const el = h('p', { class: 'note', hidden: true });
  const cek = () => {
    const hari = d.day || app.repo.hariIni();
    const kena = d.lines.filter((l) => [d.place, d.to].some((p) => s.buku.hitungTerakhir.get(`${l.item}|${p}`)?.day === hari));
    el.hidden = !kena.length;
    el.textContent = kena.length ? `Sudah dihitung fisik pada tanggal ini: ${[...new Set(kena.map((l) => namaBarang(s, l.item)))].join(', ')}. Catatan ini dianggap terjadi SESUDAH hitungan. Kalau kejadiannya sebelum dihitung, jangan dicatat lagi: hitungan sudah mencakupnya.` : '';
  };
  cek();
  queueMicrotask(() => document.getElementById('tanggal')?.addEventListener('change', cek));
  return el;
}

export function viewPaket(s) {
  const d = draf('paket', () => ({ key: idBaru(), day: '', note: '', place: '', n: '', label: '', lines: [] }));
  if (!d.place && !d.placeDipilih) d.place = lokasiAwal(s);
  const total = h('ul', { class: 'rinci', 'aria-live': 'polite' });
  const hitung = () => {
    const m = /^\d{1,4}$/.test(d.n.trim()) ? Number(d.n) : 0;
    fill(total, d.lines.map((l) => {
      const it = s.items.get(l.item);
      const b = it && lihatBasis(it, l.text);
      return it && b && m ? h('li', {}, h('span', {}, `Total keluar ${it.name}`), h('strong', {}, lengkap(it, b * m))) : null;
    }));
  };
  const jumlah = teks('paket-n', d, 'n', { inputmode: 'numeric', maxlength: '4' });
  jumlah.addEventListener('input', hitung);
  const isi = daftarBaris(s, d.lines, { place: d.place, labelJumlah: 'Isi per paket', satuBarang: true });
  isi.addEventListener('input', hitung);
  hitung();
  return [
    judul('Paket hadiah'),
    hint('Semua paket berisi sama. Stok berkurang sebanyak isi dikali jumlah paket. Tidak ada nama penerima.'),
    formulir(async () => {
      if (!/^\d{1,4}$/.test(d.n.trim())) tolak('Isi jumlah paket, misalnya 30.');
      const hasil = await app.repo.catat({ key: d.key, type: 'keluar', day: d.day, note: d.note, place: d.place,
        paket: { n: Number(d.n.trim()), label: d.label, isi: d.lines.map((l) => ({ item: l.item, text: l.text, lihat: s.items.has(l.item) ? lihatBasis(s.items.get(l.item), l.text) : undefined })) } });
      buangDraf('paket');
      tersimpan(hasil);
    }, 'Catat paket keluar',
    field('Ambil dari', pilih('lokasi', d, 'place', opsiLokasi(s), () => { d.placeDipilih = true; hooks.render(); })),
    field('Jumlah paket', jumlah),
    field('Nama paket (boleh kosong)', teks('paket-label', d, 'label', { maxlength: '60', placeholder: 'Bingkisan Lebaran' })),
    isi, total,
    isianTanggal(d),
    field('Keterangan (boleh kosong)', teks('ket', d, 'note', { maxlength: '200' }))),
    actions(button('Buang isian ini', () => { buangDraf('paket'); pergi('#/catat'); }, 'btn--small', { id: 'buang-isian' })),
  ];
}

function salin(s, d) {
  const lines = d.paket ? d.paket.isi : d.lines;
  const baris = lines.map((l) => ({ item: l.item, text: isiJumlah(l.parts), ket: l.ket || '' }));
  if (d.paket) { gantiDraf('paket', { key: idBaru(), day: '', note: d.note, place: d.place, placeDipilih: true, n: String(d.paket.n), label: d.paket.label, lines: baris }); pergi('#/paket'); return; }
  if (d.type === 'lapor') {
    const nilai = {};
    for (const l of d.lines) (nilai[l.item] ||= {})[l.aksi] = isiJumlah(l.parts);
    gantiDraf(`lapor:${d.place}`, { key: idBaru(), day: '', to: d.to, note: d.note, nilai }); pergi(`#/lapor/${d.place}`); return;
  }
  if (d.type === 'setor') {
    gantiDraf(`setor:${d.place}`, { key: idBaru(), day: '', note: d.note, jml: Object.fromEntries(d.lines.map((l) => [l.item, isiJumlah(l.parts)])) }); pergi(`#/setor/${d.place}`); return;
  }
  if (d.type === 'hitung') { pergi(`#/hitung/${d.place}`); return; }
  if (d.type === 'terima') { pergi(`#/terima/${d.ref}`); return; }
  gantiDraf(`catat:${d.type}`, { ...awalCatat(), note: d.note, place: d.place, placeDipilih: true, to: d.to, mode: d.mode, due: d.due, lines: baris });
  pergi(`#/tulis/${d.type}`);
}

export function viewDoc(s, [id]) {
  const d = s.docs.find((x) => x.id === id);
  if (!d) return [judul('Catatan tidak ada'), link('Ke Catat', '#/catat', 'btn--primary')];
  const jalan = d.type === 'pindah' && d.mode === 'kirim' && !d.void && !s.buku.diterima.has(id);
  const terima = d.type === 'pindah' && s.buku.diterima.get(id);
  const asal = d.ref && s.docs.find((x) => x.id === d.ref);
  const barang = (l) => s.items.get(l.item);
  const nilai = (l, n) => (barang(l) ? lengkap(barang(l), n) : String(n / 1000));
  const rows = d.lines.map((l) => {
    const extra = [l.aksi ? { jual: 'terjual', kembali: 'dikembalikan', rusak: 'rusak' }[l.aksi] : '', l.ket, l.kurang ? `kurang di jalan ${nilai(l, l.kurang)}: ${l.alasan}` : l.alasan].filter(Boolean).join(' · ');
    let selisih = '';
    if (d.type === 'hitung' && !d.void) {
      const r = s.buku.riwayat.get(`${l.item}|${d.place}`)?.find((x) => x.doc.id === d.id);
      if (r) selisih = r.delta === 0 ? 'cocok' : `${r.delta > 0 ? 'lebih' : 'kurang'} ${nilai(l, Math.abs(r.delta))} · sistem ${nilai(l, r.bal - r.delta)}`;
    }
    // angka dan satuannya tidak boleh terpisah baris
    const rapat = (t) => t.replace(/(\d) /g, '$1\u00a0');
    return [namaBarang(s, l.item), l.parts.length ? rapat(tulisParts(l.parts)) : '0', rapat(nilai(l, l.base)), [selisih, extra].filter(Boolean).join(' · ')];
  });
  const batalkan = () => {
    const isian = { alasan: '' };
    dialog(`Batalkan catatan #${d.no}?`, h('div', {},
      h('p', {}, 'Catatan tetap terlihat dengan tanda batal. Stoknya dikembalikan seperti sebelum catatan ini.'),
      field('Alasan batal', teks('alasan', isian, 'alasan', { maxlength: '200' }))),
    [['Batalkan catatan', () => dalamDialog(async () => { await app.repo.batal(d.id, isian.alasan); hooks.kabar(`Catatan #${d.no} dibatalkan.`); await hooks.render(); }), 'btn--danger']], 'Tidak jadi');
  };
  return [
    judul(`Catatan #${d.no}`),
    h('p', {}, h('strong', {}, judulCatatan(s, d))),
    h('p', {}, [tulisHari(d.day), d.note].filter(Boolean).join(' · ')),
    d.void ? peringatan(`DIBATALKAN pada ${tulisHari(d.void.day)}: ${d.void.reason}`) : null,
    jalan ? note('Status: DI JALAN. Stok sudah keluar dari asal, belum masuk ke tujuan.') : null,
    terima ? note(`Sudah diterima, `, h('a', { href: `#/c/${terima.id}` }, `catatan #${terima.no}`), '.') : null,
    asal ? hint('Penerimaan untuk ', h('a', { href: `#/c/${asal.id}` }, `kiriman #${asal.no}`), '.') : null,
    d.paket ? hint(`${d.paket.n} paket${d.paket.label ? ` "${d.paket.label}"` : ''}, tiap paket: ${d.paket.isi.map((l) => `${namaBarang(s, l.item)} ${tulisParts(l.parts)}`).join(', ')}.`) : null,
    table(`Isi catatan #${d.no}`, ['Barang', 'Dicatat', 'Satuan dasar', 'Keterangan'], rows, ['', 'angka', 'angka', 'lebar']),
    actions(
      jalan ? link('Terima kiriman', `#/terima/${d.id}`, 'btn--primary', { id: 'terima' }) : null,
      button('Salin jadi catatan baru', () => salin(s, d), '', { id: 'salin' }),
      d.void ? null : button('Batalkan', batalkan, 'btn--danger', { id: 'batalkan' })),
    d.void ? null : d.type === 'pindah' ? cetakPindah(s, d) : null,
    !d.void && d.paket ? cetakPaket(s, d) : null,
  ];
}

function cetakPindah(s, d) {
  const titip = s.places.get(d.to)?.type === 'titipan';
  const c = draf(`cetak:${d.id}`, () => ({ due: d.due, label: '1', baris: d.lines.map((l) => ({ kondisi: '', ket: l.ket })) }));
  return section('Cetak',
    h('details', { open: true }, h('summary', {}, 'Berita acara serah terima (2 lembar A4)'),
      field('Tanggal kembali (boleh kosong)', teks('ba-kembali', c, 'due', { type: 'date' })),
      d.lines.map((l, i) => h('fieldset', {}, h('legend', {}, namaBarang(s, l.item)),
        field('Kondisi', teks(`ba-kondisi-${i}`, c.baris[i], 'kondisi', { maxlength: '60' })),
        field('Keterangan', teks(`ba-ket-${i}`, c.baris[i], 'ket', { maxlength: '100' })))),
      actions(button('Cetak berita acara', () => cetakBeritaAcara(s, d, c), 'btn--primary', { id: 'cetak-ba' }))),
    titip ? h('div', {}, field('Label per barang', teks('label-n', c, 'label', { inputmode: 'numeric', maxlength: '2' })),
      actions(button('Cetak label titipan', () => cetakLabel(s, d, c), '', { id: 'cetak-label' }))) : null);
}

export function viewTerima(s, [id]) {
  const d = s.docs.find((x) => x.id === id);
  if (!d || d.type !== 'pindah' || d.mode !== 'kirim') return [judul('Kiriman tidak ada'), link('Ke Catat', '#/catat', 'btn--primary')];
  if (d.void || s.buku.diterima.has(id)) return [judul(`Kiriman #${d.no}`), note(d.void ? 'Kiriman ini sudah dibatalkan.' : 'Kiriman ini sudah diterima.'), link('Lihat catatan', `#/c/${id}`, 'btn--primary')];
  const nama = `terima:${id}`;
  const f = draf(nama, () => ({ key: idBaru(), day: '', note: '', baris: d.lines.map(() => ({ text: '', alasan: '' })) }));
  return [
    judul(`Terima kiriman #${d.no}`),
    hint(`${namaLokasi(s, d.place)} ke ${namaLokasi(s, d.to)}, dikirim ${tulisHari(d.day)}. Isi jumlah yang benar-benar datang. Yang kurang wajib diberi alasan.`),
    actions(button('Semua datang utuh', () => { d.lines.forEach((l, i) => { f.baris[i].text = isiJumlah(l.parts); }); simpanIsian(); hooks.render(); }, '', { id: 'utuh' })),
    formulir(async () => {
      const hasil = await app.repo.terima({ key: f.key, ref: id, day: f.day, note: f.note, lines: f.baris });
      buangDraf(nama);
      tersimpan(hasil);
    }, 'Simpan penerimaan',
    d.lines.map((l, i) => h('fieldset', {}, h('legend', {}, namaBarang(s, l.item)),
      h('p', { class: 'hint' }, `Dikirim ${s.items.has(l.item) ? lengkap(s.items.get(l.item), l.base) : ''}`),
      field('Datang', teks(`datang-${i}`, f.baris[i], 'text', { maxlength: '80' })),
      field('Alasan kalau kurang', teks(`alasan-${i}`, f.baris[i], 'alasan', { maxlength: '200' })))),
    isianTanggal(f)),
  ];
}

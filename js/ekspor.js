// Judul catatan dan isi CSV. Murni.
import { isiAngka, tulisAngka, tulisParts, kunci } from './angka.js';
import { csv } from './teks.js';
import { saldoDi, pasang } from './buku.js';

export const JUDUL = { awal: 'Stok awal', masuk: 'Barang masuk', keluar: 'Keluar', rusak: 'Rusak atau hilang', pindah: 'Pindah', terima: 'Terima kiriman', hitung: 'Hitung fisik', lapor: 'Laporan gerai', setor: 'Setoran gerai' };
export const TIPE = { toko: 'Toko', gudang: 'Gudang', titipan: 'Gerai titipan' };
export const namaLokasi = (s, id) => s.places.get(id)?.name || '(lokasi rusak)';
export const namaBarang = (s, id) => s.items.get(id)?.name || '(barang rusak)';

export function judulCatatan(s, d) {
  if (d.type === 'pindah') {
    const titip = s.places.get(d.to)?.type === 'titipan';
    return `${titip ? 'Titip' : 'Pindah'} ${namaLokasi(s, d.place)} ke ${namaLokasi(s, d.to)}`;
  }
  if (d.paket) return `Paket hadiah (${d.paket.n}) dari ${namaLokasi(s, d.place)}`;
  return `${JUDUL[d.type]} ${d.type === 'terima' ? 'di' : '·'} ${namaLokasi(s, d.place)}`;
}

export const KOLOM = ['kode', 'nama', 'kategori', 'satuan dasar', 'utuh', 'satuan 2', 'isi 2', 'satuan 3', 'isi 3', 'satuan 4', 'isi 4', 'batas minimum', 'catatan', 'lokasi', 'jenis lokasi', 'jumlah'];

const definisi = (it) => [it.code, it.name, it.cat, it.base, it.whole ? 'ya' : 'tidak',
  ...[0, 1, 2].flatMap((i) => (it.units[i] ? [it.units[i].name, isiAngka(it.units[i].size)] : ['', ''])), it.min ? isiAngka(it.min) : '', it.note];
// Angka minus (hanya bisa dari catatan rusak) ditulis apa adanya supaya impor menolaknya, bukan diam-diam jadi 0.
const angka = (n) => (n < 0 ? `-${isiAngka(-n)}` : isiAngka(n));

export function csvStok(s) {
  const rows = [KOLOM];
  for (const it of s.items.values()) {
    if (it.arch) continue;
    const isi = [...s.places.values()].map((p) => [p, saldoDi(s.buku, it.id, p.id)]).filter(([, n]) => n);
    if (!isi.length) rows.push([...definisi(it), '', '', '']);
    for (const [p, n] of isi) rows.push([...definisi(it), p.name, p.type, angka(n)]);
  }
  return csv(rows);
}
export function csvContoh() {
  return csv([KOLOM,
    ['SMN40', 'Semen abu 40 kg', 'Bahan', 'kg', 'tidak', 'sak', '40', '', '', '', '', '200', '', 'Toko', 'toko', '400'],
    ['SMN40', 'Semen abu 40 kg', 'Bahan', 'kg', 'tidak', 'sak', '40', '', '', '', '', '200', '', 'Gudang', 'gudang', '2000'],
    ['CAT5', 'Cat tembok 5 kg putih', 'Cat', 'kaleng', 'ya', 'dus', '4', '', '', '', '', '8', 'rak depan', 'Toko', 'toko', '12'],
  ]);
}
export function csvJalan(s) {
  return csv([['nomor catatan', 'tanggal kirim', 'dari', 'ke', 'kode', 'nama', 'jumlah', 'satuan dasar'],
    ...s.buku.jalan.map((j) => [j.doc.no, j.doc.day, namaLokasi(s, j.doc.place), namaLokasi(s, j.doc.to), s.items.get(j.item)?.code, namaBarang(s, j.item), angka(j.base), s.items.get(j.item)?.base])]);
}
export function csvCatatan(s) {
  const rows = [['nomor', 'tanggal', 'jenis', 'lokasi', 'tujuan', 'kode', 'nama', 'jumlah diketik', 'jumlah satuan dasar', 'satuan dasar', 'kurang di jalan', 'alasan', 'keterangan baris', 'keterangan', 'batal', 'alasan batal', 'sudah ikut hitung fisik']];
  for (const d of s.docs) {
    for (const l of d.lines) {
      const it = s.items.get(l.item);
      rows.push([d.no, d.day, d.type === 'lapor' ? `lapor ${l.aksi}` : d.type, namaLokasi(s, d.place), d.to ? namaLokasi(s, d.to) : '', it?.code, it?.name, tulisParts(l.parts), angka(l.base), it?.base,
        l.kurang ? angka(l.kurang) : '', l.alasan, l.ket, d.note, d.void ? 'ya' : '', d.void?.reason, l.hitung ? noHitung(s, l.hitung) : '']);
    }
  }
  return csv(rows);
}

export function ketKartu(s, d, placeId) {
  let k = JUDUL[d.type];
  if (d.type === 'pindah') k = d.place === placeId ? `Pindah ke ${namaLokasi(s, d.to)}` : `Pindah dari ${namaLokasi(s, d.place)}`;
  if (d.type === 'lapor') k = d.place === placeId ? 'Laporan gerai' : `Kembali dari ${namaLokasi(s, d.place)}`;
  return d.note ? `${k}: ${d.note}` : k;
}
export const noHitung = (s, id) => s.docs.find((d) => d.id === id)?.no || '?';
// Baris kartu stok satu barang di satu lokasi.
export const kartuStok = (s, item, place) => (s.buku.riwayat.get(pasang(item, place)) || []).map((r) => ({
  day: r.day, no: r.no, id: r.doc.id, ket: r.sudah ? `Sudah ikut hitung fisik #${noHitung(s, r.sudah)}` : ketKartu(s, r.doc, place), masuk: r.delta > 0 ? r.delta : 0, keluar: r.delta < 0 ? -r.delta : 0, saldo: r.bal, hitung: r.doc.type === 'hitung',
}));
export function csvKartu(s, pasangan) {
  const rows = [['kode', 'nama', 'lokasi', 'tanggal', 'nomor', 'keterangan', 'masuk', 'keluar', 'saldo', 'satuan dasar']];
  for (const [item, place] of pasangan) {
    const it = s.items.get(item);
    for (const r of kartuStok(s, item, place)) rows.push([it.code, it.name, namaLokasi(s, place), r.day, r.no, r.ket, r.masuk ? angka(r.masuk) : '', r.keluar ? angka(r.keluar) : '', angka(r.saldo), it.base]);
  }
  return csv(rows);
}
export const teksBelanja = (daftar) => daftar.map((b) => `${b.item.name}: kurang ${tulisAngka(b.kurang)} ${b.item.base} (ada ${tulisAngka(b.milik)}, minimum ${tulisAngka(b.item.min)})`).join('\n');
export const cocokCari = (it, q) => { const k = kunci(q); return !k || kunci(`${it.name} ${it.code} ${it.cat}`).includes(k); };

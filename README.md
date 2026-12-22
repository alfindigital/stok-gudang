# Stok Gudang

Catatan stok untuk toko dan gudang kecil, termasuk toko bangunan. Berjalan di browser, di satu perangkat, tanpa server dan tanpa akun.

**Coba langsung:** https://stok-gudang.pages.dev

Aplikasi ini hanya mencatat jumlah barang. Tidak ada harga atau uang di dalamnya.
Aplikasi ini bukan pembukuan pajak dan tidak menghitung nilai persediaan.

## Yang bisa dilakukan

- Barang dengan satuan dasar dan sampai 3 satuan lain (1 sak = 40 kg). Jumlah boleh digabung: "3 sak + 12 kg".
- Lokasi: toko, gudang, dan gerai titipan.
- Catatan: stok awal, masuk, keluar, rusak atau hilang, pindah, dan hitung fisik (opname).
- Pindah langsung sampai, atau kirim dulu lalu diterima. Yang kurang saat diterima wajib diberi alasan.
- Permintaan antar cabang, termasuk tempel teks pesanan.
- Titipan gerai: dititip, terjual, dikembalikan, rusak, sisa, dan jumlah yang sudah disetor.
- Cetak berita acara dua lembar, label titipan, paket hadiah berkode, dan kartu stok.
- Impor barang dan stok awal dari CSV. Ekspor CSV.
- Daftar belanja untuk barang di bawah batas minimum.
- Tetap bisa dibuka tanpa internet sesudah pernah dibuka sekali.

## Aturan hitungan

- Stok tidak boleh minus, pada tanggal mana pun. Catatan yang membuatnya minus ditolak seluruhnya.
- Jumlah disimpan sampai tiga angka di belakang koma. Hasil yang tidak pas ditolak, tidak dibulatkan.
- Angka seperti "1.500" bisa berarti dua hal. Aplikasi menolaknya dan meminta ditulis jelas.
- Isi satuan boleh diganti. Catatan lama tetap memakai isi saat dicatat.
- Tanggal depan ditolak. Tanggal mundur boleh, kecuali lebih awal dari hitung fisik terakhir untuk barang dan lokasi itu.
- Tanggal wajib diisi. Tanggal yang belum lengkap atau tidak ada di kalender ditolak, tidak diganti hari ini.
- Lokasi tidak diisi sendiri kalau pilihannya lebih dari satu. Barang yang dikembalikan gerai hanya bisa masuk ke toko atau gudang.
- **Terima kiriman sesudah hitung fisik.** Kalau tujuan sudah dihitung sejak barang dikirim, aplikasi bertanya apakah barangnya sudah ikut terhitung. Jawab "Ya" berarti stok tujuan tidak bertambah lagi. Selama penerimaan itu berlaku, hitungan yang dirujuk tidak bisa dibatalkan.
- **Urutan pada tanggal yang sama** mengikuti urutan dimasukkan. Catatan yang dimasukkan sesudah hitung fisik, dengan tanggal hari hitung itu, berlaku sesudah hitungan.
- Catatan tidak dihapus, hanya dibatalkan. Pembatalan ditolak kalau membuat stok minus atau sudah tertutup hitung fisik.
- Di hitung fisik, isian kosong berarti belum dihitung, bukan 0. Barang yang bergerak sesudah dihitung harus dihitung ulang.
- Barang di jalan tetap masuk total barang.
- Di daftar Stok, saring lokasi menampilkan barang yang ada di sana. Yang kosong bisa dicari atau ditampilkan lewat kotak centang.
- Tanggal kembali titipan dihitung dari yang paling lama dititip: terjual, kembali, dan rusak mengurangi titipan tertua lebih dulu.

## Telegram dan WhatsApp

Tidak tersambung ke Telegram atau WhatsApp dan tidak mengirim apa pun. "Tempel permintaan" hanya membaca teks yang kamu tempel.
Persetujuan permintaan bukan pengamanan login: siapa pun yang memegang perangkat bisa menekannya.

## Data dan cadangan

Data hanya ada di browser ini. Menghapus data situs berarti data hilang.
Unduh cadangan (berkas .json) secara rutin dari menu Data. Berkas itu tidak dikunci kata sandi.

Memulihkan cadangan mengganti semua data, bukan menggabung. Catatan yang rusak dipisahkan dan disebut, dan stok yang terpengaruh ditandai.

Batasnya 3.000 barang, 20 lokasi, dan 60.000 baris catatan. Peringatan muncul sejak 90%.
Impor CSV menerima sampai 60.000 baris. Berkas besar butuh beberapa detik, dan halaman memberi tanda sedang bekerja.

Pengingat cadangan muncul sesudah 100 barang dan baris catatan baru, atau kalau ada perubahan dan cadangan terakhir lebih dari 7 hari.

## Menjalankan sendiri

Perlu Node.js. Tidak ada dependensi dan tidak ada proses build.

```
npm start   # buka http://localhost:8181
npm test    # tes di dua zona waktu
```

Untuk memasangnya di hosting statis, unggah seluruh isi folder. Berkas `_headers` berisi aturan keamanan untuk Cloudflare Pages.
Kalau ada berkas aplikasi yang diubah, naikkan `VERSI` di `sw.js`.

## Lisensi

MIT. Lihat berkas `LICENSE`.

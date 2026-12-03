# Activity Diagram – Summit Rental & Store

Diagram aktivitas dalam teks (Mermaid, otomatis tampil di GitHub, GitLab, dan VS Code).
Notasi: `([ ])` awal/akhir · `[ ]` aktivitas · `{ }` keputusan · `[/ /]` input/keluaran.

Daftar diagram:
1. Login, Proteksi Rute (Proxy), dan Logout
2. Booking (Admin dan Monitoring Owner)
3. Transaksi Penyewaan (Langsung dan Serah Terima/Pelunasan dari Booking)
4. Cetak Bukti/Struk (Penyewaan dan Penjualan)
5. Pengembalian Barang (Admin dan Monitoring Owner)
6. Transaksi Penjualan (Admin dan Monitoring Owner)
7. Data Barang (Sewa dan Jual, Variasi, dan Unit)
8. Kategori Barang dan Paket Penyewaan
9. Pengelolaan Stok dan Ketersediaan
10. Data Pelanggan
11. Pengeluaran dan Kelola Kategori Pengeluaran
12. Laporan (Keuangan, Penyewaan, Penjualan, Stok, Pelanggan)
13. Kelola Pengguna dan Hak Akses (Khusus Owner)
14. Profil Akun dan Riwayat Aktivitas

---

## 1. Login, Proteksi Rute (Proxy), dan Logout

```mermaid
flowchart TD
    A(["Mulai"]) --> B["Akses root atau URL aplikasi"]
    B --> C{"Akses root '/' ?"}
    C -- Ya --> D["Redirect otomatis ke /login"]
    C -- Tidak --> E{"Supabase terkonfigurasi di proxy?"}
    D --> G["Tampilkan halaman /login dan splash screen 3,55 detik"]
    E -- Tidak --> F["Lewati proteksi server dan jalankan mode lokal/demo"]
    E -- Ya --> H{"Status sesi autentikasi di proxy"}
    H -- "Belum login dan buka /admin/* atau /owner/*" --> D
    H -- "Sudah login dan buka /login" --> I["Resolve peran lalu redirect ke dashboard sesuai peran"]
    H -- "Non-owner buka /owner/*" --> J["Redirect ke /admin/dashboard"]
    H -- "Sesuai izin rute" --> K["Muat halaman tujuan"]
    F --> G
    G --> L[/"Input Email atau Username dan Password, atau klik Pilihan Cepat Masuk Admin/Owner"/]
    L --> M{"Keduanya sudah diisi?"}
    M -- Tidak --> N["Tampilkan pesan wajib diisi"]
    N --> L
    M -- Ya --> O{"Mode autentikasi"}
    O -- Supabase aktif --> P["Jalankan supabase.auth.signInWithPassword"]
    P --> Q{"Autentikasi berhasil?"}
    Q -- Tidak --> R["Tampilkan pesan gagal login"]
    R --> L
    Q -- Ya --> S["Tentukan peran, set cookie summit_user_role, redirect ke dashboard"]
    O -- Fallback lokal --> S
    S --> T{"Peran pengguna"}
    T -- Admin --> U["Dashboard Admin dan menu operasional, master data, pengeluaran, riwayat, profil"]
    T -- Owner --> V["Dashboard Owner dan menu monitoring, master data, pengeluaran, 5 laporan, riwayat, kelola pengguna/hak akses, profil"]
    I --> T
    K --> T
    U --> W["Pengguna menggunakan sistem sesuai hak akses"]
    V --> W
    W --> X{"Klik Keluar pada Sidebar atau MobileMenuPage?"}
    X -- Tidak --> W
    X -- Ya --> Y["Tampilkan Modal Konfirmasi 'Keluar dari Akun?'"]
    Y --> Z{"Pilih tindakan"}
    Z -- Batal --> W
    Z -- "Ya, Keluar" --> AA["Panggil supabase.auth.signOut, hapus cookie peran di Sidebar, redirect ke /login"]
    AA --> AB(["Selesai"])
```

> Catatan implementasi: Saat ini proses login dan logout belum mencatat entri baru ke `riwayatStore` secara otomatis.

---

## 2. Booking (Admin dan Monitoring Owner)

```mermaid
flowchart TD
    A(["Mulai"]) --> B{"Peran pengguna"}
    B -- "Owner (/owner/booking)" --> C["Monitoring daftar booking: cari, filter status, dan rentang tanggal"]
    C --> D["Klik Detail untuk membuka BookingDetailModal"]
    D --> E{"Booking berstatus Selesai dan ingin dibatalkan?"}
    E -- Tidak --> Z(["Selesai"])
    E -- Ya --> F[/"Buka BookingCancellationDialog dan isi alasan wajib minimal 5 karakter"/]
    F --> G["Ubah status ke Dibatalkan, lepas alokasi stok, set DP Hangus jika ada DP, catat riwayat"]
    G --> Z

    B -- "Admin (/admin/booking)" --> H{"Pilih aksi"}
    H -- "Detail" --> I["Buka BookingDetailModal"]
    I --> J{"Status booking"}
    J -- Draft --> K["Klik Lanjutkan Draft ke /admin/booking/baru?id=..."]
    J -- "Selesai dan belum diambil" --> F
    J -- Lainnya --> Z

    H -- "Hapus" --> L["Tampilkan konfirmasi hapus tanpa input alasan"]
    L --> M{"Transaksi terkait sudah diambil?"}
    M -- Ya --> N["Tolak penghapusan"]
    N --> Z
    M -- Tidak --> O["Hapus booking beserta transaksi terkait yang belum diambil"]
    O --> Z

    H -- "Buat (/admin/booking/baru) atau Ubah (?id=...)" --> P{"Transaksi terkait sudah diambil?"}
    P -- Ya --> Q["Tampilkan layar blokir edit karena barang sudah diambil"]
    Q --> Z
    P -- Tidak --> R["Pilih pelanggan atau tambah cepat via NewCustomerModal"]
    R --> S[/"Isi tanggal booking, tanggal mulai sewa, dan durasi hari; tanggal selesai otomatis"/]
    S --> T["Pilih barang di tab Barang satuan atau Paket dengan cek stok real-time per periode"]
    T --> U["Sistem hitung total sewa dan DP wajib: H-2 atau lebih 25 persen, H-1/Hari-H tanpa DP"]
    U --> V[/"Input nominal DP disepakati, DP diterima sekarang, dan metode Tunai/QRIS/Transfer"/]
    V --> W{"Pilih tombol simpan"}
    W -- "Simpan sebagai Draft" --> X{"Pelanggan sudah dipilih?"}
    X -- Tidak --> Y["Tampilkan peringatan pilih pelanggan"]
    Y --> R
    X -- Ya --> AA["Simpan status Draft tanpa mengunci stok"]
    AA --> AB["Tampilkan BookingSuccessModal"]
    W -- "Selesaikan Booking" --> AC{"Pelanggan, keranjang >= 1, durasi >= 1, dan tgl mulai >= tgl booking?"}
    AC -- Tidak --> AD["Tampilkan pesan validasi pada form"]
    AD --> S
    AC -- Ya --> AE["Tampilkan modal konfirmasi simpan booking"]
    AE --> AF["Simpan status Selesai, alokasikan stok, sinkronisasi transaksi belum diambil jika mode ubah"]
    AF --> AB
    AB --> Z
```

---

## 3. Transaksi Penyewaan (Langsung dan Serah Terima/Pelunasan dari Booking)

```mermaid
flowchart TD
    A(["Mulai"]) --> B{"Peran pengguna"}
    B -- "Owner (/owner/transaksi/sewa)" --> C["Monitoring daftar penyewaan read-only: cari dan filter status"]
    C --> D["Klik Detail untuk membuka SewaDetailModal"]
    D --> E{"Cetak Struk?"}
    E -- Ya --> F["Buka PrintReceiptModal, lihat Diagram 4"]
    E -- Tidak --> Z(["Selesai"])
    F --> Z

    B -- "Admin (/admin/transaksi/sewa)" --> G{"Pilih alur atau aksi"}
    G -- "Transaksi langsung (/admin/transaksi/sewa/baru)" --> H["Pilih atau tambah pelanggan via NewCustomerModal"]
    H --> I[/"Isi tanggal sewa, durasi hari (tanggal selesai otomatis s.d. 21.00 WIB), pilih item Barang satuan atau Paket"/]
    I --> J["Sistem cek ketersediaan stok per periode"]
    J --> K[/"Isi Jaminan fisik manual tanpa nomor identitas, metode Tunai/QRIS/Transfer, dan nominal diterima"/]
    K --> L{"Pelanggan, keranjang tidak kosong, dan jaminan fisik terisi?"}
    L -- Tidak --> M["Tampilkan pesan validasi"]
    M --> I
    L -- Ya --> N["Hitung kembalian dan tampilkan modal konfirmasi serah terima"]
    N --> O["Simpan transaksi berstatus Lunas dan Sudah diambil"]
    O --> P["Tampilkan Modal Sukses inline: Cetak Struk, Kembali ke Tabel, atau + Transaksi Baru"]
    P --> E

    G -- "Ubah transaksi belum diambil" --> Q{"Asal transaksi"}
    Q -- Dari booking --> R["Arahkan ke /admin/booking/baru?id=... dan sinkronkan booking serta transaksi"]
    Q -- Langsung --> H
    R --> Z

    G -- "Hapus transaksi langsung belum diambil" --> S["Konfirmasi hapus lalu hapus transaksi dan kembalikan stok"]
    S --> Z

    G -- "Transaksi dari booking (Serah Terima & Pelunasan)" --> T["Klik Serah Terima pada tabel atau SewaDetailModal untuk membuka HandoverModal"]
    T --> U["Tampilkan rincian item, DP booking, dan sisa tagihan"]
    U --> V[/"Isi Jaminan fisik wajib, metode pelunasan Tunai/QRIS/Transfer, dan nominal diterima"/]
    V --> W{"Jaminan terisi dan nominal diterima >= sisa tagihan?"}
    W -- Tidak --> X["Tampilkan pesan validasi pelunasan"]
    X --> V
    W -- Ya --> Y["Hitung kembalian lalu konfirmasi serah terima"]
    Y --> AA["Ubah status Lunas dan Sudah diambil, catat waktu pengambilan aktual, sinkron booking dan riwayat"]
    AA --> F

    G -- "Detail transaksi sudah diambil" --> D
```

---

## 4. Cetak Bukti/Struk (Penyewaan dan Penjualan)

```mermaid
flowchart TD
    A(["Mulai"]) --> B["Buka popup cetak dari Modal Sukses, HandoverModal, SewaDetailModal, atau JualDetailModal"]
    B --> C{"Jenis transaksi"}

    C -- "Penyewaan (PrintReceiptModal)" --> D[/"Pilih ukuran kertas 58mm, 80mm, atau A4 serta jumlah salinan 1-10"/]
    D --> E[/"Centang isi struk: Nama Kasir, Rincian Pembayaran, Syarat dan Ketentuan"/]
    E --> F["Tampilkan pratinjau struk secara langsung"]
    F --> G{"Pilih aksi"}
    G -- "Cetak Sekarang" --> H["Jalankan window.print() untuk mencetak"]
    G -- "Unduh TXT / PDF" --> I["Unduh berkas teks Struk-{kode}.txt ke perangkat"]
    G -- Tutup --> Z(["Selesai"])

    C -- "Penjualan (PrintReceiptJualModal)" --> J[/"Pilih ukuran kertas 58mm, 80mm, atau A4 serta jumlah salinan 1-5"/]
    J --> K[/"Centang isi opsional: Nama Kasir dan Catatan/Terima Kasih; subtotal, diskon, total, bayar, kembalian selalu tampil"/]
    K --> L["Tampilkan pratinjau struk penjualan secara langsung"]
    L --> M{"Pilih aksi"}
    M -- "Cetak Sekarang atau Unduh PDF" --> H
    M -- Tutup --> Z

    H --> Z
    I --> Z
```

---

## 5. Pengembalian Barang (Admin dan Monitoring Owner)

```mermaid
flowchart TD
    A(["Mulai"]) --> B["Buka menu Pengembalian yang memuat transaksi dengan statusPengambilan Sudah diambil"]
    B --> C["Sistem hitung status masa sewa dari selisih hari kalender terhadap tglSelesai"]
    C --> D["Cari atau filter status: Semua, Belum Selesai, Hanya Terlambat, atau Sudah Selesai"]
    D --> E{"Peran pengguna"}

    E -- "Owner (/owner/pengembalian)" --> F["Monitoring daftar pengembalian dan klik Detail untuk melihat SewaDetailModal"]
    F --> Z(["Selesai"])

    E -- "Admin (/admin/pengembalian)" --> G{"Pilih aksi"}
    G -- Detail --> F
    G -- "Catat Kembali atau Lanjutkan (ProsesKembaliModal)" --> H["Tampilkan ringkasan penyewa, daftar item, jadwal kembali, status waktu, dan jaminan tersimpan"]
    H --> I[/"Pilih kondisi pengembalian: Dikembalikan Seluruhnya atau Dikembalikan Sebagian"/]
    I --> J[/"Input opsional Biaya Tambahan/Denda dalam Rp; jika > 0 isi keterangan atau pakai teks denda keterlambatan"/]
    J --> K[/"Atur centang serahkan kembali jaminan fisik (otomatis tercentang saat Seluruhnya) dan catatan pemeriksaan opsional"/]
    K --> L["Simpan pengembalian"]
    L --> M["Akumulasikan biayaTambahan ke totalTagihan jika > 0, perbarui statusJaminan, dan catat riwayat transaksi"]
    M --> N{"Kondisi pengembalian"}
    N -- "Dikembalikan Sebagian" --> O["Status tetap Sebagian dan tetap tampil di antrean untuk dilanjutkan kembali"]
    N -- "Dikembalikan Seluruhnya" --> P["Set statusOperasional = Selesai dan lepaskan alokasi stok"]
    O --> Z
    P --> Z
```

---

## 6. Transaksi Penjualan (Admin dan Monitoring Owner)

```mermaid
flowchart TD
    A(["Mulai"]) --> B{"Peran pengguna"}
    B -- "Owner (/owner/transaksi/jual)" --> C["Monitoring daftar penjualan read-only: cari, filter status dan metode"]
    C --> D["Klik Detail untuk membuka JualDetailModal"]
    D --> E{"Cetak Struk?"}
    E -- Ya --> F["Buka PrintReceiptJualModal, lihat Diagram 4"]
    E -- Tidak --> Z(["Selesai"])
    F --> Z

    B -- "Admin (/admin/transaksi/jual)" --> G{"Pilih aksi"}
    G -- Detail --> D
    G -- "Hapus (JualDeleteModal)" --> H["Konfirmasi hapus lalu hapus transaksi dan kembalikan stok produk jual"]
    H --> Z

    G -- "Buat (/admin/transaksi/jual/baru) atau Ubah (?edit=...)" --> I[/"Atur tanggal transaksi; pelanggan opsional (Pelanggan Umum walk-in, pilih pelanggan, atau + Pelanggan baru)"/]
    I --> J["Cari, filter kategori/stok, atau urutkan katalog produk jual"]
    J --> K["Tambah produk ke keranjang dan atur jumlah; item habis dinonaktifkan"]
    K --> L{"Jumlah melebihi sisa stok real-time?"}
    L -- Ya --> M["Tampilkan peringatan stok dan batasi jumlah"]
    M --> K
    L -- Tidak --> N[/"Hitung subtotal otomatis, input opsional Diskon manual dalam Rp, hitung total"/]
    N --> O[/"Pilih metode Tunai/QRIS/Transfer dan input nominal diterima"/]
    O --> P{"Keranjang tidak kosong dan nominal diterima >= total?"}
    P -- Tidak --> Q["Tampilkan pesan error validasi"]
    Q --> O
    P -- Ya --> R["Hitung kembalian dan tampilkan modal konfirmasi"]
    R --> S["Simpan transaksi status Selesai dan potong atau sesuaikan selisih stok produk jual"]
    S --> T["Tampilkan Modal Sukses inline: Cetak Struk, Kembali ke Tabel, atau + Transaksi Baru"]
    T --> E
```

---

## 7. Data Barang (Sewa dan Jual, Variasi, dan Unit)

```mermaid
flowchart TD
    A(["Mulai"]) --> B["Buka menu Data Barang (/admin/barang atau /owner/barang)"]
    B --> C["Cari atau filter kategori dan jenis barang"]
    C --> D{"Pilih aksi"}

    D -- "Tambah (/barang/form) atau Ubah (/barang/form?edit=...)" --> E["Pilih jenis: Barang Sewa atau Barang Jual"]
    E --> F[/"Unggah foto opsional (gambar <= 5 MB), isi Nama produk, Kode produk, Kategori, Spesifikasi, Deskripsi"/]
    F --> G{"Jenis barang"}
    G -- "Barang Jual" --> H[/"Kelola 1 atau lebih variasi: spesifikasi, harga jual, stok awal, batas min, satuan (pcs/unit/tabung/kaleng), SKU otomatis"/]
    G -- "Barang Sewa" --> I["Centang spesifikasi bawaan (Merek, Ukuran, Kapasitas, Jenis) dan tambah + Spesifikasi lain tanpa batas selama unik"]
    I --> J[/"Isi baris variasi sesuai kolom aktif: nilai spesifikasi, harga sewa/hari, jumlah unit; kode unit 3 digit otomatis"/]
    H --> K{"Nama produk dan Kode produk terisi?"}
    J --> K
    K -- Tidak --> L["Tampilkan pesan wajib diisi"]
    L --> F
    K -- Ya --> M["Simpan produk dan variasi ke barangStore lalu kembali ke daftar barang"]
    M --> Z(["Selesai"])

    D -- "Detail Barang (/barang/[kode])" --> N["Lihat ringkasan variasi, KPI estimasi, dan riwayat stok lokal"]
    N --> O{"Aksi di Detail Barang"}
    O -- Ubah --> E
    O -- "+ Tambah unit" --> P[/"Pilih variasi dan jumlah 1-100 dengan preview kode unit lanjutan lalu simpan"/]
    O -- "Buka Detail Unit" --> Q["Buka halaman Detail Unit (/barang/[kode]/unit/[unit])"]
    P --> Z

    Q --> R["Cari atau filter unit berdasarkan kondisi"]
    R --> S{"Aksi pada Detail Unit"}
    S -- Detail --> T["Lihat detail fisik dan alokasi unit"]
    S -- "Ubah kondisi" --> U[/"Pilih 1 dari 6 kondisi (Tersedia, Disewa, Dicuci, Persiapan, Rusak, Perawatan) dan catatan -> simpan ke localStorage"/]
    S -- "+ Tambah unit" --> V[/"Input jumlah 1-100, pilih kondisi awal (Tersedia/Persiapan/Perawatan) dan catatan -> simpan"/]
    T --> Z
    U --> Z
    V --> Z

    D -- Hapus --> W["Konfirmasi hapus barang"]
    W --> X{"Produk terkait transaksi aktif?"}
    X -- Ya --> Y["Tolak penghapusan dan tampilkan pesan peringatan"]
    X -- Tidak --> AA["Hapus produk dari barangStore"]
    Y --> Z
    AA --> Z
```

---

## 8. Kategori Barang dan Paket Penyewaan

```mermaid
flowchart TD
    A(["Mulai"]) --> B{"Pilih modul (sama untuk Admin dan Owner)"}

    B -- "Kategori Barang (/kategori)" --> C["Cari kategori barang pada daftar"]
    C --> D{"Pilih aksi"}
    D -- "Tambah atau Ubah (FormKategoriModal)" --> E[/"Input Nama Kategori wajib dan Deskripsi opsional"/]
    E --> F{"Nama tidak kosong dan belum dipakai kategori lain?"}
    F -- Tidak --> G["Tampilkan pesan validasi pada modal"]
    G --> E
    F -- Ya --> H["Simpan kategori, sinkronkan nama ke barang terkait saat ubah nama, dan catat Riwayat Aktivitas"]
    H --> Z(["Selesai"])

    D -- "Hapus (DeleteKategoriModal)" --> I{"Masih ada barang yang memakai kategori ini?"}
    I -- Ya --> J["Tampilkan dialog blokir 'Kategori Tidak Dapat Dihapus'"]
    J --> Z
    I -- Tidak --> K["Konfirmasi hapus kategori lalu hapus dan catat Riwayat Aktivitas"]
    K --> L["Tampilkan banner atas dengan tombol Urungkan (Undo)"]
    L --> M{"Klik Urungkan?"}
    M -- Ya --> N["Pulihkan kategori dan catat pemulihan ke Riwayat Aktivitas"]
    M -- Tidak --> Z
    N --> Z

    B -- "Paket Penyewaan (/paket)" --> O["Cari dan filter status paket: Semua, Aktif, atau Nonaktif"]
    O --> P{"Pilih aksi"}
    P -- "Aktifkan atau Nonaktifkan" --> Q["Ubah status paket secara instan dan tampilkan notifikasi"]
    Q --> Z
    P -- "Tambah atau Detail/Ubah (/paket/form)" --> R[/"Unggah foto (<= 5 MB) atau URL eksternal; kode PKT-xxx otomatis; isi Nama, Harga/Hari, Status, Deskripsi"/]
    R --> S["Tambah atau ubah qty barang penyusun lewat modal pemilih khusus Barang Sewa"]
    S --> T{"Nama terisi, harga > 0, dan minimal 1 barang penyusun?"}
    T -- Tidak --> U["Tampilkan pesan validasi"]
    U --> R
    T -- Ya --> V["Simpan paket ke barangStore lalu kembali ke daftar paket"]
    V --> Z
```

---

## 9. Pengelolaan Stok dan Ketersediaan

```mermaid
flowchart TD
    A(["Mulai"]) --> B["Buka Stok dan Ketersediaan (/admin/stok atau /owner/stok)"]
    B --> C{"Pilih tab"}

    C -- "Barang Sewa" --> D["Lihat KPI stok sewa dan pilih fitur"]
    D --> E{"Aksi pada tab Barang Sewa"}
    E -- "Cek Ketersediaan" --> F[/"Pilih tanggal mulai, tanggal selesai, dan paket atau variasi lalu klik Periksa"/]
    F --> G["Tampilkan tabel kebutuhan penyusun dengan status Cukup atau Kurang"]
    G --> Z(["Selesai"])

    E -- "Ringkasan per Variasi" --> H["Cari atau filter spesifikasi lalu klik Detail Unit (lihat Diagram 7)"]
    H --> Z

    E -- "Unit Individual (Perhatian Operasional)" --> I{"Aksi langsung pada unit"}
    I -- "Tandai siap" --> J["Ubah kondisi unit langsung menjadi Tersedia"]
    I -- "Ubah kondisi" --> K[/"Pilih 1 dari 6 kondisi dan isi catatan pada modal lalu simpan"/]
    I -- "Detail Unit" --> H
    J --> Z
    K --> Z

    E -- "+ Tambah stok" --> L["Arahkan ke halaman /barang/form"]
    L --> Z

    C -- "Barang Jual" --> M["Lihat KPI stok jual, status Aman/Menipis/Habis, dan Riwayat Penyesuaian Stok"]
    M --> N{"Aksi pada tab Barang Jual"}
    N -- "+ Tambah barang jual" --> O["Arahkan ke /barang/form?jenis=jual"]
    N -- "Penyesuaian stok" --> P
    O --> Z

    E -- "Penyesuaian stok" --> P["Buka Modal Penyesuaian Stok (tersedia untuk variasi Sewa dan Jual)"]
    P --> Q[/"Pilih item variasi, jenis (Tambah Stok, Kurangi Stok, atau Koreksi Opname), jumlah, dan alasan"/]
    Q --> R["Perbarui stok pada barangStore, catat ke Riwayat Aktivitas dan Riwayat Penyesuaian Stok"]
    R --> Z
```

---

## 10. Data Pelanggan

```mermaid
flowchart TD
    A(["Mulai"]) --> B["Buka Data Pelanggan read-only (/admin/pelanggan atau /owner/pelanggan)"]
    B --> C["Cari berdasarkan kode, nama, telepon, atau alamat dan navigasi paginasi"]
    C --> D["Klik Detail pada baris pelanggan (/pelanggan/[id])"]
    D --> E{"Data pelanggan ditemukan?"}
    E -- Tidak --> F["Tampilkan pesan Data Pelanggan Tidak Ditemukan"]
    F --> Z(["Selesai"])
    E -- Ya --> G["Tampilkan profil, 4 KPI (termasuk Tingkat Loyalitas otomatis), dan riwayat transaksi"]
    G --> H["Filter riwayat transaksi: Semua, Sewa, atau Jual"]
    H --> I{"Klik kode transaksi atau tombol Detail?"}
    I -- Tidak --> Z
    I -- Ya --> J["Buka Modal Ringkasan Transaksi: rincian item, periode, jaminan, DP, metode, dan total"]
    J --> Z
```

---

## 11. Pengeluaran dan Kelola Kategori Pengeluaran

```mermaid
flowchart TD
    A(["Mulai"]) --> B["Buka menu Pengeluaran (/admin/pengeluaran atau /owner/pengeluaran)"]
    B --> C["Filter periode (validasi tgl akhir >= tgl mulai), cari teks, chip status bayar, dan kategori"]
    C --> D{"Pilih aksi"}

    D -- "Tandai dibayar atau Batalkan bayar" --> E["Perbarui status bayar pengeluaran secara instan dan catat riwayat"]
    E --> Z(["Selesai"])

    D -- "Hapus dari daftar" --> F["Hapus pengeluaran langsung dan tampilkan toast dengan tombol Urungkan"]
    F --> G{"Klik Urungkan pada toast?"}
    G -- Ya --> H["Pulihkan data pengeluaran"]
    G -- Tidak --> Z
    H --> Z

    D -- "Catat (/pengeluaran/form) atau Ubah (?id=...)" --> I["Tampilkan form pengeluaran dan panel samping Riwayat perubahan"]
    I --> J[/"Isi keterangan, pilih kategori aktif, tanggal, dan nominal > 0"/]
    J --> K{"Status pembayaran"}
    K -- "Sudah dibayar" --> L[/"Pilih metode Tunai/Transfer/QRIS dan tanggal bayar"/]
    K -- "Belum dibayar" --> M[/"Input opsional tanggal jatuh tempo"/]
    L --> N[/"Isi informasi pendukung dan lampiran opsional (gambar/PDF)"/]
    M --> N
    N --> O{"Keterangan, kategori, tanggal terisi dan nominal > 0?"}
    O -- Tidak --> P["Tampilkan pesan error inline"]
    P --> J
    O -- Ya --> Q["Simpan pengeluaran, catat riwayat perubahan, tampilkan banner sukses"]
    Q --> Z
    I --> R{"Hapus dari halaman edit?"}
    R -- Ya --> S["Konfirmasi 2 langkah 'Ya, Hapus' lalu hapus permanen dan kembali ke daftar"]
    S --> Z

    D -- "Kelola kategori (KelolaKategoriModal)" --> T{"Aksi kategori pengeluaran"}
    T -- Tambah --> U[/"Input nama kategori baru (wajib dan unik) lalu simpan"/]
    T -- "Ubah nama" --> V[/"Input nama baru (wajib dan unik) -> simpan dan sinkronkan ke pengeluaran terkait"/]
    T -- "Aktif/Nonaktif" --> W["Toggle status kategori Aktif atau Nonaktif"]
    T -- Hapus --> X{"Sudah dipakai oleh pengeluaran?"}
    X -- Ya --> Y["Tolak penghapusan dengan pesan error dan saran nonaktifkan"]
    X -- Tidak --> AA["Hapus langsung dan tampilkan banner Urungkan di dalam modal"]
    U --> T
    V --> T
    W --> T
    Y --> T
    AA --> AB{"Klik Urungkan di modal?"}
    AB -- Ya --> AC["Pulihkan kategori"]
    AB -- Tidak --> T
    AC --> T
```

---

## 12. Laporan (Keuangan, Penyewaan, Penjualan, Stok, Pelanggan)

```mermaid
flowchart TD
    A(["Mulai"]) --> B{"Pengguna masuk sebagai Owner melalui proteksi proxy?"}
    B -- Tidak --> C["Redirect non-owner ke /admin/dashboard"]
    C --> Z(["Selesai"])
    B -- Ya --> D["Pilih jenis laporan: Keuangan, Penyewaan, Penjualan, Stok, atau Pelanggan"]
    D --> E{"Jenis periode"}
    E -- Harian --> F[/"Pilih tanggal (dibatasi otomatis max hari ini) atau navigasi < >"/]
    E -- Bulanan --> G[/"Pilih bulan (12 bulan terakhir hingga bulan ini) atau navigasi < >"/]
    F --> H["Terapkan filter khusus laporan bila ada (status, cari, metode, kategori, kondisi, atau urutan)"]
    G --> H
    H --> I{"Pilih aksi"}

    I -- "Detail laporan (Keuangan, Penyewaan, Penjualan, Stok)" --> J["Buka /owner/laporan/detail untuk rincian tabel, ubah periode/filter, Cetak, atau Unduh"]
    J --> H

    I -- "Detail baris pada Laporan Pelanggan" --> K{"Pelanggan terdaftar?"}
    K -- Ya --> L["Buka halaman Detail Pelanggan (/owner/pelanggan/[id])"]
    K -- Tidak --> M["Buka WalkInDetailModal untuk riwayat transaksi periode terpilih"]
    L --> H
    M --> H

    I -- "Cetak (CetakLaporanModal)" --> N[/"Pilih kertas A4/Letter, orientasi Potret/Lanskap, salinan 1-10, serta isi: Ringkasan, Rincian, Kop/TTD"/]
    N --> O{"Ringkasan atau Rincian tercentang?"}
    O -- Tidak --> P["Tombol Cetak sekarang dinonaktifkan"]
    P --> N
    O -- Ya --> Q["Lihat pratinjau lalu jalankan window.print()"]
    Q --> H

    I -- "Unduh (UnduhLaporanModal)" --> R[/"Pilih format PDF, Excel (.xls), atau CSV"/]
    R --> S{"Format CSV?"}
    S -- Ya --> T["Otomatis kunci isi ke Rincian saja dan buat nama berkas otomatis"]
    S -- Tidak --> U[/"Pilih isi (Ringkasan & rincian atau Rincian saja) dan buat nama berkas otomatis"/]
    T --> V["Unduh berkas .csv langsung"]
    U --> W{"Format PDF atau Excel (.xls)?"}
    W -- "Excel (.xls)" --> X["Unduh berkas .xls langsung"]
    W -- PDF --> Y["Jalankan window.print() untuk Simpan sebagai PDF"]
    V --> H
    X --> H
    Y --> H

    I -- Selesai --> Z
```

> Catatan implementasi: Pada menu Hak Akses terdapat pengaturan izin khusus laporan per pengguna Admin, tetapi di tingkat rute/navigasi saat ini seluruh `/owner/laporan/*` masih khusus `owner`.

---

## 13. Kelola Pengguna dan Hak Akses (Khusus Owner)

```mermaid
flowchart TD
    A(["Mulai"]) --> B{"Pilih menu (khusus Owner)"}

    B -- "Daftar Pengguna (/owner/pengguna)" --> C["Cari dan filter berdasarkan Peran serta Status (Aktif/Nonaktif)"]
    C --> D{"Pilih aksi"}
    D -- "+ Tambah akun Admin" --> E[/"Isi nama lengkap, username unik 3-32 karakter, email/WA opsional, password awal >= 8 karakter, wajib ganti password, dan izin khusus awal"/]
    E --> F{"Data dan username valid?"}
    F -- Tidak --> G["Tampilkan pesan validasi pada modal"]
    G --> E
    F -- Ya --> H["Buat akun Admin berstatus Aktif dan catat ke Riwayat Aktivitas"]
    H --> Z(["Selesai"])

    D -- "Ubah akun" --> I[/"Ubah profil atau status Aktif/Nonaktif (Owner utama tidak dapat dinonaktifkan)"/]
    I --> J{"Pilih Reset password?"}
    J -- Ya --> K[/"Input password sementara >= 8 karakter, konfirmasi cocok, dan opsi wajib ganti password"/]
    K --> L["Simpan password baru dan catat ke Riwayat Aktivitas"]
    J -- Tidak --> M["Simpan perubahan akun dan catat ke Riwayat Aktivitas"]
    L --> Z
    M --> Z

    D -- "Hak akses (Admin aktif)" --> N["Buka HakAksesKhususModal"]

    B -- "Hak Akses (/owner/hak-akses)" --> O{"Pilih area pengelolaan"}
    O -- "Matriks Akses per Peran" --> P["Ubah centang izin Admin yang diizinkan (Laporan dan Kelola Pengguna tetap terkunci)"]
    P --> Q{"Aksi matriks"}
    Q -- "Simpan perubahan" --> R["Simpan matriks ke hakAksesStore dan catat ke Riwayat Aktivitas"]
    Q -- "Reset bawaan" --> R
    R --> Z

    O -- "Akses Khusus Pengguna" --> S{"Aksi pada Admin aktif"}
    S -- "+ Akses khusus pengguna atau Ubah" --> N
    N --> T[/"Pilih Admin aktif, centang hingga 5 izin laporan dan pembatalan booking (atau gunakan Pilih semua laporan / Kosongkan)"/]
    T --> U["Simpan izin khusus dan catat ke Riwayat Aktivitas"]
    S -- Cabut --> V["Kosongkan seluruh izin khusus Admin dan catat ke Riwayat Aktivitas"]
    U --> Z
    V --> Z
```

---

## 14. Profil Akun dan Riwayat Aktivitas

```mermaid
flowchart TD
    A(["Mulai"]) --> B{"Pilih modul (tersedia untuk Admin dan Owner)"}

    B -- "Profil Akun (/profil)" --> C{"Pilih tindakan"}
    C -- "Ubah Informasi Profil" --> D[/"Unggah/ganti foto (<= 2 MB) atau pilih 4 warna avatar; isi nama lengkap, username tanpa spasi, email, WA, cabang, bio"/]
    D --> E{"Validasi profil terpenuhi?"}
    E -- Tidak --> F["Tampilkan pesan validasi"]
    F --> D
    E -- Ya --> G["Simpan ke profilStore, sinkronkan ke Sidebar, dan perbarui waktu terakhir diubah"]
    G --> Z(["Selesai"])

    C -- "Ubah Password" --> H[/"Input password lama, password baru (>= 8 karakter dan tidak sama), serta konfirmasi password baru"/]
    H --> I{"Validasi password terpenuhi?"}
    I -- Tidak --> J["Tampilkan pesan validasi dan indikator kekuatan password"]
    J --> H
    I -- Ya --> K["Perbarui timestamp ubah password dan tampilkan pesan berhasil"]
    K --> Z

    B -- "Riwayat Aktivitas (/riwayat)" --> L{"Peran pengguna"}
    L -- Admin --> M["Tampilkan log read-only aktivitas Admin saja (non-Owner)"]
    L -- Owner --> N["Tampilkan seluruh log read-only (Owner dan Admin)"]
    M --> O["Filter pengguna, jenis aktivitas, periode/rentang kustom (validasi akhir >= mulai), pencarian, dan paginasi"]
    N --> O
    O --> P{"Klik Detail pada baris log?"}
    P -- Tidak --> Z
    P -- Ya --> Q["Buka DetailRiwayatModal: lihat info, tautan data terkait jika belum dihapus, alasan, dan tabel Sebelum-Sesudah"]
    Q --> Z
```

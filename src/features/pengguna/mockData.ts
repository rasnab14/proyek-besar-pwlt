// src/features/pengguna/mockData.ts
import {
  IzinKhususDef,
  IzinKhususKode,
  MatriksAksesAdminMap,
  MatriksAksesRowDef,
  PenggunaRecord,
} from "./types";

export const DAFTAR_IZIN_KHUSUS: IzinKhususDef[] = [
  {
    kode: "laporan_keuangan",
    nama: "Laporan Keuangan",
    deskripsi: "Mengakses ringkasan pemasukan, pengeluaran, dan rekap kas/laba toko.",
    kategori: "Laporan",
  },
  {
    kode: "laporan_penyewaan",
    nama: "Laporan Penyewaan",
    deskripsi: "Melihat statistik penyewaan perlengkapan, durasi sewa, dan denda.",
    kategori: "Laporan",
  },
  {
    kode: "laporan_penjualan",
    nama: "Laporan Penjualan",
    deskripsi: "Melihat laporan transaksi penjualan perlengkapan dan rekap omzet.",
    kategori: "Laporan",
  },
  {
    kode: "laporan_stok",
    nama: "Laporan Stok",
    deskripsi: "Melihat rekap ketersediaan stok, barang rusak, dan perputaran unit.",
    kategori: "Laporan",
  },
  {
    kode: "laporan_pelanggan",
    nama: "Laporan Pelanggan",
    deskripsi: "Melihat analisis daftar pelanggan, frekuensi sewa, dan total transaksi.",
    kategori: "Laporan",
  },
  {
    kode: "pembatalan_booking",
    nama: "Pembatalan Booking",
    deskripsi: "Menangani pembatalan booking termasuk keputusan pengembalian atau hangus DP.",
    kategori: "Operasional",
  },
];

export const IZIN_KHUSUS_MAP: Record<IzinKhususKode, IzinKhususDef> = DAFTAR_IZIN_KHUSUS.reduce(
  (acc, item) => {
    acc[item.kode] = item;
    return acc;
  },
  {} as Record<IzinKhususKode, IzinKhususDef>
);

export const INITIAL_PENGGUNA: PenggunaRecord[] = [
  {
    id: "usr-owner",
    namaLengkap: "Pemilik Toko",
    username: "owner",
    email: "owner@summitoutdoor.id",
    telepon: "0811-2233-4455",
    peran: "owner",
    status: "aktif",
    izinKhusus: [],
    perluGantiPassword: false,
    terakhirLogin: "Hari ini, 08.15 WIB",
    dibuatPada: "12 Okt 2026",
    diubahPada: "12 Okt 2026",
    isPrimaryOwner: true,
    riwayat: [
      {
        id: "rp-own-1",
        waktu: "12 Okt 2026, 08.00",
        aksi: "Akun Owner utama dibuat melalui konfigurasi awal sistem.",
        oleh: "Sistem",
      },
    ],
  },
  {
    id: "usr-admin-1",
    namaLengkap: "Admin Toko",
    username: "admin01",
    email: "admin01@summitoutdoor.id",
    telepon: "0812-3456-7890",
    peran: "admin",
    status: "aktif",
    izinKhusus: [],
    perluGantiPassword: false,
    terakhirLogin: "Hari ini, 08.01 WIB",
    dibuatPada: "15 Okt 2026",
    diubahPada: "15 Okt 2026",
    riwayat: [
      {
        id: "rp-adm1-1",
        waktu: "15 Okt 2026, 09.10",
        aksi: "Akun Admin dibuat oleh Pemilik Toko.",
        oleh: "Pemilik Toko",
      },
    ],
  },
  {
    id: "usr-admin-2",
    namaLengkap: "Sinta Dewi",
    username: "sinta",
    email: "sinta@summitoutdoor.id",
    telepon: "0813-9876-5432",
    peran: "admin",
    status: "aktif",
    izinKhusus: ["laporan_keuangan"],
    perluGantiPassword: false,
    terakhirLogin: "Kemarin, 19.40 WIB",
    dibuatPada: "18 Okt 2026",
    diubahPada: "28 Okt 2026",
    riwayat: [
      {
        id: "rp-adm2-2",
        waktu: "28 Okt 2026, 14.20",
        aksi: "Hak akses khusus ditambahkan: Laporan Keuangan.",
        oleh: "Pemilik Toko",
      },
      {
        id: "rp-adm2-1",
        waktu: "18 Okt 2026, 10.05",
        aksi: "Akun Admin dibuat oleh Pemilik Toko.",
        oleh: "Pemilik Toko",
      },
    ],
  },
  {
    id: "usr-admin-3",
    namaLengkap: "Doni Prakoso",
    username: "doni",
    email: "doni@summitoutdoor.id",
    telepon: "0815-1122-3344",
    peran: "admin",
    status: "nonaktif",
    izinKhusus: [],
    perluGantiPassword: false,
    terakhirLogin: "20 Okt 2026, 17.30 WIB",
    dibuatPada: "16 Okt 2026",
    diubahPada: "30 Okt 2026",
    riwayat: [
      {
        id: "rp-adm3-2",
        waktu: "30 Okt 2026, 16.00",
        aksi: "Status akun diubah: Aktif -> Nonaktif.",
        oleh: "Pemilik Toko",
      },
      {
        id: "rp-adm3-1",
        waktu: "16 Okt 2026, 08.45",
        aksi: "Akun Admin dibuat oleh Pemilik Toko.",
        oleh: "Pemilik Toko",
      },
    ],
  },
];

export const MATRIKS_AKSES_ROWS: MatriksAksesRowDef[] = [
  {
    kode: "operasional_inti",
    label: "Dashboard, Booking, Transaksi, Pengembalian",
    deskripsi: "Operasional kasir harian: booking, transaksi sewa/jual, dan pengembalian.",
    defaultAdmin: true,
  },
  {
    kode: "master_data_pengeluaran",
    label: "Data Barang, Stok, Data Pelanggan, Pengeluaran",
    deskripsi: "Pengelolaan katalog barang, kondisi unit fisik, pelanggan, dan pencatatan pengeluaran.",
    defaultAdmin: true,
  },
  {
    kode: "kategori_pengeluaran",
    label: "Kategori pengeluaran (tambah, ubah, nonaktifkan)",
    deskripsi: "Mengatur daftar kategori pengeluaran toko bersama Owner sesuai kebutuhan operasional.",
    defaultAdmin: true,
  },
  {
    kode: "pembatalan_booking",
    label: "Pembatalan booking terkonfirmasi",
    deskripsi:
      "Pembatalan booking berstatus Selesai beserta keputusan DP. Dapat diaktifkan untuk semua Admin atau dipilih per pengguna di Akses Khusus.",
    defaultAdmin: false,
  },
  {
    kode: "laporan",
    label: "Laporan (Keuangan, Penyewaan, Penjualan, Stok, Pelanggan)",
    deskripsi:
      "Eksklusif Owner di level peran; berikan akses laporan tertentu per pengguna melalui Akses Khusus di bawah.",
    defaultAdmin: false,
    adminTerkunci: true,
    alasanKunci: "Via Akses Khusus",
  },
  {
    kode: "riwayat_aktivitas",
    label: "Riwayat Aktivitas (lihat)",
    deskripsi:
      "Admin hanya melihat aktivitas dirinya & sesama Admin (tidak melihat aktivitas Owner); Owner melihat seluruh aktivitas.",
    defaultAdmin: true,
  },
  {
    kode: "kelola_pengguna",
    label: "Kelola Pengguna dan Hak Akses",
    deskripsi:
      "Eksklusif Owner; tidak dapat diberikan ke Admin baik melalui matriks peran maupun akses khusus.",
    defaultAdmin: false,
    adminTerkunci: true,
    alasanKunci: "Khusus Owner",
  },
];

export const DEFAULT_MATRIKS_ADMIN: MatriksAksesAdminMap = MATRIKS_AKSES_ROWS.reduce(
  (acc, row) => {
    acc[row.kode] = row.defaultAdmin;
    return acc;
  },
  {} as MatriksAksesAdminMap
);

// src/features/pengguna/types.ts

export type PeranPengguna = "owner" | "admin";

export type StatusAkun = "aktif" | "nonaktif";

export type IzinKhususKode =
  | "laporan_keuangan"
  | "laporan_penyewaan"
  | "laporan_penjualan"
  | "laporan_stok"
  | "laporan_pelanggan"
  | "pembatalan_booking";

export interface IzinKhususDef {
  kode: IzinKhususKode;
  nama: string;
  deskripsi: string;
  kategori: "Laporan" | "Operasional";
}

export interface RiwayatPenggunaItem {
  id: string;
  waktu: string;
  aksi: string;
  oleh: string;
}

export interface PenggunaRecord {
  id: string;
  namaLengkap: string;
  username: string;
  email: string;
  telepon: string;
  peran: PeranPengguna;
  status: StatusAkun;
  izinKhusus: IzinKhususKode[];
  perluGantiPassword: boolean;
  terakhirLogin: string;
  dibuatPada: string;
  diubahPada: string;
  isPrimaryOwner?: boolean;
  riwayat: RiwayatPenggunaItem[];
}

export type MatriksAksesKode =
  | "operasional_inti"
  | "master_data_pengeluaran"
  | "kategori_pengeluaran"
  | "pembatalan_booking"
  | "laporan"
  | "riwayat_aktivitas"
  | "kelola_pengguna";

export interface MatriksAksesRowDef {
  kode: MatriksAksesKode;
  label: string;
  deskripsi: string;
  defaultAdmin: boolean;
  adminTerkunci?: boolean;
  alasanKunci?: string;
}

export type MatriksAksesAdminMap = Record<MatriksAksesKode, boolean>;

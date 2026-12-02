// src/features/riwayat/types.ts

export type JenisAktivitas =
  | "tambah"
  | "ubah"
  | "ubah_status"
  | "ubah_kondisi"
  | "pembatalan"
  | "hapus"
  | "login"
  | "logout";

export type EntitasAktivitas =
  | "booking"
  | "transaksi_sewa"
  | "transaksi_jual"
  | "pengembalian"
  | "unit_barang"
  | "pengeluaran"
  | "pelanggan"
  | "pengguna"
  | "autentikasi";

export interface PerubahanField {
  field: string;
  sebelum: string;
  sesudah: string;
}

export interface RiwayatAktivitasRecord {
  id: string;
  waktuDisplay: string; // misal "2 Nov, 09.14"
  tanggalIso: string; // YYYY-MM-DD
  waktuLengkap: string; // misal "2 November 2026 · 09.14 WIB"
  penggunaNama: string;
  penggunaPeran: "admin" | "owner";
  jenis: JenisAktivitas;
  entitas: EntitasAktivitas;
  entitasLabel: string;
  dataTerkaitKode: string; // misal "TJ-0127" atau "—"
  dataSudahDihapus?: boolean;
  keterangan: string;
  alasan?: string;
  perubahan?: PerubahanField[];
}

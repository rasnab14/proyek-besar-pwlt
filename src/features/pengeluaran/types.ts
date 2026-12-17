// src/features/pengeluaran/types.ts

export type StatusBayarBiaya = "sudah_dibayar" | "belum_dibayar";
export type MetodeBayarBiaya = "Tunai" | "Transfer" | "QRIS";

export interface KategoriPengeluaran {
  id: string;
  nama: string;
  aktif: boolean;
}

export interface RiwayatPerubahanPengeluaran {
  id: string;
  waktu: string;
  aksi: string;
  oleh: string;
}

export interface PengeluaranRecord {
  id: string;
  keterangan: string;
  kategoriId: string;
  kategoriNama: string;
  tanggal: string; // YYYY-MM-DD
  nominal: number;
  statusBayar: StatusBayarBiaya;
  metode?: MetodeBayarBiaya;
  tglBayar?: string; // YYYY-MM-DD
  jatuhTempo?: string; // YYYY-MM-DD (opsional saat belum_dibayar)
  catatan?: string;
  lampiranNama?: string;
  lampiranPath?: string;
  lampiranSignedUrl?: string;
  riwayat: RiwayatPerubahanPengeluaran[];
}

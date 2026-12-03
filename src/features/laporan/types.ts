// src/features/laporan/types.ts

export type PeriodeMode = "harian" | "bulanan";

export interface PeriodeState {
  mode: PeriodeMode;
  tanggal: string; // YYYY-MM-DD
  bulan: string; // YYYY-MM
}

export type JenisBarisKeuangan = "sewa" | "jual" | "tambahan" | "pengeluaran";

export interface BarisDetailKeuangan {
  id: string;
  tanggalIso: string;
  tanggalDisplay: string;
  kode: string;
  href?: string;
  jenis: JenisBarisKeuangan;
  keterangan: string;
  subKeterangan?: string;
  tagihan: number;
  diterima: number;
  keluar: number;
}

export interface PengeluaranPerKategoriItem {
  kategori: string;
  nominal: number;
  jumlahTransaksi: number;
  proporsiPersen: number;
}

export interface RingkasanLaporanKeuangan {
  tagihanSewa: number;
  tagihanJual: number;
  totalTagihan: number;
  belumDiterima: number;
  jumlahBelumLunas: number;
  diterimaSewaJual: number;
  dendaKeterlambatan: number;
  biayaKerusakan: number;
  biayaKehilangan: number;
  dpHangus: number;
  totalPenerimaanTambahan: number;
  totalPembayaranDiterima: number;
  totalPengeluaran: number;
  pengeluaranSudahDibayar: number;
  pengeluaranBelumDibayar: number;
  selisih: number;
  pengeluaranPerKategori: PengeluaranPerKategoriItem[];
  barisDetail: BarisDetailKeuangan[];
}

export interface CetakOptions {
  ukuranKertas: "A4" | "Letter";
  orientasi: "potret" | "lanskap";
  tampilRingkasan: boolean;
  tampilRincian: boolean;
  tampilKopTtd: boolean;
  salinan: number;
}

export type UnduhFormat = "pdf" | "excel" | "csv";
export type UnduhIsi = "ringkasan_rincian" | "rincian_saja";

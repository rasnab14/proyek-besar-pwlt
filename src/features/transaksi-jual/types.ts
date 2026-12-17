// components/transaksi-jual/types.ts

export type MetodePembayaranJual = "tunai" | "qris" | "transfer";
export type StatusPembayaranJual = "lunas" | "belum_lunas" | "belum_dibayar";
export type StatusTransaksiJual = "selesai" | "belum_lunas" | "dibatalkan";

export interface TransaksiJualItem {
  id: string;
  kode: string; // SKU
  nama: string;
  kategori: string;
  jumlah: number;
  hargaSatuan: number;
  subtotal: number;
}

export interface JualPembayaranEntry {
  id: string;
  metode: MetodePembayaranJual;
  nominal: number;
  tanggalIso: string; // YYYY-MM-DD (Asia/Jakarta)
  waktuIso: string;
}

export interface PelangganJual {
  id?: string;
  nama: string;
  telepon?: string;
  alamat?: string;
}

export interface TransaksiJualRecord {
  id: string;
  kode: string; // e.g. TJ-0127
  waktu: string; // ISO string or formatted
  pelanggan: PelangganJual;
  kasir: string;
  items: TransaksiJualItem[];
  barangRingkasan: string; // e.g. "Gas kaleng ×4, Pisau lipat ×1"
  subtotal: number;
  diskon: number;
  total: number;
  nominalBayar: number;
  totalDibayar?: number;
  kembalian: number;
  metodeBayar: MetodePembayaranJual;
  status: StatusTransaksiJual;
  statusPembayaran?: StatusPembayaranJual;
  pembayaranList?: JualPembayaranEntry[];
  catatan?: string;
}

export interface ProdukJualItem {
  id: string;
  kode: string;
  nama: string;
  kategori: string;
  harga: number;
  stok: number;
  deskripsi?: string;
}

export interface JualFilterState {
  searchQuery: string;
  status: "semua" | "selesai" | "belum_lunas" | "dibatalkan";
  metode: "semua" | "tunai" | "qris" | "transfer";
  dateRange: string;
  datePreset?: "bulan_ini" | "7_hari" | "semua" | "custom";
  startDate?: string;
  endDate?: string;
}

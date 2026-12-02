// components/pelanggan/types.ts

export interface ItemTransaksiDetail {
  nama: string;
  qty: number;
  tarif?: number; // tarif per hari atau harga satuan
  subtotal: number;
}

export interface RiwayatTransaksiPelanggan {
  id: string;
  kode: string;
  jenis: "sewa" | "jual";
  tanggal: string;
  durasi?: string;
  items: string;
  rincianItems?: ItemTransaksiDetail[];
  total: number;
  status: string;
  metodePembayaran?: string;
  jaminan?: string;
  dp?: number;
  petugas?: string;
  catatan?: string;
}

export interface PelangganRecord {
  id: string;
  kode: string; // misal PLG-0001
  nama: string;
  telepon: string;
  alamat?: string;
  instansi?: string;
  catatan?: string;
  transaksiSewa: number;
  transaksiJual: number;
  dibuatPada?: string;
  riwayatTransaksi?: RiwayatTransaksiPelanggan[];
}

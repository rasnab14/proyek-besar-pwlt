// components/booking/types.ts
/**
 * Types & Domain Interfaces for Booking Module (Admin Booking & Owner Monitoring)
 * Strict adherence to docs/KEBUTUHAN-FUNGSIONAL.md §E & ALUR-NAVIGASI.md
 */

export type BookingStatus = "draft" | "selesai" | "dibatalkan" | "hangus";

export type DPStatus = "lunas" | "sebagian" | "belum" | "tidak_perlu" | "hangus";

export type DPMethod = "tunai" | "qris" | "transfer";

export interface BookingPembayaranEntry {
  id: string;
  nominal: number;
  metode: DPMethod;
  tanggalIso: string; // YYYY-MM-DD (Asia/Jakarta)
  waktuIso: string;
}

export interface BookingCustomer {
  nama: string;
  telepon: string;
  noIdentitas?: string; // Opsional / Legacy
  alamat?: string;
}

export interface BookingItem {
  id: string;
  nama: string;
  tipe: "satuan" | "paket";
  kategori: string;
  jumlah: number;
  hargaPerHari: number;
  subtotal: number;
  deskripsi?: string;
  itemsPaket?: string[]; // Jika tipe === "paket", rincian komponen barang
}

export interface BookingAuditLog {
  waktu: string;
  user: string;
  aksi: string;
  catatan?: string;
}

export interface BookingRecord {
  id: string;
  kode: string; // e.g. BK-0245
  pelanggan: BookingCustomer;
  items: BookingItem[];
  tanggalBooking?: string; // Tanggal kesepakatan booking (YYYY-MM-DD)
  tanggalMulaiSewa?: string; // Tanggal rencana mulai sewa (YYYY-MM-DD)
  tanggalPengambilan: string; // YYYY-MM-DD
  jamPengambilan: string; // e.g. "09:00 WIB"
  durasiHari: number;
  tanggalSelesaiSewa?: string; // YYYY-MM-DD (otomatis dihitung dari tanggalMulaiSewa + durasi)
  tanggalPengembalian: string; // YYYY-MM-DD
  jamPengembalian: string; // e.g. "20:00 WIB"
  totalBiaya: number;
  diskon?: number;
  dpPersen: number; // default 25% jika >= H-2
  dpNominal: number;
  dpDibayar?: number;
  dpDisepakati?: number;
  dpStatus: DPStatus;
  dpMetode?: DPMethod;
  dpPembayaranList?: BookingPembayaranEntry[];
  sisaPelunasan: number;
  status: BookingStatus;
  catatan?: string;
  dibuatOleh: string;
  waktuDibuat: string;
  riwayat: BookingAuditLog[];
  alasanPembatalan?: string;
  waktuPembatalan?: string;
  waktuPembatalanIso?: string;
  userPembatalan?: string;
  isTodayPickup?: boolean; // Jadwal pengambilan hari ini
}

export interface CatalogItem {
  id: string;
  kode: string;
  nama: string;
  tipe: "satuan" | "paket";
  kategori: string;
  hargaPerHari: number;
  stokTersedia: number;
  deskripsi?: string;
  itemsPaket?: string[];
}

export interface BookingFilterState {
  searchQuery: string;
  status: string; // 'semua' | BookingStatus
  pickupDate: string; // YYYY-MM-DD
  dateRangeStart?: string;
  dateRangeEnd?: string;
}

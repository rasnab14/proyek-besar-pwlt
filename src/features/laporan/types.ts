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

// ─── Laporan Penyewaan ───

export type StatusBayarLaporanSewa = "lunas" | "belum_lunas" | "belum_dibayar";
export type FilterStatusLaporanSewa = "semua" | StatusBayarLaporanSewa | "terlambat";

export interface FrekuensiBarangSewaItem {
  nama: string;
  kategori: string;
  kaliDisewa: number;
  totalUnit: number;
  pendapatan: number;
}

export interface FrekuensiPaketSewaItem {
  nama: string;
  kaliDisewa: number;
  pendapatan: number;
}

export interface BarisLaporanPenyewaan {
  id: string;
  kode: string;
  tanggalMulaiIso: string;
  tanggalMulaiDisplay: string;
  tanggalSelesaiDisplay: string;
  durasiHari: number;
  pelangganNama: string;
  pelangganTelepon: string;
  ringkasanBarang: string;
  totalItem: number;
  nilaiSewa: number;
  diterima: number;
  sisaTagihan: number;
  biayaTambahan: number;
  biayaTambahanKet: string;
  statusBayar: StatusBayarLaporanSewa;
  statusPengambilan: string;
  statusPengembalian: string;
  hariTerlambat: number;
  itemsNama: string[];
}

export interface BarisBookingDibatalkan {
  id: string;
  kode: string;
  tanggalBatalIso: string;
  tanggalBatalDisplay: string;
  pelangganNama: string;
  pelangganTelepon: string;
  totalBiaya: number;
  dpHangus: number;
  alasanPembatalan: string;
  userPembatalan: string;
}

export interface RingkasanLaporanPenyewaan {
  jumlahTransaksi: number;
  jumlahSelesai: number;
  jumlahAktif: number;
  pendapatanSewa: number;
  totalBarangTersewa: number;
  totalPenerimaanTambahan: number;
  dendaKeterlambatan: number;
  biayaKerusakan: number;
  biayaKehilangan: number;
  frekuensiBarang: FrekuensiBarangSewaItem[];
  frekuensiPaket: FrekuensiPaketSewaItem[];
  barisTransaksi: BarisLaporanPenyewaan[];
  bookingDibatalkan: BarisBookingDibatalkan[];
  totalDpHangusBatal: number;
}

// ─── Laporan Penjualan ───

export type SortProdukJual = "jumlah" | "nilai" | "nama";
export type FilterMetodeJual = "semua" | "tunai" | "qris" | "transfer";

export interface ProdukTerjualItem {
  kode: string;
  nama: string;
  kategori: string;
  jumlah: number;
  nilaiPenjualan: number;
}

export interface RiwayatPelangganJualItem {
  nama: string;
  telepon: string;
  produkRingkas: string;
  jumlahTransaksi: number;
  totalNilai: number;
}

export interface BarisDetailPenjualan {
  id: string;
  kode: string;
  tanggalIso: string;
  tanggalDisplay: string;
  pelangganNama: string;
  pelangganTelepon: string;
  barangRingkasan: string;
  totalQty: number;
  metodeBayar: "tunai" | "qris" | "transfer";
  diskon: number;
  total: number;
  kasir: string;
}

export interface RingkasanLaporanPenjualan {
  totalPendapatan: number;
  totalDiskon: number;
  jumlahTransaksi: number;
  totalProdukTerjual: number;
  produkTerlarisNama: string;
  produkTerjual: ProdukTerjualItem[];
  riwayatPelanggan: RiwayatPelangganJualItem[];
  barisTransaksi: BarisDetailPenjualan[];
}

// ─── Laporan Stok ───

export type KondisiStokLaporan =
  | "tersedia"
  | "disewa"
  | "dicuci"
  | "persiapan"
  | "rusak"
  | "perawatan";

export type FilterStatusStokLaporan = "semua" | KondisiStokLaporan;

export type RingkasanKondisiStok = Record<KondisiStokLaporan, number>;

export interface StokPerKategoriJenisItem {
  kategori: string;
  jenis: "sewa" | "jual";
  total: number;
  satuan: "unit" | "pcs";
  jumlahBarang: number;
}

export interface AlokasiBookingSewaItem {
  barang: string;
  dibooking: number;
  diPelanggan: number;
}

export interface PergerakanStokItem {
  id: string;
  tanggalIso: string;
  waktuDisplay: string;
  barangUnit: string;
  tipe: "kondisi" | "penyesuaian" | "transaksi";
  perubahan: string;
  oleh: string;
  statusTerkait?: KondisiStokLaporan;
}

export interface BarisDetailStokBarang {
  id: string;
  kodeBarang: string;
  namaBarang: string;
  kategori: string;
  jenis: "sewa" | "jual";
  variasiNama: string;
  totalStok: number;
  satuan: "unit" | "pcs";
  statusRingkas: string;
  kondisiUtama: KondisiStokLaporan;
  kondisiCounts?: RingkasanKondisiStok;
}

export interface RingkasanLaporanStok {
  totalKeseluruhanUnitSewa: number;
  totalKeseluruhanPcsJual: number;
  kondisi: RingkasanKondisiStok;
  daftarKategori: string[];
  stokPerKategoriJenis: StokPerKategoriJenisItem[];
  alokasiBookingSewa: AlokasiBookingSewaItem[];
  pergerakanStok: PergerakanStokItem[];
  detailBarang: BarisDetailStokBarang[];
}

// ─── Laporan Pelanggan ───

export type SortLaporanPelanggan = "transaksi" | "nilai" | "sewa" | "jual" | "nama";

export interface TransaksiRingkasPelanggan {
  kode: string;
  jenis: "sewa" | "jual";
  tanggalIso: string;
  tanggalDisplay: string;
  ringkasan: string;
  nilai: number;
  status: string;
}

export interface BarisLaporanPelanggan {
  key: string;
  pelangganId?: string;
  kodePelanggan?: string;
  nama: string;
  telepon: string;
  jumlahSewa: number;
  jumlahJual: number;
  totalTransaksi: number;
  nilaiSewa: number;
  nilaiJual: number;
  totalNilai: number;
  transaksiPeriode: TransaksiRingkasPelanggan[];
}

export interface RingkasanLaporanPelanggan {
  jumlahPelanggan: number;
  totalTransaksiKeseluruhan: number;
  totalNilaiSewa: number;
  totalNilaiJual: number;
  totalNilaiKeseluruhan: number;
  pelangganTeraktifNama: string;
  pelangganTeraktifTransaksi: number;
  barisPelanggan: BarisLaporanPelanggan[];
}

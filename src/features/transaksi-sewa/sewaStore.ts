// components/transaksi/sewaStore.ts
/**
 * Shared storage layer for Transaksi Penyewaan (Rental Transactions) between Admin & Owner.
 * Synchronizes with Booking, Pelanggan, and Stock single source of truth.
 * Sesuai KEBUTUHAN-FUNGSIONAL.md §F.1
 */

import { isSupabaseConfigured } from "@/lib/supabase/browser";
import { ensureBarangHydrated } from "@/features/barang/barangStore";
import { TransaksiSewaRecord, SewaItem, MetodePembayaran } from "./types";
import { INITIAL_TRANSAKSI_SEWA } from "./mockData";
import { BookingRecord } from "@/features/booking/types";
import {
  ensureBookingHydrated,
  getStoredBookings,
  saveOrUpdateBooking,
} from "@/features/booking/bookingStore";
import {
  fetchAllTransaksiSewaFromSupabase,
  syncCreateTransaksiSewaToSupabase,
  syncDeleteTransaksiSewaInSupabase,
  syncHandoverTransaksiSewaToSupabase,
  syncUpdateTransaksiSewaToSupabase,
} from "./rentalSupabase";

const STORAGE_KEY = "summit_transaksi_sewa_data";
const EVENT_TRANSAKSI_UPDATED = "summit_transaksi_updated";

let sewaHydrated = false;
let sewaHydrationPromise: Promise<boolean> | null = null;
let cachedSewaList: TransaksiSewaRecord[] = isSupabaseConfigured()
  ? []
  : INITIAL_TRANSAKSI_SEWA;

function commitSewaList(updated: TransaksiSewaRecord[]): TransaksiSewaRecord[] {
  cachedSewaList = updated;
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // Abaikan quota storage error
    }
    window.dispatchEvent(new Event(EVENT_TRANSAKSI_UPDATED));
  }
  return updated;
}

export function hasSewaHydrated(): boolean {
  return sewaHydrated;
}

export async function ensureSewaHydrated(force = false): Promise<boolean> {
  if (typeof window === "undefined") return false;

  await ensureBarangHydrated(force);

  if (!isSupabaseConfigured()) {
    sewaHydrated = true;
    return false;
  }

  if (sewaHydrated && !force) return true;
  if (sewaHydrationPromise && !force) return sewaHydrationPromise;

  sewaHydrationPromise = (async () => {
    try {
      const rows = await fetchAllTransaksiSewaFromSupabase();
      if (!rows) return false;
      sewaHydrated = true;
      commitSewaList(rows);
      return true;
    } catch (err) {
      console.error("[sewaStore] Gagal menyinkronkan transaksi sewa dari Supabase:", err);
      return false;
    } finally {
      sewaHydrationPromise = null;
    }
  })();

  return sewaHydrationPromise;
}

export function getStoredTransaksiSewa(): TransaksiSewaRecord[] {
  if (typeof window === "undefined") {
    return isSupabaseConfigured() ? [] : INITIAL_TRANSAKSI_SEWA;
  }

  if (isSupabaseConfigured()) {
    if (!sewaHydrated) {
      void ensureSewaHydrated();
      return cachedSewaList;
    }
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          cachedSewaList = parsed;
          return cachedSewaList;
        }
      }
    } catch {
      // Gunakan cache memori
    }
    return cachedSewaList;
  }

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(INITIAL_TRANSAKSI_SEWA));
      return INITIAL_TRANSAKSI_SEWA;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : INITIAL_TRANSAKSI_SEWA;
  } catch {
    return INITIAL_TRANSAKSI_SEWA;
  }
}

export function getTransaksiByIdOrKode(idOrKode: string): TransaksiSewaRecord | undefined {
  const list = getStoredTransaksiSewa();
  const search = idOrKode.toLowerCase().trim();
  return list.find((t) => t.id.toLowerCase() === search || t.kode.toLowerCase() === search);
}

export function saveOrUpdateTransaksiSewa(tx: TransaksiSewaRecord): void {
  if (typeof window === "undefined") return;
  try {
    const list = getStoredTransaksiSewa();
    const idx = list.findIndex(
      (t) => t.id === tx.id || t.kode.toLowerCase() === tx.kode.toLowerCase()
    );
    let updatedList: TransaksiSewaRecord[];
    if (idx >= 0) {
      updatedList = [...list];
      updatedList[idx] = tx;
    } else {
      updatedList = [tx, ...list];
    }
    commitSewaList(updatedList);
  } catch (err) {
    console.error("Failed to save transaction to storage:", err);
  }
}

export function updateExistingTransaksiSewa(
  tx: TransaksiSewaRecord,
  syncWithOriginBooking: boolean = true
): { success: boolean; message?: string } {
  if (typeof window === "undefined") return { success: false, message: "Window undefined" };
  try {
    const list = getStoredTransaksiSewa();
    const existing = list.find((t) => t.id === tx.id || t.kode.toLowerCase() === tx.kode.toLowerCase());
    if (!existing) {
      return { success: false, message: "Transaksi tidak ditemukan." };
    }

    if (existing.statusPengambilan === "sudah_diambil") {
      return {
        success: false,
        message: "Transaksi yang sudah serah terima tidak dapat diubah.",
      };
    }

    const nowStr = new Date().toISOString().replace("T", " ").substring(0, 16);
    const updatedRiwayat = [
      ...(existing.riwayat || []),
      {
        waktu: nowStr,
        user: tx.dibuatOleh || "Admin Toko",
        aksi: "Data Transaksi Diubah Sebelum Serah Terima",
        catatan: `Total tagihan: Rp ${tx.totalTagihan.toLocaleString("id-ID")}, durasi: ${tx.durasiHari} hari, ${tx.items.length} item.`,
      },
    ];

    const updatedTxRecord: TransaksiSewaRecord = {
      ...tx,
      riwayat: updatedRiwayat,
    };

    if (syncWithOriginBooking && tx.tipeAsal === "booking" && tx.bookingId) {
      const bookings = getStoredBookings();
      const originBooking = bookings.find(
        (b) => b.id === tx.bookingId || b.kode === tx.bookingKode
      );
      if (originBooking) {
        originBooking.items = tx.items.map((it) => ({
          id: it.id,
          nama: it.nama,
          tipe: it.tipe === "paket" ? "paket" : "satuan",
          kategori: it.kategori,
          jumlah: it.jumlah,
          hargaPerHari: it.hargaPerHari,
          subtotal: it.subtotal,
          itemsPaket: it.rincianPaket,
        }));
        originBooking.durasiHari = tx.durasiHari;
        originBooking.tanggalMulaiSewa = tx.tglMulai;
        originBooking.tanggalPengambilan = tx.tglMulai;
        originBooking.tanggalPengembalian = tx.tglSelesai;
        originBooking.tanggalSelesaiSewa = tx.tglSelesai;
        originBooking.totalBiaya = tx.totalTagihan;
        originBooking.sisaPelunasan = Math.max(0, tx.totalTagihan - originBooking.dpNominal);
        originBooking.riwayat.push({
          waktu: nowStr,
          user: tx.dibuatOleh || "Admin Toko",
          aksi: `Data Diperbarui Sinkron dari Transaksi ${tx.kode}`,
          catatan: `Perubahan produk, durasi, tanggal sewa, dan total harga disinkronkan secara otomatis.`,
        });
        saveOrUpdateBooking(originBooking);
      }
    }

    saveOrUpdateTransaksiSewa(updatedTxRecord);

    if (isSupabaseConfigured()) {
      void syncUpdateTransaksiSewaToSupabase(updatedTxRecord)
        .then(() => ensureSewaHydrated(true))
        .catch((err) => {
          console.error("[sewaStore] Gagal memperbarui transaksi sewa di Supabase:", err);
        });
    }

    return { success: true };
  } catch (err) {
    console.error("Gagal memperbarui transaksi sewa:", err);
    return { success: false, message: "Terjadi kesalahan sistem saat memperbarui transaksi." };
  }
}

export async function updateExistingTransaksiSewaAsync(
  tx: TransaksiSewaRecord,
  syncWithOriginBooking: boolean = true
): Promise<{ success: boolean; message?: string }> {
  if (!isSupabaseConfigured()) {
    return updateExistingTransaksiSewa(tx, syncWithOriginBooking);
  }
  await syncUpdateTransaksiSewaToSupabase(tx);
  if (syncWithOriginBooking && tx.tipeAsal === "booking" && tx.bookingId) {
    const bookings = getStoredBookings();
    const originBooking = bookings.find(
      (b) => b.id === tx.bookingId || b.kode === tx.bookingKode
    );
    if (originBooking) {
      originBooking.items = tx.items.map((it) => ({
        id: it.id,
        nama: it.nama,
        tipe: it.tipe === "paket" ? "paket" : "satuan",
        kategori: it.kategori,
        jumlah: it.jumlah,
        hargaPerHari: it.hargaPerHari,
        subtotal: it.subtotal,
        itemsPaket: it.rincianPaket,
      }));
      originBooking.durasiHari = tx.durasiHari;
      originBooking.tanggalMulaiSewa = tx.tglMulai;
      originBooking.tanggalPengambilan = tx.tglMulai;
      originBooking.tanggalPengembalian = tx.tglSelesai;
      originBooking.tanggalSelesaiSewa = tx.tglSelesai;
      originBooking.totalBiaya = tx.totalTagihan;
      originBooking.sisaPelunasan = Math.max(0, tx.totalTagihan - originBooking.dpNominal);
      saveOrUpdateBooking(originBooking);
    }
  }
  await ensureSewaHydrated(true);
  await ensureBookingHydrated(true);
  return { success: true };
}

export function deleteTransaksiSewa(id: string): { success: boolean; message?: string } {
  if (typeof window === "undefined") return { success: false, message: "Window undefined" };
  try {
    const list = getStoredTransaksiSewa();
    const tx = list.find((t) => t.id === id || t.kode.toLowerCase() === id.toLowerCase());
    if (!tx) {
      return { success: false, message: "Transaksi tidak ditemukan." };
    }

    if (tx.statusPengambilan === "sudah_diambil") {
      return {
        success: false,
        message: "Transaksi yang sudah serah terima tidak dapat dihapus. Stok sedang aktif disewa pelanggan.",
      };
    }

    if (tx.tipeAsal === "booking" && tx.bookingId) {
      const bookings = getStoredBookings();
      const originBooking = bookings.find(
        (b) => b.id === tx.bookingId || b.kode === tx.bookingKode
      );
      if (originBooking) {
        originBooking.riwayat.push({
          waktu: new Date().toISOString().replace("T", " ").substring(0, 16),
          user: "Admin Toko",
          aksi: `Alokasi Transaksi ${tx.kode} Dihapus/Dibatalkan`,
          catatan: "Transaksi dihapus sebelum serah terima. Status booking tetap terjaga.",
        });
        saveOrUpdateBooking(originBooking);
      }
    }

    const updatedList = list.filter((t) => t.id !== tx.id && t.kode.toLowerCase() !== tx.kode.toLowerCase());
    commitSewaList(updatedList);

    if (isSupabaseConfigured()) {
      void syncDeleteTransaksiSewaInSupabase(tx.id)
        .then(() => Promise.all([ensureSewaHydrated(true), ensureBookingHydrated(true)]))
        .catch((err) => {
          console.error("[sewaStore] Gagal menghapus transaksi sewa di Supabase:", err);
        });
    }

    return { success: true };
  } catch (err) {
    console.error("Gagal menghapus transaksi sewa:", err);
    return { success: false, message: "Terjadi kesalahan sistem saat menghapus transaksi." };
  }
}

export async function deleteTransaksiSewaAsync(
  id: string
): Promise<{ success: boolean; message?: string }> {
  if (!isSupabaseConfigured()) {
    return deleteTransaksiSewa(id);
  }
  const list = getStoredTransaksiSewa();
  const tx = list.find((t) => t.id === id || t.kode.toLowerCase() === id.toLowerCase());
  if (!tx) {
    return { success: false, message: "Transaksi tidak ditemukan." };
  }
  if (tx.statusPengambilan === "sudah_diambil") {
    return {
      success: false,
      message: "Transaksi yang sudah serah terima tidak dapat dihapus. Stok sedang aktif disewa pelanggan.",
    };
  }
  await syncDeleteTransaksiSewaInSupabase(tx.id);
  await Promise.all([ensureSewaHydrated(true), ensureBookingHydrated(true)]);
  return { success: true };
}

export function generateNextTransaksiKode(): string {
  const list = getStoredTransaksiSewa();
  let maxNum = isSupabaseConfigured() ? 0 : 414;
  list.forEach((t) => {
    const match = t.kode.match(/TS-0*(\d+)/i);
    if (match) {
      const n = parseInt(match[1], 10);
      if (n > maxNum) maxNum = n;
    }
  });
  return `TS-${String(maxNum + 1).padStart(4, "0")}`;
}

export function createTransaksiFromBooking(
  booking: BookingRecord,
  jaminanFisik: string = "",
  metodePelunasan: MetodePembayaran = "tunai",
  adminName: string = "Admin Toko",
  sudahDiambil: boolean = true
): TransaksiSewaRecord {
  const nextKode = generateNextTransaksiKode();
  const now = new Date();
  const nowStr = now.toISOString().replace("T", " ").substring(0, 16);

  const barangSummary = booking.items
    .map((it) => `${it.nama} ×${it.jumlah}`)
    .join(", ");

  const sisa = sudahDiambil ? 0 : Math.max(0, booking.totalBiaya - booking.dpNominal);
  const statusSewa = sisa === 0 ? "lunas" : "belum_lunas";

  const newTx: TransaksiSewaRecord = {
    id: nextKode.toLowerCase(),
    kode: nextKode,
    bookingId: booking.id,
    bookingKode: booking.kode,
    bookingTag: `dari ${booking.kode}`,
    tipeAsal: "booking",
    pelanggan: {
      nama: booking.pelanggan.nama,
      telepon: booking.pelanggan.telepon,
      alamat: booking.pelanggan.alamat || "Sumedang",
    },
    tglMulai: booking.tanggalPengambilan,
    tglSelesai: booking.tanggalPengembalian,
    durasiHari: booking.durasiHari,
    periodeDisplay: `${formatShortDate(booking.tanggalPengambilan)} - ${formatShortDate(booking.tanggalPengembalian)}`,
    items: booking.items.map((it) => ({
      id: it.id,
      nama: it.nama,
      tipe: it.tipe === "paket" ? "paket" : "satuan",
      kategori: it.kategori,
      jumlah: it.jumlah,
      hargaPerHari: it.hargaPerHari,
      subtotal: it.subtotal,
      rincianPaket: it.itemsPaket,
    })),
    barangDiPelanggan: barangSummary,
    totalTagihan: booking.totalBiaya,
    dpNominal: booking.dpNominal,
    sisaTagihan: sisa,
    statusPengambilan: sudahDiambil ? "sudah_diambil" : "belum_diambil",
    status: statusSewa,
    statusPembayaran: statusSewa,
    statusPengembalian: "belum_dikembalikan",
    tglKembaliDisplay: `${formatShortDate(booking.tanggalPengembalian)} (s.d. 21.00)`,
    tglDiambilDisplay: sudahDiambil ? formatShortDate(now.toISOString().substring(0, 10)) : "-",
    jaminanFisik: jaminanFisik || undefined,
    metodePelunasan: sudahDiambil ? metodePelunasan : undefined,
    waktuPengambilanAktual: sudahDiambil ? nowStr : undefined,
    dibuatOleh: adminName,
    waktuDibuat: nowStr,
    riwayat: [
      {
        waktu: nowStr,
        user: adminName,
        aksi: sudahDiambil
          ? `Serah Terima & Pelunasan dari Booking ${booking.kode}`
          : `Konversi Transaksi dari Booking ${booking.kode} (Menunggu Serah Terima)`,
        catatan: sudahDiambil
          ? `Sisa tagihan Rp ${(booking.totalBiaya - booking.dpNominal).toLocaleString("id-ID")} dilunasi via ${metodePelunasan.toUpperCase()}. Jaminan: ${jaminanFisik}`
          : `Transaksi dibuat dari booking, sisa tagihan Rp ${sisa.toLocaleString("id-ID")} menunggu pelunasan saat serah terima.`,
      },
    ],
  };

  saveOrUpdateTransaksiSewa(newTx);

  if (isSupabaseConfigured()) {
    const pelunasan = sudahDiambil ? Math.max(0, booking.totalBiaya - booking.dpNominal) : 0;
    void syncCreateTransaksiSewaToSupabase(newTx, pelunasan)
      .then(() => Promise.all([ensureSewaHydrated(true), ensureBookingHydrated(true), ensureBarangHydrated(true)]))
      .catch((err) => {
        console.error("[sewaStore] Gagal menyimpan transaksi dari booking ke Supabase:", err);
      });
  } else {
    booking.riwayat = [
      {
        waktu: nowStr,
        user: adminName,
        aksi: `Dikonversi ke Transaksi Penyewaan ${nextKode}`,
        catatan: sudahDiambil
          ? "Barang fisik diserahkan dan sisa tagihan dilunasi"
          : "Transaksi penyewaan telah dibuat, menunggu serah terima barang fisik",
      },
      ...(booking.riwayat || []),
    ];
    if (sudahDiambil) {
      booking.isTodayPickup = false;
      booking.sisaPelunasan = 0;
    }
    saveOrUpdateBooking(booking);
  }

  return newTx;
}

export async function createTransaksiFromBookingAsync(
  booking: BookingRecord,
  jaminanFisik: string = "",
  metodePelunasan: MetodePembayaran = "tunai",
  adminName: string = "Admin Toko",
  sudahDiambil: boolean = true
): Promise<TransaksiSewaRecord> {
  if (!isSupabaseConfigured()) {
    return createTransaksiFromBooking(
      booking,
      jaminanFisik,
      metodePelunasan,
      adminName,
      sudahDiambil
    );
  }

  const draftTx = createTransaksiFromBooking(
    booking,
    jaminanFisik,
    metodePelunasan,
    adminName,
    sudahDiambil
  );
  // createTransaksiFromBooking memicu background, kita ganti dengan sync langsung yg ter-await:
  const pelunasan = sudahDiambil ? Math.max(0, booking.totalBiaya - booking.dpNominal) : 0;
  const saved = await syncCreateTransaksiSewaToSupabase(draftTx, pelunasan);
  await Promise.all([ensureSewaHydrated(true), ensureBookingHydrated(true), ensureBarangHydrated(true)]);
  return getTransaksiByIdOrKode(saved.id) || saved;
}

export function createTransaksiLangsung(data: {
  pelanggan: { nama: string; telepon: string; alamat?: string };
  tglMulai: string;
  durasiHari: number;
  items: SewaItem[];
  jaminanFisik?: string;
  metodePembayaran?: MetodePembayaran;
  adminName?: string;
  statusPengambilan?: "belum_diambil" | "sudah_diambil";
}): TransaksiSewaRecord {
  const nextKode = generateNextTransaksiKode();
  const now = new Date();
  const nowStr = now.toISOString().replace("T", " ").substring(0, 16);

  const admin = data.adminName || "Admin Toko";
  const startDate = new Date(data.tglMulai);
  const endDate = new Date(startDate);
  endDate.setDate(startDate.getDate() + data.durasiHari);
  const tglSelesai = endDate.toISOString().substring(0, 10);

  const total = data.items.reduce((acc, it) => acc + it.subtotal, 0);
  const barangSummary = data.items.map((it) => `${it.nama} ×${it.jumlah}`).join(", ");
  const isSudahDiambil = data.statusPengambilan !== "belum_diambil";

  const newTx: TransaksiSewaRecord = {
    id: nextKode.toLowerCase(),
    kode: nextKode,
    bookingTag: "langsung",
    tipeAsal: "langsung",
    pelanggan: data.pelanggan,
    tglMulai: data.tglMulai,
    tglSelesai: tglSelesai,
    durasiHari: data.durasiHari,
    periodeDisplay: `${formatShortDate(data.tglMulai)} - ${formatShortDate(tglSelesai)}`,
    items: data.items,
    barangDiPelanggan: barangSummary,
    totalTagihan: total,
    dpNominal: 0,
    sisaTagihan: isSudahDiambil ? 0 : total,
    statusPengambilan: isSudahDiambil ? "sudah_diambil" : "belum_diambil",
    status: isSudahDiambil ? "lunas" : "belum_lunas",
    statusPembayaran: isSudahDiambil ? "lunas" : "belum_lunas",
    statusPengembalian: "belum_dikembalikan",
    tglKembaliDisplay: `${formatShortDate(tglSelesai)} (s.d. 21.00)`,
    tglDiambilDisplay: isSudahDiambil ? formatShortDate(data.tglMulai) : "-",
    jaminanFisik: data.jaminanFisik,
    metodePelunasan: isSudahDiambil ? data.metodePembayaran : undefined,
    waktuPengambilanAktual: isSudahDiambil ? nowStr : undefined,
    dibuatOleh: admin,
    waktuDibuat: nowStr,
    riwayat: [
      {
        waktu: nowStr,
        user: admin,
        aksi: isSudahDiambil
          ? "Transaksi Langsung Walk-in Selesai & Diserahkan"
          : "Transaksi Langsung Dibuat (Menunggu Serah Terima)",
        catatan: isSudahDiambil
          ? `Total ${total.toLocaleString("id-ID")} lunas via ${data.metodePembayaran?.toUpperCase() || "TUNAI"}. Jaminan: ${data.jaminanFisik || "-"}`
          : `Tagihan Rp ${total.toLocaleString("id-ID")} menunggu serah terima & pelunasan kasir.`,
      },
    ],
  };

  saveOrUpdateTransaksiSewa(newTx);

  if (isSupabaseConfigured()) {
    void syncCreateTransaksiSewaToSupabase(newTx, isSudahDiambil ? total : 0)
      .then(() => Promise.all([ensureSewaHydrated(true), ensureBarangHydrated(true)]))
      .catch((err) => {
        console.error("[sewaStore] Gagal menyimpan transaksi langsung ke Supabase:", err);
      });
  }

  return newTx;
}

export async function createTransaksiLangsungAsync(data: {
  pelanggan: { nama: string; telepon: string; alamat?: string };
  tglMulai: string;
  durasiHari: number;
  items: SewaItem[];
  jaminanFisik?: string;
  metodePembayaran?: MetodePembayaran;
  adminName?: string;
  statusPengambilan?: "belum_diambil" | "sudah_diambil";
}): Promise<TransaksiSewaRecord> {
  if (!isSupabaseConfigured()) {
    return createTransaksiLangsung(data);
  }
  const now = new Date();
  const nowStr = now.toISOString().replace("T", " ").substring(0, 16);
  const startDate = new Date(data.tglMulai);
  const endDate = new Date(startDate);
  endDate.setDate(startDate.getDate() + data.durasiHari);
  const tglSelesai = endDate.toISOString().substring(0, 10);
  const total = data.items.reduce((acc, it) => acc + it.subtotal, 0);
  const isSudahDiambil = data.statusPengambilan !== "belum_diambil";

  const draftTx: TransaksiSewaRecord = {
    id: `temp-${Date.now()}`,
    kode: generateNextTransaksiKode(),
    bookingTag: "langsung",
    tipeAsal: "langsung",
    pelanggan: data.pelanggan,
    tglMulai: data.tglMulai,
    tglSelesai,
    durasiHari: data.durasiHari,
    periodeDisplay: `${formatShortDate(data.tglMulai)} - ${formatShortDate(tglSelesai)}`,
    items: data.items,
    barangDiPelanggan: data.items.map((it) => `${it.nama} ×${it.jumlah}`).join(", "),
    totalTagihan: total,
    dpNominal: 0,
    sisaTagihan: isSudahDiambil ? 0 : total,
    statusPengambilan: isSudahDiambil ? "sudah_diambil" : "belum_diambil",
    status: isSudahDiambil ? "lunas" : "belum_lunas",
    statusPembayaran: isSudahDiambil ? "lunas" : "belum_lunas",
    statusPengembalian: "belum_dikembalikan",
    tglKembaliDisplay: `${formatShortDate(tglSelesai)} (s.d. 21.00)`,
    tglDiambilDisplay: isSudahDiambil ? formatShortDate(data.tglMulai) : "-",
    jaminanFisik: data.jaminanFisik,
    metodePelunasan: isSudahDiambil ? data.metodePembayaran : undefined,
    waktuPengambilanAktual: isSudahDiambil ? nowStr : undefined,
    dibuatOleh: data.adminName || "Admin Toko",
    waktuDibuat: nowStr,
    riwayat: [],
  };

  const saved = await syncCreateTransaksiSewaToSupabase(draftTx, isSudahDiambil ? total : 0);
  await Promise.all([ensureSewaHydrated(true), ensureBarangHydrated(true)]);
  return getTransaksiByIdOrKode(saved.id) || saved;
}

export async function handoverTransaksiSewaAsync(
  tx: TransaksiSewaRecord,
  pelunasanNominal: number
): Promise<TransaksiSewaRecord> {
  if (!isSupabaseConfigured()) {
    saveOrUpdateTransaksiSewa(tx);
    return tx;
  }
  await syncHandoverTransaksiSewaToSupabase(tx, pelunasanNominal);
  await Promise.all([
    ensureSewaHydrated(true),
    ensureBookingHydrated(true),
    ensureBarangHydrated(true),
  ]);
  return getTransaksiByIdOrKode(tx.id) || tx;
}

function formatShortDate(dateStr: string): string {
  if (!dateStr) return "-";
  const months = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return `${d.getDate()} ${months[d.getMonth()]}`;
  } catch {
    return dateStr;
  }
}

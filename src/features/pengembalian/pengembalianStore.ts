// components/pengembalian/pengembalianStore.ts
import { isSupabaseConfigured } from "@/lib/supabase/browser";
import { ensureBarangHydrated } from "@/features/barang/barangStore";
import { StatusPengembalian } from "@/features/transaksi-sewa/types";
import {
  ensureSewaHydrated,
  getStoredTransaksiSewa,
  saveOrUpdateTransaksiSewa,
} from "@/features/transaksi-sewa/sewaStore";
import {
  KondisiKembaliDb,
  KondisiSetelahDb,
  syncSelesaikanPengembalianToSupabase,
} from "@/features/transaksi-sewa/rentalSupabase";
import type { MetodePembayaran } from "@/features/transaksi-sewa/types";
import { StatusMasaSewa } from "./types";

const JAKARTA_PARTS_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Jakarta",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

let cachedNowParts: { isoDate: string; hour: number; minute: number } | null = null;
let cachedNowPartsAt = 0;

function getJakartaNowParts(): { isoDate: string; hour: number; minute: number } {
  const now = Date.now();
  if (cachedNowParts && now - cachedNowPartsAt < 15_000) {
    return cachedNowParts;
  }

  const parts = JAKARTA_PARTS_FORMATTER.formatToParts(new Date(now));
  const getVal = (type: string) => parts.find((p) => p.type === type)?.value || "00";
  cachedNowParts = {
    isoDate: `${getVal("year")}-${getVal("month")}-${getVal("day")}`,
    hour: Number(getVal("hour")) || 0,
    minute: Number(getVal("minute")) || 0,
  };
  cachedNowPartsAt = now;
  return cachedNowParts;
}

/**
 * Menghitung sisa hari dan status masa sewa secara real-time
 * Berdasarkan tanggal selesai sewa & batas jam 21.00 WIB (Asia/Jakarta)
 */
export function hitungMasaSewa(tglSelesai: string, statusPengembalian: StatusPengembalian): {
  statusMasaSewa: StatusMasaSewa;
  sisaHari: number;
  hariTerlambat: number;
  terlambatMenit: number;
  badgeLabel: string;
  badgeClass: string;
} {
  if (statusPengembalian === "seluruhnya") {
    return {
      statusMasaSewa: "selesai",
      sisaHari: 0,
      hariTerlambat: 0,
      terlambatMenit: 0,
      badgeLabel: "Selesai (Sudah Kembali)",
      badgeClass: "tx-dot-green",
    };
  }

  const nowWib = getJakartaNowParts();
  const [ty, tm, td] = nowWib.isoDate.split("-").map(Number);
  const todayUtc = Date.UTC(ty, (tm || 1) - 1, td || 1);

  const [y, m, d] = (tglSelesai || nowWib.isoDate).slice(0, 10).split("-").map(Number);
  const targetUtc = Date.UTC(y || ty, (m || tm || 1) - 1, d || td || 1);

  const diffDays = Math.round((targetUtc - todayUtc) / (1000 * 60 * 60 * 24));
  const minutesPastCutoff = (nowWib.hour - 21) * 60 + nowWib.minute;

  if (diffDays < 0) {
    const terlambat = Math.abs(diffDays);
    const totalMenit = Math.max(1, terlambat * 24 * 60 + Math.max(0, minutesPastCutoff));
    return {
      statusMasaSewa: "terlambat",
      sisaHari: diffDays,
      hariTerlambat: terlambat,
      terlambatMenit: totalMenit,
      badgeLabel: `Terlambat ${terlambat} Hari`,
      badgeClass: "tx-dot-red",
    };
  }

  if (diffDays === 0 && minutesPastCutoff > 0) {
    return {
      statusMasaSewa: "terlambat",
      sisaHari: -1,
      hariTerlambat: 1,
      terlambatMenit: minutesPastCutoff,
      badgeLabel: "Lewat Batas 21.00 WIB",
      badgeClass: "tx-dot-red",
    };
  }

  if (diffDays <= 1) {
    return {
      statusMasaSewa: "mendekati_tempo",
      sisaHari: diffDays,
      hariTerlambat: 0,
      terlambatMenit: 0,
      badgeLabel: diffDays === 0 ? "Jatuh Tempo Hari Ini" : "Mendekati Jatuh Tempo (H-1)",
      badgeClass: "tx-dot-amber",
    };
  }

  return {
    statusMasaSewa: "sedang_disewa",
    sisaHari: diffDays,
    hariTerlambat: 0,
    terlambatMenit: 0,
    badgeLabel: `Masa Sewa Sisa ${diffDays} Hari`,
    badgeClass: "tx-dot-blue",
  };
}

/**
 * Menyelesaikan proses pengembalian barang dan menyelaraskan ke sewaStore
 */
export function selesaikanPengembalian(
  trxId: string,
  data: {
    statusPengembalian: StatusPengembalian;
    biayaTambahan?: number;
    biayaTambahanKet?: string;
    catatan?: string;
    kembalikanJaminan: boolean;
  }
) {
  const all = getStoredTransaksiSewa();
  const tx = all.find((t) => t.id === trxId || t.kode.toLowerCase() === trxId.toLowerCase());
  if (!tx) return null;

  tx.statusPengembalian = data.statusPengembalian;
  tx.statusJaminan = data.kembalikanJaminan ? "dikembalikan" : "disimpan";
  if (data.biayaTambahan !== undefined && data.biayaTambahan > 0) {
    tx.biayaTambahan = (tx.biayaTambahan || 0) + data.biayaTambahan;
    tx.biayaTambahanKet = data.biayaTambahanKet || "Biaya keterlambatan/kerusakan";
    tx.totalTagihan = (tx.totalTagihan || 0) + data.biayaTambahan;
  }

  if (data.statusPengembalian === "seluruhnya") {
    tx.statusOperasional = "selesai";
    tx.riwayat.unshift({
      waktu: new Date().toISOString().replace("T", " ").substring(0, 16),
      user: "Admin Kasir",
      aksi: `Pengembalian Barang Selesai${data.kembalikanJaminan ? " & Jaminan Dikembalikan" : " (Jaminan Masih Disimpan)"}`,
      catatan: data.catatan || "Barang telah selesai diperiksa dan dicatat di menu Pengembalian.",
    });
  } else {
    tx.riwayat.unshift({
      waktu: new Date().toISOString().replace("T", " ").substring(0, 16),
      user: "Admin Kasir",
      aksi: `Pengembalian Barang Sebagian${data.kembalikanJaminan ? " (Jaminan Dikembalikan)" : ""}`,
      catatan: data.catatan || "Sebagian unit telah dikembalikan, sebagian masih berada di pelanggan.",
    });
  }

  saveOrUpdateTransaksiSewa(tx);
  return tx;
}

export async function selesaikanPengembalianAsync(
  trxId: string,
  data: {
    statusPengembalian: StatusPengembalian;
    biayaTambahan?: number;
    biayaTambahanKet?: string;
    biayaTambahanDibayar?: boolean;
    metodeBiayaTambahan?: MetodePembayaran;
    kondisiUnit?: KondisiKembaliDb;
    kondisiSetelah?: KondisiSetelahDb;
    returnedSewaUnitIds?: number[];
    catatan?: string;
    kembalikanJaminan: boolean;
  }
) {
  if (!isSupabaseConfigured()) {
    return selesaikanPengembalian(trxId, data);
  }
  const all = getStoredTransaksiSewa();
  const tx = all.find((t) => t.id === trxId || t.kode.toLowerCase() === trxId.toLowerCase());
  const tracking = tx ? hitungMasaSewa(tx.tglSelesai, tx.statusPengembalian) : null;
  const terlambatMenit = tracking ? tracking.terlambatMenit : 0;

  await syncSelesaikanPengembalianToSupabase(tx?.id || trxId, {
    ...data,
    terlambatMenit,
  });
  const localUpdated = selesaikanPengembalian(tx?.id || trxId, data);
  void ensureSewaHydrated(true);
  void ensureBarangHydrated(true);
  return localUpdated || tx || null;
}

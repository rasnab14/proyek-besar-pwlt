import type { BookingRecord } from "@/features/booking/types";
import type { TransaksiSewaRecord } from "@/features/transaksi-sewa/types";
import type { PaketRecord } from "./types";

export interface BookingAllocationSlot {
  kodeBooking: string;
  pelanggan: string;
  tanggalLabel: string;
  label: string;
}

export interface AllocationSnapshot {
  bookingAllocationsByVarId: Record<string, BookingAllocationSlot[]>;
  bookingCountByVarId: Record<string, number>;
  rentedUnitAllocations: Record<string, string>;
  rentedFallbackByVarId: Record<string, string[]>;
}

const SHORT_MONTHS_ID = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
];

function parseYmdParts(raw?: string): { y: number; m: number; d: number } | null {
  if (!raw) return null;
  const trimmed = raw.trim().slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return null;
  return {
    y: Number(match[1]),
    m: Number(match[2]),
    d: Number(match[3]),
  };
}

export function formatShortDateId(raw?: string): string {
  const parts = parseYmdParts(raw);
  if (!parts) return raw?.trim() || "-";
  const month = SHORT_MONTHS_ID[parts.m - 1] ?? "";
  return `${parts.d} ${month}`.trim();
}

export function formatShortRangeId(startRaw?: string, endRaw?: string): string {
  const start = parseYmdParts(startRaw);
  const end = parseYmdParts(endRaw);
  if (!start && !end) return "-";
  if (start && end) {
    if (start.y === end.y && start.m === end.m) {
      const month = SHORT_MONTHS_ID[start.m - 1] ?? "";
      return start.d === end.d ? `${start.d} ${month}` : `${start.d}–${end.d} ${month}`;
    }
    return `${formatShortDateId(startRaw)}–${formatShortDateId(endRaw)}`;
  }
  return formatShortDateId(startRaw || endRaw);
}

/**
 * Menghitung alokasi booking aktif ("selesai" di booking & "belum_diambil" di transaksi sewa)
 * serta pemetaan unit fisik yang sedang disewa untuk variasi barang.
 */
export function buildVariationAllocationSnapshot(
  bookingList: BookingRecord[],
  sewaList: TransaksiSewaRecord[],
  paketList: PaketRecord[]
): AllocationSnapshot {
  const bookingAllocationsByVarId: Record<string, BookingAllocationSlot[]> = {};
  const bookingCountByVarId: Record<string, number> = {};
  const rentedUnitAllocations: Record<string, string> = {};
  const rentedFallbackByVarId: Record<string, string[]> = {};

  const pushBookingSlots = (
    item: { id: string; tipe: "satuan" | "paket"; jumlah: number },
    slotBase: Omit<BookingAllocationSlot, "label">
  ) => {
    const qty = Math.max(1, Number(item.jumlah) || 1);
    const label = `Dibooking · ${slotBase.kodeBooking} (${slotBase.tanggalLabel} · ${slotBase.pelanggan})`;
    const slot: BookingAllocationSlot = { ...slotBase, label };

    if (item.tipe === "satuan") {
      const vId = String(item.id).replace(/^var-/, "");
      if (!bookingAllocationsByVarId[vId]) bookingAllocationsByVarId[vId] = [];
      for (let i = 0; i < qty; i++) {
        bookingAllocationsByVarId[vId].push(slot);
      }
      bookingCountByVarId[vId] = (bookingCountByVarId[vId] || 0) + qty;
    } else if (item.tipe === "paket") {
      const pId = String(item.id).replace(/^pkt-/, "");
      const pkt = paketList.find((p) => String(p.id) === pId);
      (pkt?.items || []).forEach((comp) => {
        if (!comp.variasiId) return;
        const vId = String(comp.variasiId);
        const totalQty = qty * Math.max(1, Number(comp.jumlah) || 1);
        if (!bookingAllocationsByVarId[vId]) bookingAllocationsByVarId[vId] = [];
        for (let i = 0; i < totalQty; i++) {
          bookingAllocationsByVarId[vId].push(slot);
        }
        bookingCountByVarId[vId] = (bookingCountByVarId[vId] || 0) + totalQty;
      });
    }
  };

  const pushRentalFallback = (
    item: { id: string; tipe: "satuan" | "paket"; jumlah: number },
    label: string
  ) => {
    const qty = Math.max(1, Number(item.jumlah) || 1);
    if (item.tipe === "satuan") {
      const vId = String(item.id).replace(/^var-/, "");
      if (!rentedFallbackByVarId[vId]) rentedFallbackByVarId[vId] = [];
      for (let i = 0; i < qty; i++) {
        rentedFallbackByVarId[vId].push(label);
      }
    } else if (item.tipe === "paket") {
      const pId = String(item.id).replace(/^pkt-/, "");
      const pkt = paketList.find((p) => String(p.id) === pId);
      (pkt?.items || []).forEach((comp) => {
        if (!comp.variasiId) return;
        const vId = String(comp.variasiId);
        const totalQty = qty * Math.max(1, Number(comp.jumlah) || 1);
        if (!rentedFallbackByVarId[vId]) rentedFallbackByVarId[vId] = [];
        for (let i = 0; i < totalQty; i++) {
          rentedFallbackByVarId[vId].push(label);
        }
      });
    }
  };

  const linkedBookingKeys = new Set<string>();

  sewaList.forEach((tx) => {
    if (tx.statusOperasional === "batal") return;
    if (tx.bookingId) linkedBookingKeys.add(String(tx.bookingId).toLowerCase());
    if (tx.bookingKode) linkedBookingKeys.add(String(tx.bookingKode).toLowerCase());

    if (tx.statusPengambilan === "belum_diambil") {
      const kodeBooking = tx.bookingKode || tx.kode;
      const tanggalLabel = formatShortRangeId(tx.tglMulai, tx.tglSelesai);
      (tx.items || []).forEach((it) =>
        pushBookingSlots(it, {
          kodeBooking,
          pelanggan: tx.pelanggan?.nama || "Pelanggan",
          tanggalLabel,
        })
      );
      return;
    }

    if (tx.statusPengambilan === "sudah_diambil" && tx.statusOperasional !== "selesai") {
      const pelangganNama = tx.pelanggan?.nama || "Pelanggan";
      const rentalLabel = `${tx.kode} (${pelangganNama}) · kembali ${formatShortDateId(tx.tglSelesai)}`;
      (tx.assignedUnits || []).forEach((au) => {
        if (au.waktuKembali) return;
        if (au.unitId) rentedUnitAllocations[`unit:${au.unitId}`] = rentalLabel;
        if (au.kodeUnit) rentedUnitAllocations[`kode:${au.kodeUnit.toUpperCase()}`] = rentalLabel;
      });
      (tx.items || []).forEach((it) => pushRentalFallback(it, rentalLabel));
    }
  });

  bookingList.forEach((bk) => {
    if (bk.status !== "selesai") return;
    if (
      linkedBookingKeys.has(String(bk.id).toLowerCase()) ||
      linkedBookingKeys.has(String(bk.kode).toLowerCase())
    ) {
      return;
    }
    const tanggalLabel = formatShortRangeId(bk.tanggalMulaiSewa, bk.tanggalSelesaiSewa);
    (bk.items || []).forEach((it) =>
      pushBookingSlots(it, {
        kodeBooking: bk.kode,
        pelanggan: bk.pelanggan?.nama || "Pelanggan",
        tanggalLabel,
      })
    );
  });

  return {
    bookingAllocationsByVarId,
    bookingCountByVarId,
    rentedUnitAllocations,
    rentedFallbackByVarId,
  };
}

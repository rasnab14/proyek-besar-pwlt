// src/features/laporan/stokEngine.ts
import { isSupabaseConfigured } from "@/lib/supabase/browser";
import {
  ensureBarangHydrated,
  getAllUnitsMap,
  getStoredBarang,
  getStoredStockHistory,
  getStoredUnitConditionHistory,
  hasBarangHydrated,
} from "@/features/barang/barangStore";
import { INITIAL_BARANG } from "@/features/barang/mockData";
import type { UnitBarangDBRecord } from "@/features/barang/barangSupabase";
import { BarangRecord } from "@/features/barang/types";
import {
  ensureBookingHydrated,
  getStoredBookings,
  hasBookingHydrated,
} from "@/features/booking/bookingStore";
import { INITIAL_BOOKINGS } from "@/features/booking/mockData";
import { BookingRecord } from "@/features/booking/types";
import { INITIAL_RIWAYAT_AKTIVITAS } from "@/features/riwayat/mockData";
import {
  ensureRiwayatHydrated,
  getStoredRiwayat,
  hasRiwayatHydrated,
} from "@/features/riwayat/riwayatStore";
import { RiwayatAktivitasRecord } from "@/features/riwayat/types";
import { INITIAL_TRANSAKSI_SEWA } from "@/features/transaksi-sewa/mockData";
import {
  ensureSewaHydrated,
  getStoredTransaksiSewa,
  hasSewaHydrated,
} from "@/features/transaksi-sewa/sewaStore";
import { TransaksiSewaRecord } from "@/features/transaksi-sewa/types";
import { formatTanggalSingkat, parseDateToIso } from "./keuanganEngine";
import {
  AlokasiBookingSewaItem,
  BarisDetailStokBarang,
  FilterStatusStokLaporan,
  KondisiStokLaporan,
  PergerakanStokItem,
  PeriodeState,
  RingkasanKondisiStok,
  RingkasanLaporanStok,
  StokPerKategoriJenisItem,
} from "./types";

export interface StokSources {
  barang: BarangRecord[];
  bookings: BookingRecord[];
  sewa: TransaksiSewaRecord[];
  riwayat: RiwayatAktivitasRecord[];
  unitsMap?: Record<string, UnitBarangDBRecord[]>;
}

const EMPTY_STOK_SOURCES: StokSources = {
  barang: [],
  bookings: [],
  sewa: [],
  riwayat: [],
};

const SERVER_STOK_SOURCES: StokSources = isSupabaseConfigured()
  ? EMPTY_STOK_SOURCES
  : {
      barang: INITIAL_BARANG,
      bookings: INITIAL_BOOKINGS,
      sewa: INITIAL_TRANSAKSI_SEWA,
      riwayat: INITIAL_RIWAYAT_AKTIVITAS,
    };

let cachedStokSig: string | undefined = undefined;
let cachedStokSources: StokSources = SERVER_STOK_SOURCES;

const BASELINE_PERGERAKAN_STOK: PergerakanStokItem[] = [
  {
    id: "stk-mov-base-1",
    tanggalIso: "2026-11-19",
    waktuDisplay: "19 Nov, 14.20",
    barangUnit: "Gas Kaleng 230 g",
    tipe: "penyesuaian",
    perubahan: "Penambahan stok +40 (Barang masuk dari supplier)",
    oleh: "Admin Toko",
    statusTerkait: "tersedia",
  },
  {
    id: "stk-mov-base-2",
    tanggalIso: "2026-10-30",
    waktuDisplay: "30 Okt, 10.15",
    barangUnit: "Sleeping Bag",
    tipe: "penyesuaian",
    perubahan: "Penambahan stok +5 (SLB016–SLB020)",
    oleh: "Admin Toko",
    statusTerkait: "tersedia",
  },
  {
    id: "stk-mov-base-3",
    tanggalIso: "2026-10-29",
    waktuDisplay: "29 Okt, 16.40",
    barangUnit: "SPT004",
    tipe: "kondisi",
    perubahan: "Dicuci -> Rusak",
    oleh: "Admin Toko",
    statusTerkait: "rusak",
  },
];

export function subscribeStokSources(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  if (isSupabaseConfigured()) {
    void Promise.all([
      ensureBarangHydrated(),
      ensureBookingHydrated(),
      ensureSewaHydrated(),
      ensureRiwayatHydrated(),
    ]);
  }
  const events = [
    "summit_barang_updated",
    "summit_bookings_updated",
    "summit_transaksi_updated",
    "summit_riwayat_updated",
    "storage",
  ];
  events.forEach((ev) => window.addEventListener(ev, callback));
  return () => {
    events.forEach((ev) => window.removeEventListener(ev, callback));
  };
}

export function getStokSourcesSnapshot(): StokSources {
  if (typeof window === "undefined") return SERVER_STOK_SOURCES;
  try {
    const barReady = !isSupabaseConfigured() || hasBarangHydrated();
    const bookReady = !isSupabaseConfigured() || hasBookingHydrated();
    const sewaReady = !isSupabaseConfigured() || hasSewaHydrated();
    const riwReady = !isSupabaseConfigured() || hasRiwayatHydrated();

    const sig = [
      barReady ? "1" : "0",
      bookReady ? "1" : "0",
      sewaReady ? "1" : "0",
      riwReady ? "1" : "0",
      localStorage.getItem("summit_data_barang") ?? "",
      localStorage.getItem("summit_data_units_map") ?? "",
      localStorage.getItem("summit_data_stock_history") ?? "",
      localStorage.getItem("summit_data_unit_history") ?? "",
      localStorage.getItem("summit_bookings_data") ?? "",
      localStorage.getItem("summit_transaksi_sewa_data") ?? "",
      localStorage.getItem("summit_riwayat_aktivitas") ?? "",
    ].join("||");

    if (cachedStokSig !== undefined && sig === cachedStokSig) {
      return cachedStokSources;
    }

    const next: StokSources = {
      barang: barReady ? getStoredBarang() : [],
      bookings: bookReady ? getStoredBookings() : [],
      sewa: sewaReady ? getStoredTransaksiSewa() : [],
      riwayat: riwReady ? getStoredRiwayat() : [],
      unitsMap: barReady ? getAllUnitsMap() : {},
    };

    cachedStokSig = sig;
    cachedStokSources = next;
    return cachedStokSources;
  } catch {
    return cachedStokSources;
  }
}

export function getStokSourcesServerSnapshot(): StokSources {
  return SERVER_STOK_SOURCES;
}

function matchesPeriode(rawDate: string | undefined, periode: PeriodeState): boolean {
  if (!rawDate) return false;
  const iso = rawDate.slice(0, 10);
  if (periode.mode === "harian") {
    return iso === periode.tanggal;
  }
  return iso.slice(0, 7) === periode.bulan;
}

function bookingOverlapsPeriode(bk: BookingRecord, periode: PeriodeState): boolean {
  const start = (bk.tanggalMulaiSewa || bk.tanggalPengambilan || "").slice(0, 10);
  const end = (bk.tanggalSelesaiSewa || bk.tanggalPengembalian || start).slice(0, 10);
  if (!start) return false;
  if (periode.mode === "harian") {
    return periode.tanggal >= start && periode.tanggal <= end;
  }
  const monthStart = `${periode.bulan}-01`;
  const monthEnd = `${periode.bulan}-31`;
  return start <= monthEnd && end >= monthStart;
}

function detectStatusFromText(text: string): KondisiStokLaporan | undefined {
  const lower = text.toLowerCase();
  if (lower.includes("rusak")) return "rusak";
  if (lower.includes("perawatan")) return "perawatan";
  if (lower.includes("persiapan")) return "persiapan";
  if (lower.includes("dicuci") || lower.includes("cuci")) return "dicuci";
  if (lower.includes("disewa")) return "disewa";
  if (lower.includes("tersedia") || lower.includes("penambahan stok")) return "tersedia";
  return undefined;
}

export function buildLaporanStok(
  sources: StokSources,
  periode: PeriodeState,
  filter: { query: string; kategori: string; status: FilterStatusStokLaporan }
): RingkasanLaporanStok {
  const q = filter.query.trim().toLowerCase();

  const daftarKategori = Array.from(
    new Set(sources.barang.map((b) => b.kategori).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b, "id"));

  // Hitung alokasi & barang di pelanggan dari data Booking + Sewa Admin
  const alokasiMap = new Map<string, { dibooking: number; diPelanggan: number }>();

  const linkedTakenBookingKeys = new Set<string>();
  for (const tx of sources.sewa) {
    if (tx.statusOperasional === "batal") continue;

    if (tx.statusPengambilan === "sudah_diambil") {
      if (tx.bookingId) linkedTakenBookingKeys.add(tx.bookingId.toLowerCase());
      if (tx.bookingKode) linkedTakenBookingKeys.add(tx.bookingKode.toLowerCase());
    }

    if (tx.statusPengambilan === "sudah_diambil" && tx.statusPengembalian !== "seluruhnya") {
      for (const it of tx.items || []) {
        const qty = Math.max(1, Number(it.jumlah) || 1);
        const nama = it.nama;
        if (filter.kategori !== "semua") {
          const matchedBarang = sources.barang.find(
            (b) => b.nama.toLowerCase() === nama.toLowerCase() || nama.toLowerCase().includes(b.nama.toLowerCase())
          );
          if (matchedBarang && matchedBarang.kategori !== filter.kategori) continue;
        }
        if (q && !nama.toLowerCase().includes(q)) continue;
        const prev = alokasiMap.get(nama) || { dibooking: 0, diPelanggan: 0 };
        alokasiMap.set(nama, {
          ...prev,
          diPelanggan: prev.diPelanggan + qty,
        });
      }
    }
  }

  for (const bk of sources.bookings) {
    if (bk.status !== "selesai") continue;
    const isAlreadyTaken =
      linkedTakenBookingKeys.has(bk.id.toLowerCase()) ||
      linkedTakenBookingKeys.has(bk.kode.toLowerCase());
    if (isAlreadyTaken) continue;
    if (!bookingOverlapsPeriode(bk, periode)) continue;

    for (const it of bk.items || []) {
      const qty = Math.max(1, Number(it.jumlah) || 1);
      const nama = it.nama;
      if (filter.kategori !== "semua") {
        const matchedBarang = sources.barang.find(
          (b) => b.nama.toLowerCase() === nama.toLowerCase() || nama.toLowerCase().includes(b.nama.toLowerCase())
        );
        if (matchedBarang && matchedBarang.kategori !== filter.kategori) continue;
      }
      if (q && !nama.toLowerCase().includes(q)) continue;
      const prev = alokasiMap.get(nama) || { dibooking: 0, diPelanggan: 0 };
      alokasiMap.set(nama, {
        ...prev,
        dibooking: prev.dibooking + qty,
      });
    }
  }

  const alokasiBookingSewa: AlokasiBookingSewaItem[] = Array.from(alokasiMap.entries())
    .map(([barang, val]) => ({
      barang,
      dibooking: val.dibooking,
      diPelanggan: val.diPelanggan,
    }))
    .sort((a, b) => b.dibooking + b.diPelanggan - (a.dibooking + a.diPelanggan));

  // Filter master barang berdasarkan kategori & kata kunci
  const filteredBarang = sources.barang.filter((b) => {
    if (filter.kategori !== "semua" && b.kategori !== filter.kategori) return false;
    if (q) {
      const matchNama = b.nama.toLowerCase().includes(q);
      const matchKode = b.kode.toLowerCase().includes(q);
      const matchKat = b.kategori.toLowerCase().includes(q);
      const matchVar = (b.variasi || []).some(
        (v) =>
          (v.namaVariasi || "").toLowerCase().includes(q) ||
          (v.sku || "").toLowerCase().includes(q)
      );
      if (!matchNama && !matchKode && !matchKat && !matchVar) return false;
    }
    return true;
  });

  let totalKeseluruhanUnitSewa = 0;
  let totalKeseluruhanPcsJual = 0;

  const katJenisMap = new Map<
    string,
    { kategori: string; jenis: "sewa" | "jual"; total: number; jumlahBarang: number }
  >();

  const detailBarang: BarisDetailStokBarang[] = [];

  const unitsMap = sources.unitsMap ?? getAllUnitsMap();

  for (const b of filteredBarang) {
    const vars = b.variasi || [];
    const totalStokBarang = vars.reduce((sum, v) => sum + (Number(v.stok) || 0), 0);

    if (b.jenis === "sewa") {
      totalKeseluruhanUnitSewa += totalStokBarang;
    } else {
      totalKeseluruhanPcsJual += totalStokBarang;
    }

    const kjKey = `${b.kategori}||${b.jenis}`;
    const prevKj = katJenisMap.get(kjKey) || {
      kategori: b.kategori,
      jenis: b.jenis,
      total: 0,
      jumlahBarang: 0,
    };
    katJenisMap.set(kjKey, {
      ...prevKj,
      total: prevKj.total + totalStokBarang,
      jumlahBarang: prevKj.jumlahBarang + 1,
    });

    // Baris detail per variasi
    const activeDisewaCount = sources.sewa.reduce((acc, tx) => {
      if (
        tx.statusOperasional === "batal" ||
        tx.statusPengambilan !== "sudah_diambil" ||
        tx.statusPengembalian === "seluruhnya"
      ) {
        return acc;
      }
      const matched = (tx.items || []).filter(
        (it) =>
          it.nama.toLowerCase().includes(b.nama.toLowerCase()) ||
          b.nama.toLowerCase().includes(it.nama.toLowerCase())
      );
      return acc + matched.reduce((s, it) => s + (Number(it.jumlah) || 1), 0);
    }, 0);

    for (const v of vars) {
      const stokVar = Number(v.stok) || 0;
      const unitList = b.jenis === "sewa" ? unitsMap[v.id] || [] : [];
      const counts: RingkasanKondisiStok = {
        tersedia: 0,
        disewa: 0,
        dicuci: 0,
        persiapan: 0,
        rusak: 0,
        perawatan: 0,
      };
      if (unitList.length > 0) {
        unitList.forEach((u) => {
          const cond = u.kondisi.toLowerCase();
          if (cond === "disewa") counts.disewa += 1;
          else if (cond === "dicuci") counts.dicuci += 1;
          else if (cond === "persiapan") counts.persiapan += 1;
          else if (cond === "rusak") counts.rusak += 1;
          else if (cond === "perawatan") counts.perawatan += 1;
          else counts.tersedia += 1;
        });
      }

      let kondisiUtama: KondisiStokLaporan = "tersedia";
      if (b.jenis === "sewa" && unitList.length > 0) {
        if (counts.rusak > 0) kondisiUtama = "rusak";
        else if (counts.perawatan > 0) kondisiUtama = "perawatan";
        else if (counts.dicuci > 0) kondisiUtama = "dicuci";
        else if (counts.persiapan > 0) kondisiUtama = "persiapan";
        else if (counts.disewa > 0) kondisiUtama = "disewa";
        else kondisiUtama = "tersedia";
      } else if (
        b.jenis === "sewa" &&
        activeDisewaCount > 0 &&
        stokVar > 0 &&
        activeDisewaCount >= stokVar
      ) {
        kondisiUtama = "disewa";
      }

      if (filter.status !== "semua") {
        if (b.jenis === "sewa" && unitList.length > 0) {
          if ((counts[filter.status] || 0) === 0) continue;
        } else if (kondisiUtama !== filter.status) {
          if (!(filter.status === "disewa" && b.jenis === "sewa" && activeDisewaCount > 0)) {
            continue;
          }
        }
      }

      let statusRingkas: string;
      if (b.jenis === "jual") {
        statusRingkas =
          stokVar === 0
            ? "Habis"
            : stokVar <= (v.batasStokMin || b.stokMinimum || 10)
              ? "Menipis"
              : "Aman";
      } else if (unitList.length > 0) {
        const parts: string[] = [];
        if (counts.disewa > 0) parts.push(`${counts.disewa} disewa`);
        if (counts.dicuci > 0) parts.push(`${counts.dicuci} dicuci`);
        if (counts.persiapan > 0) parts.push(`${counts.persiapan} persiapan`);
        if (counts.rusak > 0) parts.push(`${counts.rusak} rusak`);
        if (counts.perawatan > 0) parts.push(`${counts.perawatan} perawatan`);
        statusRingkas =
          parts.length > 0 ? parts.join(", ") : stokVar === 0 ? "Kosong" : "Tersedia";
      } else {
        statusRingkas = activeDisewaCount > 0 ? `${activeDisewaCount} sedang disewa` : "Tersedia";
      }

      detailBarang.push({
        id: `${b.id}-${v.id}`,
        kodeBarang: b.kode,
        namaBarang: b.nama,
        kategori: b.kategori,
        jenis: b.jenis,
        variasiNama: v.namaVariasi || v.spesifikasi || "Standar",
        totalStok: stokVar,
        satuan: b.jenis === "sewa" ? "unit" : "pcs",
        statusRingkas,
        kondisiUtama,
        kondisiCounts: b.jenis === "sewa" && unitList.length > 0 ? counts : undefined,
      });
    }
  }

  let kondisi: RingkasanKondisiStok;

  if (isSupabaseConfigured()) {
    const realCounts: RingkasanKondisiStok = {
      tersedia: 0,
      disewa: 0,
      dicuci: 0,
      persiapan: 0,
      rusak: 0,
      perawatan: 0,
    };

    filteredBarang
      .filter((b) => b.jenis === "sewa")
      .forEach((b) => {
        (b.variasi || []).forEach((v) => {
          const unitList = unitsMap[v.id] || [];
          unitList.forEach((u) => {
            const cond = u.kondisi.toLowerCase();
            if (cond === "disewa") realCounts.disewa += 1;
            else if (cond === "dicuci") realCounts.dicuci += 1;
            else if (cond === "persiapan") realCounts.persiapan += 1;
            else if (cond === "rusak") realCounts.rusak += 1;
            else if (cond === "perawatan") realCounts.perawatan += 1;
            else realCounts.tersedia += 1;
          });
        });
      });

    kondisi = realCounts;
  } else {
    // Mode offline/demo fallback
    const totalUnitSewaGlobal = sources.barang
      .filter((b) => b.jenis === "sewa")
      .reduce((sum, b) => sum + (b.variasi || []).reduce((s, v) => s + (Number(v.stok) || 0), 0), 0);

    const sewaRefRatio = totalUnitSewaGlobal > 0 ? totalKeseluruhanUnitSewa / totalUnitSewaGlobal : 1;
    const scale = (base: number) => Math.max(0, Math.round(base * sewaRefRatio));

    const realRentedCount = alokasiBookingSewa.reduce((s, a) => s + a.diPelanggan, 0);
    const disewaCount = Math.max(realRentedCount, scale(38));
    const dicuciCount = scale(9);
    const persiapanCount = scale(6);
    const rusakCount = scale(4);
    const perawatanCount = scale(3);
    const nonTersediaSum = disewaCount + dicuciCount + persiapanCount + rusakCount + perawatanCount;
    const tersediaCount =
      totalKeseluruhanUnitSewa > 0
        ? Math.max(0, totalKeseluruhanUnitSewa - Math.min(totalKeseluruhanUnitSewa, nonTersediaSum)) +
          (totalKeseluruhanUnitSewa >= 150 ? Math.max(0, 142 - (totalKeseluruhanUnitSewa - nonTersediaSum)) : 0)
        : 0;

    const isUnfiltered = filter.kategori === "semua" && q === "";
    kondisi = isUnfiltered
      ? {
          tersedia: Math.max(0, 142 + Math.max(0, totalKeseluruhanUnitSewa - totalUnitSewaGlobal)),
          disewa: Math.max(38, realRentedCount),
          dicuci: 9,
          persiapan: 6,
          rusak: 4,
          perawatan: 3,
        }
      : {
          tersedia: tersediaCount,
          disewa: disewaCount,
          dicuci: dicuciCount,
          persiapan: persiapanCount,
          rusak: rusakCount,
          perawatan: perawatanCount,
        };
  }

  const stokPerKategoriJenis: StokPerKategoriJenisItem[] = Array.from(katJenisMap.values())
    .map((item) => ({
      kategori: item.kategori,
      jenis: item.jenis,
      total: item.total,
      satuan: item.jenis === "sewa" ? ("unit" as const) : ("pcs" as const),
      jumlahBarang: item.jumlahBarang,
    }))
    .sort((a, b) => b.total - a.total);

  // Pergerakan stok & perubahan kondisi dari Riwayat Aktivitas + baseline historis
  const liveMovements: PergerakanStokItem[] = [];
  const seenStockIds = new Set<string>();
  const seenKondisiIds = new Set<string>();

  for (const r of sources.riwayat) {
    if (r.id.startsWith("stk-")) seenStockIds.add(r.id.slice(4));
    if (r.id.startsWith("knd-")) seenKondisiIds.add(r.id.slice(4));

    const isStokRelated =
      r.entitas === "unit_barang" ||
      r.jenis === "ubah_kondisi" ||
      (r.entitas === "transaksi_sewa" && r.jenis === "ubah_status");
    if (!isStokRelated) continue;

    const kondisiChange = r.perubahan?.find((p) =>
      p.field.toLowerCase().includes("kondisi")
    );
    const perubahanText = kondisiChange
      ? `${kondisiChange.sebelum} -> ${kondisiChange.sesudah}`
      : r.keterangan;

    liveMovements.push({
      id: r.id,
      tanggalIso: r.tanggalIso,
      waktuDisplay: r.waktuDisplay || formatTanggalSingkat(r.tanggalIso),
      barangUnit: r.dataTerkaitKode !== "—" ? r.dataTerkaitKode : r.entitasLabel,
      tipe: r.jenis === "ubah_kondisi" ? "kondisi" : r.entitas === "unit_barang" ? "penyesuaian" : "transaksi",
      perubahan: perubahanText,
      oleh: r.penggunaNama,
      statusTerkait: detectStatusFromText(perubahanText),
    });
  }

  const mergedMovements = [...liveMovements];
  if (isSupabaseConfigured()) {
    getStoredStockHistory().forEach((s) => {
      if (seenStockIds.has(String(s.id))) return;
      const tanggalIso =
        parseDateToIso(s.waktuIso) ||
        parseDateToIso(s.waktu) ||
        new Date().toISOString().slice(0, 10);
      mergedMovements.push({
        id: `db-stk-${s.id}`,
        tanggalIso,
        waktuDisplay: s.waktu && s.waktu !== "—" ? s.waktu : formatTanggalSingkat(tanggalIso),
        barangUnit: `${s.produkNama} (${s.variasiNama})`,
        tipe: "penyesuaian",
        perubahan: `${s.alasan || s.jenis} (${s.delta >= 0 ? `+${s.delta}` : s.delta})${s.keterangan ? ` · ${s.keterangan}` : ""}`,
        oleh: s.petugas,
        statusTerkait: "tersedia",
      });
    });

    getStoredUnitConditionHistory().forEach((k) => {
      if (seenKondisiIds.has(String(k.id))) return;
      const tanggalIso =
        parseDateToIso(k.waktuIso) ||
        parseDateToIso(k.waktu) ||
        new Date().toISOString().slice(0, 10);
      const text = `${k.kondisiLama || "—"} -> ${k.kondisiBaru}`;
      mergedMovements.push({
        id: `db-knd-${k.id}`,
        tanggalIso,
        waktuDisplay: k.waktu && k.waktu !== "—" ? k.waktu : formatTanggalSingkat(tanggalIso),
        barangUnit: k.kodeUnit,
        tipe: "kondisi",
        perubahan: text,
        oleh: k.petugas,
        statusTerkait: detectStatusFromText(text),
      });
    });
  } else {
    for (const base of BASELINE_PERGERAKAN_STOK) {
      const dup = mergedMovements.some(
        (m) =>
          m.barangUnit.toLowerCase() === base.barangUnit.toLowerCase() &&
          m.tanggalIso === base.tanggalIso
      );
      if (!dup) mergedMovements.push(base);
    }
  }

  const pergerakanStok = mergedMovements
    .filter((mov) => {
      if (!matchesPeriode(mov.tanggalIso, periode)) return false;
      if (filter.status !== "semua" && mov.statusTerkait && mov.statusTerkait !== filter.status) {
        return false;
      }
      if (q) {
        const matchUnit = mov.barangUnit.toLowerCase().includes(q);
        const matchKet = mov.perubahan.toLowerCase().includes(q);
        const matchOleh = mov.oleh.toLowerCase().includes(q);
        if (!matchUnit && !matchKet && !matchOleh) return false;
      }
      return true;
    })
    .sort((a, b) => (a.tanggalIso < b.tanggalIso ? 1 : a.tanggalIso > b.tanggalIso ? -1 : 0));

  return {
    totalKeseluruhanUnitSewa,
    totalKeseluruhanPcsJual,
    kondisi,
    daftarKategori,
    stokPerKategoriJenis,
    alokasiBookingSewa,
    pergerakanStok,
    detailBarang,
  };
}

function escCsv(val: string | number): string {
  const s = String(val);
  if (s.includes(",") || s.includes('"') || s.includes("\n")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function buildStokCsv(rows: BarisDetailStokBarang[]): string {
  const header = ["Kode", "Nama Barang", "Kategori", "Jenis", "Variasi", "Total Stok", "Satuan", "Status"];
  const lines = [
    header.map(escCsv).join(","),
    ...rows.map((r) =>
      [
        r.kodeBarang,
        r.namaBarang,
        r.kategori,
        r.jenis === "sewa" ? "Sewa" : "Jual",
        r.variasiNama,
        r.totalStok,
        r.satuan,
        r.statusRingkas,
      ]
        .map(escCsv)
        .join(",")
    ),
  ];
  return `\uFEFF${lines.join("\r\n")}`;
}

export function buildStokExcelHtml(
  ringkasan: RingkasanLaporanStok,
  periodeLabel: string,
  includeSummary: boolean
): string {
  const esc = (str: string) =>
    str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const summaryHtml = includeSummary
    ? `
      <table border="1">
        <tr><th colspan="2">Ringkasan Kondisi Stok (${esc(periodeLabel)})</th></tr>
        <tr><td>Tersedia</td><td>${ringkasan.kondisi.tersedia}</td></tr>
        <tr><td>Disewa</td><td>${ringkasan.kondisi.disewa}</td></tr>
        <tr><td>Dicuci</td><td>${ringkasan.kondisi.dicuci}</td></tr>
        <tr><td>Persiapan</td><td>${ringkasan.kondisi.persiapan}</td></tr>
        <tr><td>Rusak</td><td>${ringkasan.kondisi.rusak}</td></tr>
        <tr><td>Perawatan</td><td>${ringkasan.kondisi.perawatan}</td></tr>
        <tr><td>Total Barang Sewa (Unit)</td><td>${ringkasan.totalKeseluruhanUnitSewa}</td></tr>
        <tr><td>Total Barang Jual (Pcs)</td><td>${ringkasan.totalKeseluruhanPcsJual}</td></tr>
      </table><br/>`
    : "";

  const rowsHtml = ringkasan.detailBarang
    .map(
      (r) =>
        `<tr>
          <td>${esc(r.kodeBarang)}</td>
          <td>${esc(r.namaBarang)}</td>
          <td>${esc(r.kategori)}</td>
          <td>${r.jenis === "sewa" ? "Sewa" : "Jual"}</td>
          <td>${esc(r.variasiNama)}</td>
          <td>${r.totalStok} ${esc(r.satuan)}</td>
          <td>${esc(r.statusRingkas)}</td>
        </tr>`
    )
    .join("");

  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8" /></head>
<body>
  ${summaryHtml}
  <table border="1">
    <thead>
      <tr>
        <th>Kode</th>
        <th>Nama Barang</th>
        <th>Kategori</th>
        <th>Jenis</th>
        <th>Variasi</th>
        <th>Total Stok</th>
        <th>Status</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
</body>
</html>`;
}

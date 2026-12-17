// src/features/laporan/keuanganEngine.ts
import { isSupabaseConfigured } from "@/lib/supabase/browser";
import {
  ensureBookingHydrated,
  getStoredBookings,
  hasBookingHydrated,
} from "@/features/booking/bookingStore";
import { INITIAL_BOOKINGS } from "@/features/booking/mockData";
import { BookingRecord } from "@/features/booking/types";
import { INITIAL_PENGELUARAN } from "@/features/pengeluaran/mockData";
import {
  ensurePengeluaranHydrated,
  getStoredPengeluaran,
  hasPengeluaranHydrated,
} from "@/features/pengeluaran/pengeluaranStore";
import { PengeluaranRecord } from "@/features/pengeluaran/types";
import { INITIAL_TRANSAKSI_JUAL } from "@/features/transaksi-jual/mockData";
import {
  ensureJualHydrated,
  getStoredTransaksiJual,
  hasJualHydrated,
} from "@/features/transaksi-jual/jualStore";
import { TransaksiJualRecord } from "@/features/transaksi-jual/types";
import { INITIAL_TRANSAKSI_SEWA } from "@/features/transaksi-sewa/mockData";
import {
  ensureSewaHydrated,
  getStoredTransaksiSewa,
  hasSewaHydrated,
} from "@/features/transaksi-sewa/sewaStore";
import { TransaksiSewaRecord } from "@/features/transaksi-sewa/types";
import {
  BarisDetailKeuangan,
  PengeluaranPerKategoriItem,
  PeriodeMode,
  PeriodeState,
  RingkasanLaporanKeuangan,
} from "./types";

export interface KeuanganSources {
  sewa: TransaksiSewaRecord[];
  jual: TransaksiJualRecord[];
  bookings: BookingRecord[];
  pengeluaran: PengeluaranRecord[];
}

const EMPTY_SOURCES: KeuanganSources = {
  sewa: [],
  jual: [],
  bookings: [],
  pengeluaran: [],
};

const SERVER_SOURCES: KeuanganSources = isSupabaseConfigured()
  ? EMPTY_SOURCES
  : {
      sewa: INITIAL_TRANSAKSI_SEWA,
      jual: INITIAL_TRANSAKSI_JUAL,
      bookings: INITIAL_BOOKINGS,
      pengeluaran: INITIAL_PENGELUARAN,
    };

let cachedSignature: string | undefined = undefined;
let cachedSources: KeuanganSources = SERVER_SOURCES;

const BULAN_PANJANG = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

const BULAN_PENDEK = [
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

const BULAN_MAP_FLEX: Record<string, string> = {
  jan: "01",
  januari: "01",
  feb: "02",
  februari: "02",
  mar: "03",
  maret: "03",
  apr: "04",
  april: "04",
  mei: "05",
  jun: "06",
  juni: "06",
  jul: "07",
  juli: "07",
  agu: "08",
  agustus: "08",
  sep: "09",
  september: "09",
  okt: "10",
  oktober: "10",
  nov: "11",
  november: "11",
  des: "12",
  desember: "12",
};

/**
 * Mengonversi format tanggal ISO ("2026-11-02", ISO timestamp UTC/WIB) maupun tampilan Indonesia
 * ("12 – 15 Nov 2026", "16 Des 2026, 14:20 WIB", "16 Des, 14.20") menjadi "YYYY-MM-DD".
 */
export function parseDateToIso(raw: string | undefined): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";

  if (/^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}.*(?:Z|[+-]\d{2}:?\d{2}))$/i.test(trimmed)) {
    const dt = new Date(trimmed);
    if (!Number.isNaN(dt.getTime())) {
      return new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Jakarta",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(dt);
    }
  }

  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    return trimmed.slice(0, 10);
  }

  const matchWithYear = trimmed.match(/(\d{1,2})\s*(?:[–-]\s*\d{1,2}\s*)?([A-Za-z]+)\s*(\d{4})/);
  if (matchWithYear) {
    const day = matchWithYear[1].padStart(2, "0");
    const monthNum = BULAN_MAP_FLEX[matchWithYear[2].toLowerCase()];
    const year = matchWithYear[3];
    if (monthNum) {
      return `${year}-${monthNum}-${day}`;
    }
  }

  const matchNoYear = trimmed.match(/(\d{1,2})\s+([A-Za-z]+)/);
  if (matchNoYear) {
    const day = matchNoYear[1].padStart(2, "0");
    const monthNum = BULAN_MAP_FLEX[matchNoYear[2].toLowerCase()];
    if (monthNum) {
      const year = getTodayIso().slice(0, 4);
      return `${year}-${monthNum}-${day}`;
    }
  }

  return "";
}

export function getTodayIso(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function getCurrentMonthIso(): string {
  return getTodayIso().slice(0, 7);
}

export function getDefaultLaporanBulan(): string {
  const current = getCurrentMonthIso();
  if (isSupabaseConfigured()) return current;
  return "2026-11" <= current ? "2026-11" : current;
}

export function getDefaultLaporanTanggal(): string {
  const today = getTodayIso();
  if (isSupabaseConfigured()) return today;
  return "2026-11-02" <= today ? "2026-11-02" : today;
}

export function clampPeriodeValue(mode: PeriodeMode, rawValue: string | null | undefined): string {
  if (mode === "harian") {
    const today = getTodayIso();
    if (!rawValue || !/^\d{4}-\d{2}-\d{2}$/.test(rawValue)) {
      return getDefaultLaporanTanggal();
    }
    return rawValue > today ? today : rawValue;
  }
  const currentMonth = getCurrentMonthIso();
  if (!rawValue || !/^\d{4}-\d{2}$/.test(rawValue)) {
    return getDefaultLaporanBulan();
  }
  return rawValue > currentMonth ? currentMonth : rawValue;
}

export function formatTanggalSingkat(isoDate: string): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}/.test(isoDate)) return "—";
  const [, mStr, dStr] = isoDate.slice(0, 10).split("-");
  const mIdx = Number(mStr) - 1;
  const day = Number(dStr);
  if (mIdx < 0 || mIdx > 11 || Number.isNaN(day)) return isoDate;
  return `${day} ${BULAN_PENDEK[mIdx]}`;
}

export function formatPeriodeLabel(mode: PeriodeMode, value: string): string {
  if (mode === "harian") {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
    const [yStr, mStr, dStr] = value.split("-");
    const mIdx = Number(mStr) - 1;
    return `${Number(dStr)} ${BULAN_PANJANG[mIdx] ?? mStr} ${yStr}`;
  }
  if (!/^\d{4}-\d{2}$/.test(value)) return value;
  const [yStr, mStr] = value.split("-");
  const year = Number(yStr);
  const month = Number(mStr);
  const lastDay = new Date(year, month, 0).getDate();
  return `1 – ${lastDay} ${BULAN_PANJANG[month - 1] ?? mStr} ${year}`;
}

export function getMonthOptions(
  count = 12,
  selectedMonth?: string
): { value: string; label: string }[] {
  const currentMonth = getCurrentMonthIso();
  const [curY, curM] = currentMonth.split("-").map(Number);
  const options: { value: string; label: string }[] = [];

  for (let i = 0; i < count; i += 1) {
    const d = new Date(curY, curM - 1 - i, 1);
    const y = d.getFullYear();
    const m = d.getMonth() + 1;
    const val = `${y}-${String(m).padStart(2, "0")}`;
    options.push({
      value: val,
      label: `${BULAN_PANJANG[m - 1]} ${y}`,
    });
  }

  if (selectedMonth && /^\d{4}-\d{2}$/.test(selectedMonth) && !options.some((o) => o.value === selectedMonth)) {
    const [yStr, mStr] = selectedMonth.split("-");
    const m = Number(mStr);
    options.push({
      value: selectedMonth,
      label: `${BULAN_PANJANG[m - 1] ?? mStr} ${yStr}`,
    });
    options.sort((a, b) => (a.value < b.value ? 1 : -1));
  }

  return options;
}

export function stepPeriode(
  mode: PeriodeMode,
  value: string,
  delta: -1 | 1
): { nextValue: string; canStepForward: boolean } {
  if (mode === "harian") {
    const today = getTodayIso();
    const [y, m, d] = clampPeriodeValue("harian", value).split("-").map(Number);
    const dt = new Date(y, m - 1, d + delta);
    const nextIso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(
      dt.getDate()
    ).padStart(2, "0")}`;
    const clamped = nextIso > today ? today : nextIso;
    return {
      nextValue: clamped,
      canStepForward: clampPeriodeValue("harian", value) < today,
    };
  }

  const currentMonth = getCurrentMonthIso();
  const [y, m] = clampPeriodeValue("bulanan", value).split("-").map(Number);
  const dt = new Date(y, m - 1 + delta, 1);
  const nextMonth = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
  const clamped = nextMonth > currentMonth ? currentMonth : nextMonth;
  return {
    nextValue: clamped,
    canStepForward: clampPeriodeValue("bulanan", value) < currentMonth,
  };
}

export function canStepPeriodeForward(mode: PeriodeMode, value: string): boolean {
  if (mode === "harian") {
    return clampPeriodeValue("harian", value) < getTodayIso();
  }
  return clampPeriodeValue("bulanan", value) < getCurrentMonthIso();
}

export function subscribeKeuanganSources(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  if (isSupabaseConfigured()) {
    void Promise.all([
      ensureSewaHydrated(),
      ensureJualHydrated(),
      ensureBookingHydrated(),
      ensurePengeluaranHydrated(),
    ]);
  }
  const events = [
    "summit_transaksi_updated",
    "summit_transaksijual_updated",
    "summit_bookings_updated",
    "summit_pengeluaran_updated",
    "storage",
  ];
  events.forEach((ev) => window.addEventListener(ev, callback));
  return () => {
    events.forEach((ev) => window.removeEventListener(ev, callback));
  };
}

export function getKeuanganSourcesSnapshot(): KeuanganSources {
  if (typeof window === "undefined") return SERVER_SOURCES;
  try {
    const sewaReady = !isSupabaseConfigured() || hasSewaHydrated();
    const jualReady = !isSupabaseConfigured() || hasJualHydrated();
    const bookReady = !isSupabaseConfigured() || hasBookingHydrated();
    const pglReady = !isSupabaseConfigured() || hasPengeluaranHydrated();

    const sig = [
      sewaReady ? "1" : "0",
      jualReady ? "1" : "0",
      bookReady ? "1" : "0",
      pglReady ? "1" : "0",
      localStorage.getItem("summit_transaksi_sewa_data") ?? "",
      localStorage.getItem("summit_transaksi_jual_data") ?? "",
      localStorage.getItem("summit_bookings_data") ?? "",
      localStorage.getItem("summit_data_pengeluaran") ?? "",
    ].join("||");

    if (cachedSignature !== undefined && sig === cachedSignature) {
      return cachedSources;
    }

    const next: KeuanganSources = {
      sewa: sewaReady ? getStoredTransaksiSewa() : [],
      jual: jualReady ? getStoredTransaksiJual() : [],
      bookings: bookReady ? getStoredBookings() : [],
      pengeluaran: pglReady ? getStoredPengeluaran() : [],
    };

    cachedSignature = sig;
    cachedSources = next;
    return cachedSources;
  } catch {
    return cachedSources;
  }
}

export function getKeuanganSourcesServerSnapshot(): KeuanganSources {
  return SERVER_SOURCES;
}

function matchesPeriode(rawDate: string | undefined, periode: PeriodeState): boolean {
  if (!rawDate) return false;
  const iso = rawDate.slice(0, 10);
  if (periode.mode === "harian") {
    return iso === periode.tanggal;
  }
  return iso.slice(0, 7) === periode.bulan;
}

export function formatRupiah(nominal: number): string {
  const absFormatted = Math.round(Math.abs(nominal)).toLocaleString("id-ID");
  return nominal < 0 ? `- Rp ${absFormatted}` : `Rp ${absFormatted}`;
}

export function buildLaporanKeuangan(
  sources: KeuanganSources,
  periode: PeriodeState
): RingkasanLaporanKeuangan {
  let tagihanSewa = 0;
  let tagihanJual = 0;
  let belumDiterima = 0;
  let diterimaSewaJual = 0;
  let dendaKeterlambatan = 0;
  let biayaKerusakan = 0;
  let biayaKehilangan = 0;
  let dpHangus = 0;
  let totalPengeluaran = 0;
  let pengeluaranSudahDibayar = 0;
  let pengeluaranBelumDibayar = 0;

  const unpaidTxKeys = new Set<string>();
  const kategoriAgg = new Map<string, { nominal: number; count: number }>();
  const barisDetail: BarisDetailKeuangan[] = [];

  const linkedBookingKeys = new Set<string>();
  for (const tx of sources.sewa) {
    if (tx.statusOperasional === "batal") continue;
    if (tx.bookingId) linkedBookingKeys.add(tx.bookingId.toLowerCase());
    if (tx.bookingKode) linkedBookingKeys.add(tx.bookingKode.toLowerCase());
  }

  // 1. Transaksi Penyewaan & Biaya Tambahan Pengembalian
  for (const tx of sources.sewa) {
    if (tx.statusOperasional === "batal") continue;

    const txTanggalIso = (tx.tglMulai || tx.waktuDibuat || "").slice(0, 10);
    const txInPeriode = matchesPeriode(txTanggalIso, periode);

    const sumItems = Array.isArray(tx.items)
      ? tx.items.reduce((acc, it) => acc + (Number(it.subtotal) || 0), 0)
      : 0;
    const tambahan = Number(tx.biayaTambahan) || 0;
    const tagihanPokok =
      typeof tx.totalSewa === "number"
        ? tx.totalSewa
        : Number(tx.totalTagihan) > 0
          ? Math.max(0, (Number(tx.totalTagihan) || 0) - tambahan)
          : Math.max(0, sumItems - (Number(tx.diskon) || 0));

    const isLunas = tx.status === "lunas" || tx.statusPembayaran === "lunas";
    const totalTagihanAll = tagihanPokok + tambahan;
    const totalDibayarAll =
      typeof tx.totalDibayar === "number"
        ? tx.totalDibayar
        : isLunas
          ? totalTagihanAll
          : Math.max(0, totalTagihanAll - Math.max(0, Number(tx.sisaTagihan) || 0));

    // 1A. Sewa Pokok (Tagihan pada periode mulai sewa & pembayaran sesuai waktu pembayaran aktual)
    if (tx.pembayaranList && tx.pembayaranList.length > 0) {
      const sewaPays = tx.pembayaranList.filter(
        (p) => p.jenis === "dp" || p.jenis === "pelunasan"
      );
      const totalPokokPaidAll = sewaPays.reduce((s, p) => s + (Number(p.nominal) || 0), 0);
      const belumPokok = isLunas ? 0 : Math.max(0, tagihanPokok - totalPokokPaidAll);
      const sewaPaysInPeriode = sewaPays.filter((p) => matchesPeriode(p.tanggalIso, periode));
      const diterimaPokokPeriode = Math.min(
        tagihanPokok,
        sewaPaysInPeriode.reduce((s, p) => s + (Number(p.nominal) || 0), 0)
      );

      if (txInPeriode) {
        tagihanSewa += tagihanPokok;
        belumDiterima += belumPokok;
        if (belumPokok > 0) unpaidTxKeys.add(`sewa-${tx.id}`);
        diterimaSewaJual += diterimaPokokPeriode;

        barisDetail.push({
          id: `det-sewa-${tx.id}`,
          tanggalIso: txTanggalIso,
          tanggalDisplay: formatTanggalSingkat(txTanggalIso),
          kode: tx.kode,
          href: "/owner/transaksi/sewa",
          jenis: "sewa",
          keterangan: tx.pelanggan?.nama || "Pelanggan Sewa",
          subKeterangan: tx.barangDiPelanggan || tx.periodeDisplay,
          tagihan: tagihanPokok,
          diterima: diterimaPokokPeriode,
          keluar: 0,
        });
      } else if (diterimaPokokPeriode > 0) {
        const payTanggalIso =
          sewaPaysInPeriode[sewaPaysInPeriode.length - 1]?.tanggalIso || txTanggalIso;
        diterimaSewaJual += diterimaPokokPeriode;

        barisDetail.push({
          id: `det-sewa-pay-${tx.id}`,
          tanggalIso: payTanggalIso,
          tanggalDisplay: formatTanggalSingkat(payTanggalIso),
          kode: tx.kode,
          href: "/owner/transaksi/sewa",
          jenis: "sewa",
          keterangan: tx.pelanggan?.nama || "Pelanggan Sewa",
          subKeterangan: "Pembayaran sewa (DP / Pelunasan)",
          tagihan: 0,
          diterima: diterimaPokokPeriode,
          keluar: 0,
        });
      }
    } else if (txInPeriode) {
      const diterimaPokok = isLunas
        ? tagihanPokok
        : Math.min(tagihanPokok, totalDibayarAll);
      const belumPokok = isLunas ? 0 : Math.max(0, tagihanPokok - diterimaPokok);

      tagihanSewa += tagihanPokok;
      diterimaSewaJual += diterimaPokok;
      belumDiterima += belumPokok;
      if (belumPokok > 0) unpaidTxKeys.add(`sewa-${tx.id}`);

      barisDetail.push({
        id: `det-sewa-${tx.id}`,
        tanggalIso: txTanggalIso,
        tanggalDisplay: formatTanggalSingkat(txTanggalIso),
        kode: tx.kode,
        href: "/owner/transaksi/sewa",
        jenis: "sewa",
        keterangan: tx.pelanggan?.nama || "Pelanggan Sewa",
        subKeterangan: tx.barangDiPelanggan || tx.periodeDisplay,
        tagihan: tagihanPokok,
        diterima: diterimaPokok,
        keluar: 0,
      });
    }

    // 1B. Biaya Tambahan (Denda/Kerusakan/Kehilangan) berdasarkan tanggal aktual & status pembayaran
    if (tx.biayaTambahanList && tx.biayaTambahanList.length > 0) {
      const biayaPays = (tx.pembayaranList || []).filter((p) => p.jenis === "biaya_tambahan");
      let remainingPaidPool = biayaPays.reduce((s, p) => s + (Number(p.nominal) || 0), 0);
      if (remainingPaidPool === 0 && isLunas) {
        remainingPaidPool = Math.max(0, totalDibayarAll - tagihanPokok);
      }
      const biayaPayDate = biayaPays[biayaPays.length - 1]?.tanggalIso;

      for (const bt of tx.biayaTambahanList) {
        const nominalBt = Number(bt.nominal) || 0;
        const diterimaBt = Math.min(nominalBt, remainingPaidPool);
        remainingPaidPool = Math.max(0, remainingPaidPool - diterimaBt);
        const belumBt = Math.max(0, nominalBt - diterimaBt);
        const eventDateIso = diterimaBt > 0 && biayaPayDate ? biayaPayDate : bt.tanggalIso;

        if (!matchesPeriode(eventDateIso, periode)) continue;

        if (diterimaBt > 0) {
          if (bt.jenis === "kehilangan") {
            biayaKehilangan += diterimaBt;
          } else if (bt.jenis === "kerusakan") {
            biayaKerusakan += diterimaBt;
          } else {
            dendaKeterlambatan += diterimaBt;
          }
        }
        if (belumBt > 0) {
          belumDiterima += belumBt;
          unpaidTxKeys.add(`sewa-${tx.id}`);
        }

        const custNama = tx.pelanggan?.nama || "Pelanggan Sewa";
        barisDetail.push({
          id: `det-tmb-${tx.id}-${bt.id}`,
          tanggalIso: eventDateIso,
          tanggalDisplay: formatTanggalSingkat(eventDateIso),
          kode: tx.kode,
          href: "/owner/pengembalian",
          jenis: "tambahan",
          keterangan: (bt.alasan || "Biaya tambahan").replace(/^\(|\)$/g, ""),
          subKeterangan:
            belumBt > 0
              ? `${custNama} · ${diterimaBt > 0 ? "Sebagian dibayar" : "Belum dibayar"}`
              : custNama,
          tagihan: nominalBt,
          diterima: diterimaBt,
          keluar: 0,
        });
      }
    } else if (tambahan > 0) {
      const tglTambahan = (tx.tglSelesai || txTanggalIso).slice(0, 10);
      if (matchesPeriode(tglTambahan, periode)) {
        const diterimaBt = isLunas
          ? tambahan
          : Math.max(0, Math.min(tambahan, totalDibayarAll - tagihanPokok));
        const belumBt = Math.max(0, tambahan - diterimaBt);

        if (diterimaBt > 0) {
          const ketRaw = tx.biayaTambahanKet || "Denda keterlambatan";
          const ketLower = ketRaw.toLowerCase();
          if (ketLower.includes("hilang")) {
            biayaKehilangan += diterimaBt;
          } else if (ketLower.includes("rusak")) {
            biayaKerusakan += diterimaBt;
          } else {
            dendaKeterlambatan += diterimaBt;
          }
        }
        if (belumBt > 0) {
          belumDiterima += belumBt;
          unpaidTxKeys.add(`sewa-${tx.id}`);
        }

        const ketClean = (tx.biayaTambahanKet || "Denda keterlambatan").replace(/^\(|\)$/g, "");
        const custNama = tx.pelanggan?.nama || "Pelanggan Sewa";
        barisDetail.push({
          id: `det-tmb-${tx.id}`,
          tanggalIso: tglTambahan,
          tanggalDisplay: formatTanggalSingkat(tglTambahan),
          kode: tx.kode,
          href: "/owner/pengembalian",
          jenis: "tambahan",
          keterangan: ketClean,
          subKeterangan: belumBt > 0 ? `${custNama} · Belum dibayar` : custNama,
          tagihan: tambahan,
          diterima: diterimaBt,
          keluar: 0,
        });
      }
    }
  }

  // 2. Booking (DP hangus pada booking dibatalkan/hangus & DP booking Selesai/Draft dp_sebagian yg belum masuk sewa)
  for (const bk of sources.bookings) {
    if (bk.status === "dibatalkan" || bk.status === "hangus") {
      const cancelDateIso =
        bk.waktuPembatalanIso ||
        parseDateToIso(bk.waktuPembatalan) ||
        (bk.tanggalBooking || bk.tanggalPengambilan || "").slice(0, 10);
      const paidHangus =
        Number(bk.dpDibayar) || (bk.dpStatus === "hangus" ? Number(bk.dpNominal) || 0 : 0);

      if (bk.dpStatus === "hangus" && paidHangus > 0 && matchesPeriode(cancelDateIso, periode)) {
        dpHangus += paidHangus;
        barisDetail.push({
          id: `det-bkh-${bk.id}`,
          tanggalIso: cancelDateIso,
          tanggalDisplay: formatTanggalSingkat(cancelDateIso),
          kode: bk.kode,
          href: "/owner/booking",
          jenis: "tambahan",
          keterangan: "DP hangus (booking batal)",
          subKeterangan: bk.pelanggan?.nama,
          tagihan: paidHangus,
          diterima: paidHangus,
          keluar: 0,
        });
      }
      continue;
    }

    if (bk.status === "selesai" || bk.status === "draft") {
      const alreadyLinked =
        linkedBookingKeys.has(bk.id.toLowerCase()) ||
        linkedBookingKeys.has(bk.kode.toLowerCase());
      if (alreadyLinked) continue;

      const paidDpTotal =
        bk.dpPembayaranList && bk.dpPembayaranList.length > 0
          ? bk.dpPembayaranList.reduce((s, p) => s + (Number(p.nominal) || 0), 0)
          : Number(
              bk.dpDibayar ??
                (bk.dpStatus === "lunas" || bk.dpStatus === "sebagian" ? bk.dpNominal : 0)
            ) || 0;

      const bookingDateIso = (bk.tanggalBooking || bk.tanggalPengambilan || "").slice(0, 10);
      const bookingInPeriode = matchesPeriode(bookingDateIso, periode);

      let dpInPeriode = 0;
      let dpDateIso = bookingDateIso;
      if (bk.dpPembayaranList && bk.dpPembayaranList.length > 0) {
        const matchingDp = bk.dpPembayaranList.filter((p) =>
          matchesPeriode(p.tanggalIso, periode)
        );
        dpInPeriode = matchingDp.reduce((s, p) => s + (Number(p.nominal) || 0), 0);
        if (matchingDp.length > 0) {
          dpDateIso = matchingDp[matchingDp.length - 1].tanggalIso;
        }
      } else if (bookingInPeriode && paidDpTotal > 0) {
        dpInPeriode = paidDpTotal;
      }

      if (paidDpTotal <= 0 && (bk.status !== "selesai" || !bookingInPeriode)) continue;

      if (bk.status === "selesai") {
        const tagihan = Number(bk.totalBiaya) || 0;
        const diterimaTotal = Math.min(tagihan, paidDpTotal);
        const belum = Math.max(0, tagihan - diterimaTotal);

        if (!bookingInPeriode && dpInPeriode <= 0) continue;

        if (bookingInPeriode) {
          tagihanSewa += tagihan;
          belumDiterima += belum;
          if (belum > 0) unpaidTxKeys.add(`bk-${bk.id}`);
        }
        const diterimaRow = Math.min(tagihan, dpInPeriode);
        diterimaSewaJual += diterimaRow;

        barisDetail.push({
          id: `det-bk-${bk.id}`,
          tanggalIso: dpDateIso || bookingDateIso,
          tanggalDisplay: formatTanggalSingkat(dpDateIso || bookingDateIso),
          kode: bk.kode,
          href: "/owner/booking",
          jenis: "sewa",
          keterangan: bk.pelanggan?.nama || "Booking Pelanggan",
          subKeterangan:
            bk.dpStatus === "sebagian"
              ? "DP sebagian diterima (menunggu pengambilan)"
              : "DP booking diterima (menunggu pengambilan)",
          tagihan: bookingInPeriode ? tagihan : 0,
          diterima: diterimaRow,
          keluar: 0,
        });
      } else if (dpInPeriode > 0) {
        // Booking draft dengan status dp_sebagian yang sudah menerima uang DP
        diterimaSewaJual += dpInPeriode;
        barisDetail.push({
          id: `det-bk-${bk.id}`,
          tanggalIso: dpDateIso || bookingDateIso,
          tanggalDisplay: formatTanggalSingkat(dpDateIso || bookingDateIso),
          kode: bk.kode,
          href: "/owner/booking",
          jenis: "sewa",
          keterangan: bk.pelanggan?.nama || "Booking Draft",
          subKeterangan: "DP sebagian diterima (booking draft)",
          tagihan: 0,
          diterima: dpInPeriode,
          keluar: 0,
        });
      }
    }
  }

  // 3. Transaksi Penjualan (bedakan lunas vs belum_lunas/belum_dibayar)
  for (const tx of sources.jual) {
    if (tx.status === "dibatalkan") continue;
    const txTanggalIso = (tx.waktu || "").slice(0, 10);
    const txInPeriode = matchesPeriode(txTanggalIso, periode);

    const total = Number(tx.total) || 0;
    const isJualLunas = tx.status === "selesai" || tx.statusPembayaran === "lunas";
    const paidTotal = isJualLunas
      ? total
      : Math.min(
          total,
          Math.max(
            0,
            Number(
              tx.totalDibayar ?? (tx.statusPembayaran === "belum_dibayar" ? 0 : tx.nominalBayar)
            ) || 0
          )
        );
    const belum = Math.max(0, total - paidTotal);

    let diterimaPeriode = 0;
    let payDateIso = txTanggalIso;
    if (tx.pembayaranList && tx.pembayaranList.length > 0) {
      const matchingPay = tx.pembayaranList.filter((p) =>
        matchesPeriode(p.tanggalIso, periode)
      );
      diterimaPeriode = Math.min(
        total,
        matchingPay.reduce((s, p) => s + (Number(p.nominal) || 0), 0)
      );
      if (matchingPay.length > 0) {
        payDateIso = matchingPay[matchingPay.length - 1].tanggalIso;
      }
    } else if (txInPeriode) {
      diterimaPeriode = paidTotal;
    }

    if (txInPeriode) {
      tagihanJual += total;
      belumDiterima += belum;
      if (belum > 0) unpaidTxKeys.add(`jual-${tx.id}`);
      diterimaSewaJual += diterimaPeriode;

      barisDetail.push({
        id: `det-jual-${tx.id}`,
        tanggalIso: txTanggalIso,
        tanggalDisplay: formatTanggalSingkat(txTanggalIso),
        kode: tx.kode,
        href: "/owner/transaksi/jual",
        jenis: "jual",
        keterangan: tx.pelanggan?.nama || "Pelanggan Walk-in",
        subKeterangan:
          belum > 0 ? `${tx.barangRingkasan} · Belum lunas` : tx.barangRingkasan,
        tagihan: total,
        diterima: diterimaPeriode,
        keluar: 0,
      });
    } else if (diterimaPeriode > 0) {
      diterimaSewaJual += diterimaPeriode;
      barisDetail.push({
        id: `det-jual-pay-${tx.id}`,
        tanggalIso: payDateIso,
        tanggalDisplay: formatTanggalSingkat(payDateIso),
        kode: tx.kode,
        href: "/owner/transaksi/jual",
        jenis: "jual",
        keterangan: tx.pelanggan?.nama || "Pelanggan Walk-in",
        subKeterangan: "Pelunasan penjualan",
        tagihan: 0,
        diterima: diterimaPeriode,
        keluar: 0,
      });
    }
  }

  // 4. Pengeluaran Operasional
  for (const item of sources.pengeluaran) {
    const tanggalIso = (item.tanggal || "").slice(0, 10);
    if (!matchesPeriode(tanggalIso, periode)) continue;

    const nominal = Number(item.nominal) || 0;
    totalPengeluaran += nominal;
    if (item.statusBayar === "sudah_dibayar") {
      pengeluaranSudahDibayar += nominal;
    } else {
      pengeluaranBelumDibayar += nominal;
    }

    const kat = item.kategoriNama || "Lainnya";
    const prevKat = kategoriAgg.get(kat) || { nominal: 0, count: 0 };
    kategoriAgg.set(kat, {
      nominal: prevKat.nominal + nominal,
      count: prevKat.count + 1,
    });

    barisDetail.push({
      id: `det-pgl-${item.id}`,
      tanggalIso,
      tanggalDisplay: formatTanggalSingkat(tanggalIso),
      kode: "—",
      href: "/owner/pengeluaran",
      jenis: "pengeluaran",
      keterangan: item.keterangan,
      subKeterangan:
        item.statusBayar === "belum_dibayar" ? `${kat} · Belum dibayar` : kat,
      tagihan: 0,
      diterima: 0,
      keluar: nominal,
    });
  }

  barisDetail.sort((a, b) => (a.tanggalIso < b.tanggalIso ? 1 : a.tanggalIso > b.tanggalIso ? -1 : 0));

  const pengeluaranPerKategori: PengeluaranPerKategoriItem[] = Array.from(kategoriAgg.entries())
    .map(([kategori, val]) => ({
      kategori,
      nominal: val.nominal,
      jumlahTransaksi: val.count,
      proporsiPersen: totalPengeluaran > 0 ? Math.round((val.nominal / totalPengeluaran) * 100) : 0,
    }))
    .sort((a, b) => b.nominal - a.nominal);

  const totalTagihan = tagihanSewa + tagihanJual;
  const totalPenerimaanTambahan = dendaKeterlambatan + biayaKerusakan + biayaKehilangan + dpHangus;
  const totalPembayaranDiterima = diterimaSewaJual + totalPenerimaanTambahan;
  const selisih = totalPembayaranDiterima - totalPengeluaran;

  return {
    tagihanSewa,
    tagihanJual,
    totalTagihan,
    belumDiterima,
    jumlahBelumLunas: unpaidTxKeys.size,
    diterimaSewaJual,
    dendaKeterlambatan,
    biayaKerusakan,
    biayaKehilangan,
    dpHangus,
    totalPenerimaanTambahan,
    totalPembayaranDiterima,
    totalPengeluaran,
    pengeluaranSudahDibayar,
    pengeluaranBelumDibayar,
    selisih,
    pengeluaranPerKategori,
    barisDetail,
  };
}

function escapeCsvCell(val: string | number): string {
  const s = String(val);
  if (s.includes(",") || s.includes('"') || s.includes("\n")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function buildKeuanganCsv(rows: BarisDetailKeuangan[]): string {
  const header = ["Tanggal", "Kode", "Jenis", "Keterangan", "Rincian", "Tagihan", "Diterima", "Keluar"];
  const jenisMap: Record<BarisDetailKeuangan["jenis"], string> = {
    sewa: "Sewa",
    jual: "Jual",
    tambahan: "Tambahan",
    pengeluaran: "Pengeluaran",
  };
  const lines = [
    header.map(escapeCsvCell).join(","),
    ...rows.map((r) =>
      [
        r.tanggalIso,
        r.kode,
        jenisMap[r.jenis],
        r.keterangan,
        r.subKeterangan || "",
        r.tagihan,
        r.diterima,
        r.keluar,
      ]
        .map(escapeCsvCell)
        .join(",")
    ),
  ];
  return `\uFEFF${lines.join("\r\n")}`;
}

export function buildKeuanganExcelHtml(
  ringkasan: RingkasanLaporanKeuangan,
  rows: BarisDetailKeuangan[],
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
      <table>
        <tr><th colspan="2">Ringkasan Laporan Keuangan (${esc(periodeLabel)})</th></tr>
        <tr><td>Tagihan Transaksi Penyewaan</td><td>${ringkasan.tagihanSewa}</td></tr>
        <tr><td>Tagihan Transaksi Penjualan</td><td>${ringkasan.tagihanJual}</td></tr>
        <tr><td>Total Tagihan</td><td>${ringkasan.totalTagihan}</td></tr>
        <tr><td>Dikurangi Belum Diterima</td><td>-${ringkasan.belumDiterima}</td></tr>
        <tr><td>Pembayaran Diterima (Sewa &amp; Jual)</td><td>${ringkasan.diterimaSewaJual}</td></tr>
        <tr><td>Denda Keterlambatan</td><td>${ringkasan.dendaKeterlambatan}</td></tr>
        <tr><td>Biaya Kerusakan</td><td>${ringkasan.biayaKerusakan}</td></tr>
        <tr><td>Biaya Kehilangan</td><td>${ringkasan.biayaKehilangan}</td></tr>
        <tr><td>DP Hangus (Booking Batal)</td><td>${ringkasan.dpHangus}</td></tr>
        <tr><td><strong>Total Pembayaran Diterima</strong></td><td><strong>${ringkasan.totalPembayaranDiterima}</strong></td></tr>
        <tr><td><strong>Total Pengeluaran</strong></td><td><strong>${ringkasan.totalPengeluaran}</strong></td></tr>
        <tr><td><strong>Selisih (Diterima - Keluar)</strong></td><td><strong>${ringkasan.selisih}</strong></td></tr>
      </table><br/>`
    : "";

  const detailRowsHtml = rows
    .map(
      (r) =>
        `<tr>
          <td>${esc(r.tanggalIso)}</td>
          <td>${esc(r.kode)}</td>
          <td>${esc(r.jenis)}</td>
          <td>${esc(r.keterangan)}</td>
          <td>${esc(r.subKeterangan || "")}</td>
          <td>${r.tagihan}</td>
          <td>${r.diterima}</td>
          <td>${r.keluar}</td>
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
        <th>Tanggal</th>
        <th>Kode</th>
        <th>Jenis</th>
        <th>Keterangan</th>
        <th>Rincian</th>
        <th>Tagihan</th>
        <th>Diterima</th>
        <th>Keluar</th>
      </tr>
    </thead>
    <tbody>${detailRowsHtml}</tbody>
  </table>
</body>
</html>`;
}

export function downloadFileContent(content: string, filename: string, mimeType: string): void {
  if (typeof window === "undefined") return;
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

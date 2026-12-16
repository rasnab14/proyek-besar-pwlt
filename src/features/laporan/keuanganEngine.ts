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
  let jumlahBelumLunas = 0;
  let diterimaSewaJual = 0;
  let dendaKeterlambatan = 0;
  let biayaKerusakan = 0;
  let biayaKehilangan = 0;
  let dpHangus = 0;
  let totalPengeluaran = 0;
  let pengeluaranSudahDibayar = 0;
  let pengeluaranBelumDibayar = 0;

  const kategoriAgg = new Map<string, { nominal: number; count: number }>();
  const barisDetail: BarisDetailKeuangan[] = [];

  const linkedBookingKeys = new Set<string>();
  for (const tx of sources.sewa) {
    if (tx.bookingId) linkedBookingKeys.add(tx.bookingId.toLowerCase());
    if (tx.bookingKode) linkedBookingKeys.add(tx.bookingKode.toLowerCase());
  }

  // 1. Transaksi Penyewaan & Biaya Tambahan Pengembalian
  for (const tx of sources.sewa) {
    const tanggalIso = (tx.tglMulai || tx.waktuDibuat || "").slice(0, 10);
    if (!matchesPeriode(tanggalIso, periode)) continue;

    const sumItems = Array.isArray(tx.items)
      ? tx.items.reduce((acc, it) => acc + (Number(it.subtotal) || 0), 0)
      : 0;
    const tambahan = Number(tx.biayaTambahan) || 0;
    const tagihanPokok =
      sumItems > 0 ? sumItems : Math.max(0, (Number(tx.totalTagihan) || 0) - tambahan);

    const isLunas = tx.status === "lunas" || tx.statusPembayaran === "lunas";
    const belum = isLunas ? 0 : Math.min(tagihanPokok, Math.max(0, Number(tx.sisaTagihan) || 0));
    const diterima = Math.max(0, tagihanPokok - belum);

    tagihanSewa += tagihanPokok;
    diterimaSewaJual += diterima;
    belumDiterima += belum;
    if (belum > 0) jumlahBelumLunas += 1;

    barisDetail.push({
      id: `det-sewa-${tx.id}`,
      tanggalIso,
      tanggalDisplay: formatTanggalSingkat(tanggalIso),
      kode: tx.kode,
      href: "/owner/transaksi/sewa",
      jenis: "sewa",
      keterangan: tx.pelanggan?.nama || "Pelanggan Sewa",
      subKeterangan: tx.barangDiPelanggan || tx.periodeDisplay,
      tagihan: tagihanPokok,
      diterima,
      keluar: 0,
    });

    if (tambahan > 0) {
      const ketRaw = tx.biayaTambahanKet || "Denda keterlambatan";
      const ketLower = ketRaw.toLowerCase();
      if (ketLower.includes("hilang")) {
        biayaKehilangan += tambahan;
      } else if (ketLower.includes("rusak")) {
        biayaKerusakan += tambahan;
      } else {
        dendaKeterlambatan += tambahan;
      }

      const tglTambahan = (tx.tglSelesai || tanggalIso).slice(0, 10);
      barisDetail.push({
        id: `det-tmb-${tx.id}`,
        tanggalIso: tglTambahan,
        tanggalDisplay: formatTanggalSingkat(tglTambahan),
        kode: tx.kode,
        href: "/owner/pengembalian",
        jenis: "tambahan",
        keterangan: ketRaw.replace(/^\(|\)$/g, ""),
        subKeterangan: tx.pelanggan?.nama,
        tagihan: tambahan,
        diterima: tambahan,
        keluar: 0,
      });
    }
  }

  // 2. Booking (DP hangus pada booking dibatalkan & DP booking Selesai yg belum masuk sewa)
  for (const bk of sources.bookings) {
    const tanggalIso = (bk.tanggalBooking || bk.tanggalPengambilan || "").slice(0, 10);
    if (!matchesPeriode(tanggalIso, periode)) continue;

    if (bk.status === "dibatalkan") {
      if (bk.dpStatus === "hangus" && bk.dpNominal > 0) {
        dpHangus += bk.dpNominal;
        barisDetail.push({
          id: `det-bkh-${bk.id}`,
          tanggalIso,
          tanggalDisplay: formatTanggalSingkat(tanggalIso),
          kode: bk.kode,
          href: "/owner/booking",
          jenis: "tambahan",
          keterangan: "DP hangus (booking batal)",
          subKeterangan: bk.pelanggan?.nama,
          tagihan: bk.dpNominal,
          diterima: bk.dpNominal,
          keluar: 0,
        });
      }
      continue;
    }

    if (bk.status === "selesai") {
      const alreadyLinked =
        linkedBookingKeys.has(bk.id.toLowerCase()) ||
        linkedBookingKeys.has(bk.kode.toLowerCase());
      if (alreadyLinked) continue;

      if (bk.dpStatus === "lunas" && bk.dpNominal > 0) {
        const tagihan = Number(bk.totalBiaya) || 0;
        const diterima = Math.min(tagihan, Number(bk.dpNominal) || 0);
        const belum = Math.max(0, tagihan - diterima);

        tagihanSewa += tagihan;
        diterimaSewaJual += diterima;
        belumDiterima += belum;
        if (belum > 0) jumlahBelumLunas += 1;

        barisDetail.push({
          id: `det-bk-${bk.id}`,
          tanggalIso,
          tanggalDisplay: formatTanggalSingkat(tanggalIso),
          kode: bk.kode,
          href: "/owner/booking",
          jenis: "sewa",
          keterangan: bk.pelanggan?.nama || "Booking Pelanggan",
          subKeterangan: "DP booking diterima (menunggu pengambilan)",
          tagihan,
          diterima,
          keluar: 0,
        });
      }
    }
  }

  // 3. Transaksi Penjualan
  for (const tx of sources.jual) {
    if (tx.status === "dibatalkan") continue;
    const tanggalIso = (tx.waktu || "").slice(0, 10);
    if (!matchesPeriode(tanggalIso, periode)) continue;

    const total = Number(tx.total) || 0;
    tagihanJual += total;
    diterimaSewaJual += total;

    barisDetail.push({
      id: `det-jual-${tx.id}`,
      tanggalIso,
      tanggalDisplay: formatTanggalSingkat(tanggalIso),
      kode: tx.kode,
      href: "/owner/transaksi/jual",
      jenis: "jual",
      keterangan: tx.pelanggan?.nama || "Pelanggan Walk-in",
      subKeterangan: tx.barangRingkasan,
      tagihan: total,
      diterima: total,
      keluar: 0,
    });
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
    jumlahBelumLunas,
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

"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { formatRupiah } from "@/lib/format";
import { isSupabaseConfigured } from "@/lib/supabase/browser";
import {
  buildLaporanKeuangan,
  formatPeriodeLabel,
  formatTanggalSingkat,
  getDefaultLaporanBulan,
  getDefaultLaporanTanggal,
  getTodayIso,
  getKeuanganSourcesServerSnapshot,
  getKeuanganSourcesSnapshot,
  subscribeKeuanganSources,
} from "@/features/laporan/keuanganEngine";
import { buildLaporanPenyewaan } from "@/features/laporan/penyewaanEngine";
import { buildLaporanPenjualan } from "@/features/laporan/penjualanEngine";
import {
  buildLaporanStok,
  getStokSourcesServerSnapshot,
  getStokSourcesSnapshot,
  subscribeStokSources,
} from "@/features/laporan/stokEngine";
import {
  buildLaporanPelanggan,
  getPelangganLaporanSourcesServerSnapshot,
  getPelangganLaporanSourcesSnapshot,
  subscribePelangganLaporanSources,
} from "@/features/laporan/pelangganEngine";
import "./owner-dashboard.css";

interface TransactionItem {
  id: string;
  code: string;
  customer: string;
  items: string;
  time: string;
  hour: number;
  price: string;
  priceNum: number;
  status: string;
  kasir: string;
}

function getAnchorBaseDate(): Date {
  if (isSupabaseConfigured()) {
    const [y, m, d] = getTodayIso().split("-").map(Number);
    return new Date(y, (m || 1) - 1, d || 1);
  }
  return new Date(2026, 10, 2); // 2 Nov 2026 (mode offline/demo)
}

const DEFAULT_BASE_DATE = getAnchorBaseDate();

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function getPreviousMonths(anchorMonthIso: string, count: number): string[] {
  const [yStr, mStr] = anchorMonthIso.split("-");
  let year = Number(yStr) || 2026;
  let month = (Number(mStr) || 11) - 1;
  const list: string[] = [];
  for (let i = 0; i < count; i++) {
    list.push(`${year}-${String(month + 1).padStart(2, "0")}`);
    month -= 1;
    if (month < 0) {
      month = 11;
      year -= 1;
    }
  }
  return list;
}

function parseHourFromTimeText(raw?: string): number {
  if (!raw) return 10;
  const match = raw.match(/(\d{1,2})[:.](\d{2})/);
  if (match) {
    const h = Number(match[1]);
    if (!Number.isNaN(h) && h >= 8 && h <= 21) return h;
    if (!Number.isNaN(h) && h < 8) return 8;
    if (!Number.isNaN(h) && h > 21) return 21;
  }
  return 10;
}

export default function OwnerDashboardPage() {
  const kSources = useSyncExternalStore(
    subscribeKeuanganSources,
    getKeuanganSourcesSnapshot,
    getKeuanganSourcesServerSnapshot
  );
  const sSources = useSyncExternalStore(
    subscribeStokSources,
    getStokSourcesSnapshot,
    getStokSourcesServerSnapshot
  );
  const pSources = useSyncExternalStore(
    subscribePelangganLaporanSources,
    getPelangganLaporanSourcesSnapshot,
    getPelangganLaporanSourcesServerSnapshot
  );

  // ─── Toasts ───
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 3200);
  };

  // ─── Period Switcher ───
  const [selectedPeriod, setSelectedPeriod] = useState<"harian" | "bulan" | "3bulan" | "tahun">("harian");

  // ─── Date Navigator State ───
  const [dayOffset, setDayOffset] = useState<number>(0);

  const currentDisplay = useMemo(() => {
    const d = new Date(DEFAULT_BASE_DATE);
    d.setDate(DEFAULT_BASE_DATE.getDate() + dayOffset);
    const dayNames = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
    const monthNames = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    const yyyy = d.getFullYear();

    return {
      iso: toIsoDate(d),
      monthIso: `${yyyy}-${mm}`,
      yearStr: String(yyyy),
      formatted: `${mm}/${dd}/${yyyy}`,
      label: `${dayNames[d.getDay()]}, ${d.getDate()} ${monthNames[d.getMonth()]} ${yyyy}${dayOffset === 0 ? " (hari ini)" : ""}`,
    };
  }, [dayOffset]);

  // ─── Modals State ───
  const [activeModal, setActiveModal] = useState<
    "laporan" | "transaksi-detail" | "kondisi-barang" | "aktivitas-semua" | null
  >(null);
  const [selectedTransaction, setSelectedTransaction] = useState<TransactionItem | null>(null);
  const [selectedKondisiKey, setSelectedKondisiKey] = useState<"disewa" | "persiapan" | "rusak">("disewa");
  const [selectedKondisiTitle, setSelectedKondisiTitle] = useState<string>("");

  // ─── Hourly Chart Interactive Filter ───
  const [selectedHour, setSelectedHour] = useState<number | null>(null);

  // ─── Live Aggregations Across Stores ───
  const liveData = useMemo(() => {
    const activeDate = currentDisplay.iso || getDefaultLaporanTanggal();
    const activeMonth = currentDisplay.monthIso || getDefaultLaporanBulan();

    const keuanganBulan = buildLaporanKeuangan(kSources, {
      mode: "bulanan",
      tanggal: activeDate,
      bulan: activeMonth,
    });
    const keuanganHarian = buildLaporanKeuangan(kSources, {
      mode: "harian",
      tanggal: activeDate,
      bulan: activeMonth,
    });

    const penyewaanBulan = buildLaporanPenyewaan(
      kSources,
      { mode: "bulanan", tanggal: activeDate, bulan: activeMonth },
      { query: "", status: "semua" }
    );
    const penyewaanHarian = buildLaporanPenyewaan(
      kSources,
      { mode: "harian", tanggal: activeDate, bulan: activeMonth },
      { query: "", status: "semua" }
    );

    const penjualanBulan = buildLaporanPenjualan(
      kSources,
      { mode: "bulanan", tanggal: activeDate, bulan: activeMonth },
      { query: "", metode: "semua", sortBy: "jumlah" }
    );
    const penjualanHarian = buildLaporanPenjualan(
      kSources,
      { mode: "harian", tanggal: activeDate, bulan: activeMonth },
      { query: "", metode: "semua", sortBy: "jumlah" }
    );

    // 3 bulan & tahun menggunakan engine laporan bulanan agar aturan pembayaran, biaya tambahan, & DP hangus konsisten
    const last3MonthsList = getPreviousMonths(activeMonth, 3);
    const last3MonthsSet = new Set(last3MonthsList);
    const yearMonthsList = Array.from(
      { length: 12 },
      (_, i) => `${currentDisplay.yearStr}-${String(i + 1).padStart(2, "0")}`
    );

    const aggregateMonths = (months: string[]) => {
      let pendapatan = 0;
      let pengeluaran = 0;
      let sewaCount = 0;
      let jualCount = 0;
      for (const monthIso of months) {
        const p = { mode: "bulanan" as const, tanggal: activeDate, bulan: monthIso };
        const keu = buildLaporanKeuangan(kSources, p);
        const sew = buildLaporanPenyewaan(kSources, p, { query: "", status: "semua" });
        const jul = buildLaporanPenjualan(kSources, p, {
          query: "",
          metode: "semua",
          sortBy: "jumlah",
        });
        pendapatan += keu.totalPembayaranDiterima;
        pengeluaran += keu.totalPengeluaran;
        sewaCount += sew.jumlahTransaksi;
        jualCount += jul.jumlahTransaksi;
      }
      return { pendapatan, pengeluaran, sewaCount, jualCount };
    };

    const agg3Bulan = aggregateMonths(last3MonthsList);
    const aggTahun = aggregateMonths(yearMonthsList);

    const bookingSelesaiCount = kSources.bookings.filter((b) => b.status === "selesai").length;
    const bookingBatalCount = kSources.bookings.filter((b) => b.status === "dibatalkan").length;
    const sewaBerjalanCount = kSources.sewa.filter(
      (tx) =>
        tx.statusOperasional !== "batal" &&
        tx.statusPengambilan === "sudah_diambil" &&
        tx.statusPengembalian !== "seluruhnya"
    ).length;

    const kpiData = {
      harian: {
        pendapatan: formatRupiah(keuanganHarian.totalPembayaranDiterima),
        pendapatanSub: `Pembayaran diterima (${formatTanggalSingkat(activeDate)})`,
        pengeluaran: formatRupiah(keuanganHarian.totalPengeluaran),
        pengeluaranSub: `Biaya tercatat pada ${formatTanggalSingkat(activeDate)}`,
        transaksi: `${penyewaanHarian.jumlahTransaksi} / ${penjualanHarian.jumlahTransaksi}`,
        transaksiSub: `${penyewaanHarian.jumlahTransaksi + penjualanHarian.jumlahTransaksi} transaksi`,
        booking: `${bookingSelesaiCount} · ${sewaBerjalanCount}`,
        bookingSub: `${bookingSelesaiCount} Selesai · ${bookingBatalCount} Batal terpisah`,
      },
      bulan: {
        pendapatan: formatRupiah(keuanganBulan.totalPembayaranDiterima),
        pendapatanSub: `Akumulasi ${formatPeriodeLabel("bulanan", activeMonth)}`,
        pengeluaran: formatRupiah(keuanganBulan.totalPengeluaran),
        pengeluaranSub: `Dibayar ${formatRupiah(keuanganBulan.pengeluaranSudahDibayar)}`,
        transaksi: `${penyewaanBulan.jumlahTransaksi} / ${penjualanBulan.jumlahTransaksi}`,
        transaksiSub: `${penyewaanBulan.jumlahTransaksi + penjualanBulan.jumlahTransaksi} transaksi`,
        booking: `${bookingSelesaiCount} · ${sewaBerjalanCount}`,
        bookingSub: `${bookingSelesaiCount} Selesai · ${bookingBatalCount} Batal terpisah`,
      },
      "3bulan": {
        pendapatan: formatRupiah(agg3Bulan.pendapatan),
        pendapatanSub: "Akumulasi 3 bulan terakhir",
        pengeluaran: formatRupiah(agg3Bulan.pengeluaran),
        pengeluaranSub: "Total pengeluaran 3 bulan terakhir",
        transaksi: `${agg3Bulan.sewaCount} / ${agg3Bulan.jualCount}`,
        transaksiSub: `${agg3Bulan.sewaCount + agg3Bulan.jualCount} transaksi`,
        booking: `${bookingSelesaiCount} · ${sewaBerjalanCount}`,
        bookingSub: `${sewaBerjalanCount} sewa aktif berjalan`,
      },
      tahun: {
        pendapatan: formatRupiah(aggTahun.pendapatan),
        pendapatanSub: `Tahun buku ${currentDisplay.yearStr}`,
        pengeluaran: formatRupiah(aggTahun.pengeluaran),
        pengeluaranSub: `Total pengeluaran tahun ${currentDisplay.yearStr}`,
        transaksi: `${aggTahun.sewaCount} / ${aggTahun.jualCount}`,
        transaksiSub: `${aggTahun.sewaCount + aggTahun.jualCount} transaksi`,
        booking: `${bookingSelesaiCount} · ${sewaBerjalanCount}`,
        bookingSub: `Selisih bersih: ${formatRupiah(aggTahun.pendapatan - aggTahun.pengeluaran)}`,
      },
    };

    // Transaksi & Hourly Chart dari store nyata (mendukung harian, bulan, 3bulan, tahun)
    const matchesSelectedPeriod = (iso: string) => {
      if (!iso) return false;
      if (selectedPeriod === "harian") return iso === activeDate;
      if (selectedPeriod === "bulan") return iso.slice(0, 7) === activeMonth;
      if (selectedPeriod === "3bulan") return last3MonthsSet.has(iso.slice(0, 7));
      return iso.slice(0, 4) === currentDisplay.yearStr;
    };

    const txPool: TransactionItem[] = [];
    kSources.jual.forEach((tx) => {
      if (tx.status === "dibatalkan") return;
      const iso = (tx.waktu || "").slice(0, 10);
      if (!matchesSelectedPeriod(iso)) return;
      const hour = parseHourFromTimeText(tx.waktu);
      const timeStr = tx.waktu?.split(" ")[1]?.replace(":", ".") || `${String(hour).padStart(2, "0")}.00`;
      const isJualLunas = tx.status === "selesai" || tx.statusPembayaran === "lunas";
      const totalJual = Number(tx.total) || 0;
      const paidVal = isJualLunas
        ? totalJual
        : Math.min(totalJual, Math.max(0, Number(tx.totalDibayar) || 0));
      txPool.push({
        id: `j-${tx.id}`,
        code: tx.kode,
        customer: tx.pelanggan?.nama || "Pelanggan Umum",
        items: tx.barangRingkasan || "-",
        time: timeStr,
        hour,
        price: formatRupiah(paidVal),
        priceNum: paidVal,
        status: `${isJualLunas ? "Lunas" : "Belum lunas"} (${(tx.metodeBayar || "tunai").toUpperCase()})`,
        kasir: tx.kasir || "Admin Toko",
      });
    });

    kSources.sewa.forEach((tx) => {
      if (tx.statusOperasional === "batal") return;
      const iso = (tx.tglMulai || tx.waktuDibuat || "").slice(0, 10);
      if (!matchesSelectedPeriod(iso)) return;
      const hour = parseHourFromTimeText(tx.waktuDibuat);
      const timeStr = tx.waktuDibuat?.match(/\d{2}:\d{2}/)?.[0]?.replace(":", ".") || `${String(hour).padStart(2, "0")}.00`;
      const isLunas = tx.status === "lunas" || tx.statusPembayaran === "lunas";
      const totalTagihan = Number(tx.totalTagihan) || 0;
      const paidVal = isLunas
        ? totalTagihan
        : Math.max(0, totalTagihan - Math.max(0, Number(tx.sisaTagihan) || 0));
      txPool.push({
        id: `s-${tx.id}`,
        code: tx.kode,
        customer: tx.pelanggan?.nama || "Pelanggan",
        items: `${tx.barangDiPelanggan || "-"} · ${tx.durasiHari} hari`,
        time: timeStr,
        hour,
        price: formatRupiah(paidVal),
        priceNum: paidVal,
        status: `${isLunas ? "Lunas" : "Belum lunas"} (${(tx.metodePelunasan || "tunai").toUpperCase()})`,
        kasir: tx.dibuatOleh || "Admin Toko",
      });
    });

    txPool.sort((a, b) => b.code.localeCompare(a.code));

    const hourSums: Record<number, number> = {};
    for (let h = 8; h <= 21; h++) hourSums[h] = 0;
    txPool.forEach((t) => {
      hourSums[t.hour] = (hourSums[t.hour] || 0) + t.priceNum;
    });
    const maxHourAmount = Math.max(1, ...Object.values(hourSums));
    const hourlyData = Array.from({ length: 14 }, (_, i) => {
      const hour = 8 + i;
      const amt = hourSums[hour] || 0;
      const pct = amt === 0 ? 8 : Math.max(15, Math.round((amt / maxHourAmount) * 90));
      return {
        hour,
        height: `${pct}%`,
        amount: formatRupiah(amt),
        rawAmount: amt,
      };
    });
    const busiestHour = hourlyData.reduce(
      (best, cur) => (cur.rawAmount > best.rawAmount ? cur : best),
      hourlyData[0] ?? { hour: 10, rawAmount: -1 }
    ).hour;
    const chartTotalAmount = txPool.reduce((acc, t) => acc + t.priceNum, 0);

    // Stok & Kondisi Barang + Pelanggan + Riwayat
    const stokReport = buildLaporanStok(
      sSources,
      { mode: "bulanan", tanggal: activeDate, bulan: activeMonth },
      { query: "", kategori: "semua", status: "semua" }
    );
    const pelangganReport = buildLaporanPelanggan(
      pSources,
      { mode: "bulanan", tanggal: activeDate, bulan: activeMonth },
      { query: "", sortBy: "transaksi" }
    );

    const dikembalikanCount = kSources.sewa.filter(
      (tx) =>
        tx.statusOperasional !== "batal" &&
        tx.statusPengambilan === "sudah_diambil" &&
        tx.statusPengembalian === "seluruhnya"
    ).length;

    const kondisiDetails = {
      disewa: kSources.sewa
        .filter(
          (tx) =>
            tx.statusOperasional !== "batal" &&
            tx.statusPengambilan === "sudah_diambil" &&
            tx.statusPengembalian !== "seluruhnya"
        )
        .slice(0, 6)
        .map((tx) => ({
          name: tx.barangDiPelanggan || tx.kode,
          status: `Disewa oleh ${tx.pelanggan?.nama || "Pelanggan"} (${tx.kode})`,
          due: `Kembali ${formatTanggalSingkat(tx.tglSelesai)}`,
        })),
      persiapan: stokReport.detailBarang
        .filter((b) =>
          b.kondisiCounts
            ? b.kondisiCounts.persiapan + b.kondisiCounts.dicuci > 0
            : b.kondisiUtama === "persiapan" || b.kondisiUtama === "dicuci"
        )
        .slice(0, 6)
        .map((b) => ({
          name: `${b.namaBarang} (${b.variasiNama})`,
          status: b.kondisiCounts
            ? `${b.kondisiCounts.persiapan} persiapan · ${b.kondisiCounts.dicuci} dicuci`
            : b.statusRingkas,
          due: b.kategori,
        })),
      rusak: stokReport.detailBarang
        .filter((b) =>
          b.kondisiCounts
            ? b.kondisiCounts.rusak + b.kondisiCounts.perawatan > 0
            : b.kondisiUtama === "rusak" || b.kondisiUtama === "perawatan"
        )
        .slice(0, 6)
        .map((b) => ({
          name: `${b.namaBarang} (${b.variasiNama})`,
          status: b.kondisiCounts
            ? `${b.kondisiCounts.rusak} rusak · ${b.kondisiCounts.perawatan} perawatan`
            : b.statusRingkas,
          due: b.kategori,
        })),
    };

    const marginPct =
      keuanganBulan.totalPembayaranDiterima > 0
        ? ((keuanganBulan.selisih / keuanganBulan.totalPembayaranDiterima) * 100).toFixed(1)
        : "0.0";

    const totalUnitAll = Math.max(1, stokReport.totalKeseluruhanUnitSewa);
    const unitTerawatBaik = Math.max(0, totalUnitAll - stokReport.kondisi.rusak - stokReport.kondisi.perawatan);
    const terawatPct = ((unitTerawatBaik / totalUnitAll) * 100).toFixed(1);

    const recentActivities = sSources.riwayat.slice(0, 3);
    const allActivities = sSources.riwayat.slice(0, 8);

    return {
      kpiData,
      keuanganBulan,
      penyewaanBulan,
      penjualanBulan,
      pelangganReport,
      stokReport,
      dikembalikanCount,
      kondisiDetails,
      txPool,
      hourlyData,
      busiestHour,
      chartTotalAmount,
      marginPct,
      unitTerawatBaik,
      totalUnitAll,
      terawatPct,
      recentActivities,
      allActivities,
      activeMonthLabel: formatPeriodeLabel("bulanan", activeMonth),
    };
  }, [kSources, sSources, pSources, currentDisplay, selectedPeriod]);

  const visibleTransactions = selectedHour !== null
    ? liveData.txPool.filter((t) => Math.abs(t.hour - selectedHour) <= 1)
    : liveData.txPool.slice(0, 6);

  return (
    <div className="main-content">
      {/* ─── Floating Toast Notification ─── */}
      {toastMessage && (
        <div className="toast-container">
          <div className="toast-msg">
            <span className="toast-dot" />
            <span>{toastMessage}</span>
          </div>
        </div>
      )}

      {/* ─── Hero Banner ─── */}
      <section className="head-hero">
        <div className="hero-left">
          <span className="hero-badge">OWNER</span>
          <h1 className="hero-title">Dashboard</h1>
          <p className="hero-sub">
            Ringkasan keuangan dan operasional langsung · {liveData.activeMonthLabel}
          </p>
        </div>
        <div className="hero-actions">
          <Link href="/owner/laporan/keuangan" className="btn-hero-pri">
            Lihat laporan
          </Link>
        </div>
        <svg
          className="hero-ridge"
          viewBox="0 0 520 170"
          fill="none"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <circle cx="440" cy="42" r="15" fill="#0EA5E9" fillOpacity="0.9" />
          <path
            d="M0 170L70 100l40 40 80-100 70 80 60-50 90 100V170Z"
            fill="white"
            fillOpacity="0.06"
          />
          <path
            d="M130 170l60-70 40 45 70-85 90 110z"
            fill="white"
            fillOpacity="0.08"
          />
          <path
            d="M0 160L70 100l40 40 80-100 70 80 60-50 90 100"
            stroke="#0EA5E9"
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </svg>
      </section>

      {/* ─── Toolbar: Periode & Filter Tanggal ─── */}
      <div className="toolbar-section">
        <div className="toolbar-row">
          <div className="tab-pill-group">
            <button
              type="button"
              onClick={() => {
                setSelectedPeriod("harian");
                setSelectedHour(null);
                showToast("Beralih ke tampilan rekap Harian");
              }}
              className={`tab-pill-btn ${selectedPeriod === "harian" ? "active" : ""}`}
            >
              Harian
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedPeriod("bulan");
                setSelectedHour(null);
                showToast(`Beralih ke tampilan ${liveData.activeMonthLabel}`);
              }}
              className={`tab-pill-btn ${selectedPeriod === "bulan" ? "active" : ""}`}
            >
              Bulan ini
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedPeriod("3bulan");
                setSelectedHour(null);
                showToast("Beralih ke tampilan 3 Bulan Terakhir");
              }}
              className={`tab-pill-btn ${selectedPeriod === "3bulan" ? "active" : ""}`}
            >
              3 bulan terakhir
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedPeriod("tahun");
                setSelectedHour(null);
                showToast(`Beralih ke tampilan Tahun ${currentDisplay.yearStr}`);
              }}
              className={`tab-pill-btn ${selectedPeriod === "tahun" ? "active" : ""}`}
            >
              Tahun ini
            </button>
          </div>

          <div className="date-controls">
            <button
              type="button"
              className="date-nav-btn"
              onClick={() => {
                setDayOffset((prev) => prev - 1);
                showToast("Melihat rekap tanggal sebelumnya");
              }}
              title="Hari Sebelumnya"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="15 18 9 12 15 6" />
              </svg>
            </button>
            <div
              className="date-input-wrap"
              onClick={() => showToast(`Tanggal terpilih: ${currentDisplay.label}`)}
              title="Klik untuk info tanggal"
            >
              <span className="date-val">{currentDisplay.formatted}</span>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#64748b" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                <line x1="16" y1="2" x2="16" y2="6" />
                <line x1="8" y1="2" x2="8" y2="6" />
                <line x1="3" y1="10" x2="21" y2="10" />
              </svg>
            </div>
            <button
              type="button"
              className="date-nav-btn"
              onClick={() => {
                setDayOffset((prev) => prev + 1);
                showToast("Melihat rekap tanggal berikutnya");
              }}
              title="Hari Berikutnya"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="9 18 15 12 9 6" />
              </svg>
            </button>
            <button
              type="button"
              className="date-today-btn"
              onClick={() => {
                setDayOffset(0);
                showToast(
                  isSupabaseConfigured()
                    ? `Reset ke hari ini (${formatTanggalSingkat(getTodayIso())})`
                    : "Reset ke tanggal acuan demo: 2 Nov 2026"
                );
              }}
            >
              Reset tanggal
            </button>
          </div>
        </div>

        <div className="rekap-text">
          <span>Rekap {selectedPeriod} ·</span>
          <strong>{currentDisplay.label}</strong>
        </div>
      </div>

      {/* ─── Row 1: 4 KPI Cards (Live dari Store) ─── */}
      <section className="kpi-grid">
        <div
          className="kpi-card kpi-dark"
          onClick={() => setActiveModal("laporan")}
          title="Klik untuk rincian laporan pendapatan"
        >
          <span className="kpi-label">Pendapatan diterima</span>
          <div className="kpi-value">{liveData.kpiData[selectedPeriod].pendapatan}</div>
          <div className="kpi-desc">{liveData.kpiData[selectedPeriod].pendapatanSub}</div>
        </div>

        <div
          className="kpi-card"
          onClick={() => showToast(`Total pengeluaran (${selectedPeriod}): ${liveData.kpiData[selectedPeriod].pengeluaran}`)}
          title="Klik untuk rincian pengeluaran"
        >
          <span className="kpi-label">Pengeluaran tercatat</span>
          <div className="kpi-value">{liveData.kpiData[selectedPeriod].pengeluaran}</div>
          <div className="kpi-bottom-row">
            <span className="kpi-desc">{liveData.kpiData[selectedPeriod].pengeluaranSub}</span>
            <svg className="sparkline" viewBox="0 0 80 24" fill="none">
              <path d="M2 18 C 18 10, 36 22, 54 12 S 78 8, 78 8" stroke="#7dd3fc" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </div>
        </div>

        <div
          className="kpi-card"
          onClick={() => showToast(`Rasio Transaksi: ${liveData.kpiData[selectedPeriod].transaksi} (${liveData.kpiData[selectedPeriod].transaksiSub})`)}
          title="Klik untuk rasio perbandingan sewa vs jual"
        >
          <span className="kpi-label">Transaksi sewa / jual</span>
          <div className="kpi-value">{liveData.kpiData[selectedPeriod].transaksi}</div>
          <div className="kpi-bottom-row">
            <span className="kpi-desc">{liveData.kpiData[selectedPeriod].transaksiSub}</span>
            <svg className="sparkline" viewBox="0 0 80 24" fill="none">
              <path d="M2 16 C 22 22, 38 12, 56 18 S 78 6, 78 6" stroke="#7dd3fc" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </div>
        </div>

        <div
          className="kpi-card"
          onClick={() => showToast(`Booking Aktif: ${liveData.kpiData[selectedPeriod].bookingSub}`)}
          title="Klik untuk rincian booking & transaksi berjalan"
        >
          <span className="kpi-label">Booking aktif · berjalan</span>
          <div className="kpi-value">{liveData.kpiData[selectedPeriod].booking}</div>
          <div className="kpi-bottom-row">
            <span className="kpi-desc">{liveData.kpiData[selectedPeriod].bookingSub}</span>
            <svg className="sparkline" viewBox="0 0 80 24" fill="none">
              <path d="M2 18 C 20 12, 40 20, 60 10 S 78 14, 78 14" stroke="#7dd3fc" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </div>
        </div>
      </section>

      {/* ─── Row 2: Pendapatan per jam & Kondisi Barang ─── */}
      <div className="chart-grid">
        <section className="content-card">
          <div className="chart-header">
            <div>
              <h2 className="card-title">
                <span className="card-dot" />
                Pendapatan per jam
              </h2>
              <p className="card-subtitle">
                {selectedHour !== null
                  ? `Menyorot transaksi jam ${selectedHour < 10 ? `0${selectedHour}` : selectedHour}.00 WIB (klik lagi untuk reset)`
                  : "Jam operasional 08.00 – 21.00 WIB dari transaksi tercatat (klik batang untuk filter)"}
              </p>
            </div>
            <div className="chart-legend">
              <span className="legend-item">
                <span className="legend-swatch swatch-blue" />
                Pendapatan
              </span>
            </div>
          </div>

          <div className="hourly-bars-container">
            {liveData.hourlyData.map((b) => (
              <div
                key={b.hour}
                className={`bar-group ${selectedHour === b.hour ? "active-hour" : ""}`}
                onClick={() => {
                  if (selectedHour === b.hour) {
                    setSelectedHour(null);
                    showToast("Reset filter jam");
                  } else {
                    setSelectedHour(b.hour);
                    showToast(`Jam ${b.hour < 10 ? `0${b.hour}` : b.hour}.00 WIB: ${b.amount}`);
                  }
                }}
                title={`Pukul ${b.hour < 10 ? `0${b.hour}` : b.hour}.00: ${b.amount}`}
              >
                <div className="bar-col-single bar-blue" style={{ height: b.height }} />
                <span className="bar-label">{b.hour < 10 ? `0${b.hour}` : b.hour}</span>
              </div>
            ))}
          </div>

          <div className="chart-footer-row">
            <span>
              Jam tersibuk: <strong>{String(liveData.busiestHour).padStart(2, "0")}.00</strong>
              {selectedHour !== null && ` · Jam dipilih: ${selectedHour}.00`}
            </span>
            <span>Total tercatat: <strong>{formatRupiah(liveData.chartTotalAmount)}</strong></span>
          </div>
        </section>

        <section className="content-card">
          <div className="kondisi-header">
            <h2 className="card-title">
              <span className="card-dot" />
              Kondisi barang
            </h2>
            <span className="saat-ini-tag">Saat ini</span>
          </div>
          <div className="kondisi-list">
            <div
              className="kondisi-row"
              onClick={() => {
                setSelectedKondisiKey("disewa");
                setSelectedKondisiTitle(`Unit Sedang Disewa (${liveData.stokReport.kondisi.disewa} Unit)`);
                setActiveModal("kondisi-barang");
              }}
              title="Klik untuk melihat unit yang sedang disewa"
            >
              <span className="pill-badge pill-blue">
                <span className="badge-dot" />
                Disewa
              </span>
              <span className="kondisi-val">{liveData.stokReport.kondisi.disewa} unit</span>
            </div>

            <Link
              href="/owner/pengembalian"
              className="kondisi-row"
              style={{ textDecoration: "none" }}
              title="Klik untuk melihat transaksi pengembalian"
            >
              <span className="pill-badge pill-green">
                <span className="badge-dot" />
                Sudah dikembalikan
              </span>
              <span className="kondisi-val">{liveData.dikembalikanCount} transaksi</span>
            </Link>

            <div
              className="kondisi-row"
              onClick={() => {
                setSelectedKondisiKey("persiapan");
                setSelectedKondisiTitle(
                  `Unit Persiapan & Dicuci (${liveData.stokReport.kondisi.persiapan + liveData.stokReport.kondisi.dicuci} Unit)`
                );
                setActiveModal("kondisi-barang");
              }}
              title="Klik untuk melihat unit dalam persiapan/cuci"
            >
              <span className="pill-badge pill-amber">
                <span className="badge-dot" />
                Persiapan / cuci
              </span>
              <span className="kondisi-val">
                {liveData.stokReport.kondisi.persiapan + liveData.stokReport.kondisi.dicuci} unit
              </span>
            </div>

            <div
              className="kondisi-row"
              onClick={() => {
                setSelectedKondisiKey("rusak");
                setSelectedKondisiTitle(
                  `Unit Rusak & Perawatan (${liveData.stokReport.kondisi.rusak + liveData.stokReport.kondisi.perawatan} Unit)`
                );
                setActiveModal("kondisi-barang");
              }}
              title="Klik untuk melihat rincian unit rusak & perawatan"
            >
              <span className="pill-badge pill-red">
                <span className="badge-dot" />
                Rusak / rawat
              </span>
              <span className="kondisi-val">
                {liveData.stokReport.kondisi.rusak + liveData.stokReport.kondisi.perawatan} unit
              </span>
            </div>
          </div>
        </section>
      </div>

      {/* ─── Row 3: Transaksi pada periode terpilih ─── */}
      <section className="content-card">
        <div className="trans-header">
          <h2 className="card-title">
            <span className="card-dot" />
            Transaksi{" "}
            {selectedPeriod === "harian"
              ? "pada tanggal ini"
              : selectedPeriod === "bulan"
                ? `pada ${liveData.activeMonthLabel}`
                : selectedPeriod === "3bulan"
                  ? "3 bulan terakhir"
                  : `tahun ${currentDisplay.yearStr}`}
          </h2>
          <p className="card-subtitle">
            {selectedHour !== null
              ? `Menampilkan transaksi sekitar jam ${selectedHour}.00 WIB (${visibleTransactions.length} transaksi)`
              : `${liveData.txPool.length} transaksi tercatat (klik baris untuk rincian nota)`}
          </p>
        </div>
        <div className="trans-list">
          {visibleTransactions.length === 0 ? (
            <div className="trans-item-row">
              <div className="trans-item-left">
                <div className="trans-item-title">Tidak ada transaksi pada periode / jam ini</div>
                <div className="trans-item-sub">Ubah filter tanggal, jam, atau periode di atas</div>
              </div>
            </div>
          ) : (
            visibleTransactions.map((tx) => (
              <div
                key={tx.id}
                className="trans-item-row"
                onClick={() => {
                  setSelectedTransaction(tx);
                  setActiveModal("transaksi-detail");
                }}
                title="Klik untuk melihat struk / rincian transaksi"
              >
                <div className="trans-item-left">
                  <div className="trans-item-title">
                    {tx.code} · {tx.customer}
                  </div>
                  <div className="trans-item-sub">
                    {tx.items} · {tx.time} WIB
                  </div>
                </div>
                <div className="trans-item-price">{tx.price}</div>
              </div>
            ))
          )}
        </div>
      </section>

      {/* ─── Row 4: 3 Insight Cards (Live dari Engine Laporan) ─── */}
      <section className="three-col-grid">
        <div className="content-card">
          <h2 className="card-title card-title-mb">
            <span className="card-dot" />
            Paling sering disewa
          </h2>
          <div className="ranking-list">
            {liveData.penyewaanBulan.frekuensiBarang.slice(0, 3).map((item) => (
              <div
                key={item.nama}
                className="ranking-row"
                onClick={() => showToast(`${item.nama}: ${item.kaliDisewa}× disewa (${formatRupiah(item.pendapatan)})`)}
              >
                <span className="ranking-name">{item.nama}</span>
                <span className="ranking-metric">{item.kaliDisewa}×</span>
              </div>
            ))}
          </div>
        </div>

        <div className="content-card">
          <h2 className="card-title card-title-mb">
            <span className="card-dot" />
            Produk terlaris
          </h2>
          <div className="ranking-list">
            {liveData.penjualanBulan.produkTerjual.slice(0, 3).map((item) => (
              <div
                key={item.kode}
                className="ranking-row"
                onClick={() => showToast(`${item.nama}: Terjual ${item.jumlah} pcs (${formatRupiah(item.nilaiPenjualan)})`)}
              >
                <span className="ranking-name">{item.nama}</span>
                <span className="ranking-metric">{item.jumlah} pcs</span>
              </div>
            ))}
          </div>
        </div>

        <div className="content-card">
          <h2 className="card-title card-title-mb">
            <span className="card-dot" />
            Pelanggan teraktif
          </h2>
          <div className="ranking-list">
            {liveData.pelangganReport.barisPelanggan.slice(0, 3).map((plg) => (
              <div
                key={plg.key}
                className="ranking-row"
                onClick={() => showToast(`${plg.nama}: ${plg.totalTransaksi} transaksi (${formatRupiah(plg.totalNilai)})`)}
              >
                <span className="ranking-name">{plg.nama}</span>
                <span className="ranking-metric">{plg.totalTransaksi} trx</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ─── Row 5: Aktivitas Pengguna Terbaru ─── */}
      <section className="content-card">
        <div className="card-header">
          <h2 className="card-title">
            <span className="card-dot" />
            Aktivitas pengguna terbaru
          </h2>
          <Link href="/owner/riwayat" className="pill-link">
            Semua
          </Link>
        </div>
        <div className="list-group">
          {liveData.recentActivities.map((act) => {
            const isOwner = act.penggunaPeran === "owner";
            return (
              <div
                key={act.id}
                className="activity-row"
                onClick={() => showToast(`Aktivitas: ${act.penggunaNama} — ${act.keterangan} (${act.waktuDisplay})`)}
              >
                <div className={`avatar-circle ${isOwner ? "av-amber" : "av-green"}`}>
                  {isOwner ? "OW" : "AD"}
                </div>
                <div className="activity-info">
                  <span className="activity-title">
                    <strong>{act.penggunaNama}</strong> {act.keterangan}
                  </span>
                  <span className="activity-time">
                    {act.waktuDisplay}
                    {act.dataTerkaitKode ? ` · ${act.dataTerkaitKode}` : ""}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* ─── MODAL 1: Ringkasan Laporan Keuangan ─── */}
      {activeModal === "laporan" && (
        <div className="modal-overlay" onClick={() => setActiveModal(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Ringkasan Laporan Keuangan ({liveData.activeMonthLabel})</h3>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setActiveModal(null)}
              >
                ✕
              </button>
            </div>
            <div className="modal-body">
              <div className="owner-modal-stat-grid">
                <div>
                  <div style={{ fontSize: "12px", color: "#64748b" }}>PEMBAYARAN DITERIMA</div>
                  <div style={{ fontSize: "20px", fontWeight: 800, color: "#0ea5e9" }}>
                    {formatRupiah(liveData.keuanganBulan.totalPembayaranDiterima)}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: "12px", color: "#64748b" }}>TOTAL PENGELUARAN</div>
                  <div style={{ fontSize: "20px", fontWeight: 800, color: "#ef4444" }}>
                    {formatRupiah(liveData.keuanganBulan.totalPengeluaran)}
                  </div>
                </div>
                <div className="owner-modal-stat-span2">
                  <div style={{ fontSize: "12px", color: "#64748b" }}>SELISIH BERSIH</div>
                  <div style={{ fontSize: "22px", fontWeight: 800, color: "#16a34a" }}>
                    {formatRupiah(liveData.keuanganBulan.selisih)} (Margin {liveData.marginPct}%)
                  </div>
                </div>
              </div>

              <div style={{ fontSize: "13px", color: "#334155", lineHeight: "1.6" }}>
                <div>
                  ✓ <strong>Tagihan Sewa vs Jual:</strong>{" "}
                  {formatRupiah(liveData.keuanganBulan.tagihanSewa)} Sewa /{" "}
                  {formatRupiah(liveData.keuanganBulan.tagihanJual)} Penjualan
                </div>
                <div>
                  ✓ <strong>Belum Diterima:</strong> {formatRupiah(liveData.keuanganBulan.belumDiterima)} (
                  {liveData.keuanganBulan.jumlahBelumLunas} transaksi)
                </div>
                <div>
                  ✓ <strong>Total Unit Terawat Baik:</strong> {liveData.unitTerawatBaik} / {liveData.totalUnitAll} Unit (
                  {liveData.terawatPct}%)
                </div>
              </div>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setActiveModal(null)}
              >
                Tutup
              </button>
              <Link
                href="/owner/laporan/keuangan"
                className="btn-primary"
                style={{ textDecoration: "none" }}
                onClick={() => setActiveModal(null)}
              >
                Buka Laporan Lengkap
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* ─── MODAL 2: Detail Transaksi & Struk ─── */}
      {activeModal === "transaksi-detail" && selectedTransaction && (
        <div className="modal-overlay" onClick={() => setActiveModal(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Nota Transaksi {selectedTransaction.code}</h3>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setActiveModal(null)}
              >
                ✕
              </button>
            </div>
            <div className="modal-body">
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  padding: "14px",
                  background: "#f0f9ff",
                  border: "1px solid #bae6fd",
                  borderRadius: "10px",
                }}
              >
                <div>
                  <div style={{ fontSize: "11.5px", color: "#0369a1", fontWeight: 600 }}>NAMA PELANGGAN</div>
                  <div style={{ fontWeight: 800, fontSize: "15px", color: "#0f172a" }}>
                    {selectedTransaction.customer}
                  </div>
                </div>
                <div style={{ textAlign: "right" }}>
                  <div style={{ fontSize: "11.5px", color: "#0369a1", fontWeight: 600 }}>TOTAL TAGIHAN</div>
                  <div style={{ fontWeight: 800, fontSize: "18px", color: "#0284c7" }}>
                    {selectedTransaction.price}
                  </div>
                </div>
              </div>

              <div style={{ fontSize: "13px", lineHeight: "1.7", color: "#334155" }}>
                <div><strong>Rincian Item:</strong> {selectedTransaction.items}</div>
                <div><strong>Waktu Transaksi:</strong> pukul {selectedTransaction.time} WIB</div>
                <div><strong>Status Pembayaran:</strong> {selectedTransaction.status}</div>
                <div><strong>Kasir Penanggung Jawab:</strong> {selectedTransaction.kasir}</div>
              </div>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setActiveModal(null)}
              >
                Tutup
              </button>
              <Link
                href={selectedTransaction.code.startsWith("TJ") ? "/owner/transaksi/jual" : "/owner/transaksi/sewa"}
                className="btn-primary"
                style={{ textDecoration: "none" }}
                onClick={() => setActiveModal(null)}
              >
                Lihat di Monitoring Transaksi
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* ─── MODAL 3: Detail Kondisi Barang ─── */}
      {activeModal === "kondisi-barang" && (
        <div className="modal-overlay" onClick={() => setActiveModal(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>{selectedKondisiTitle}</h3>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setActiveModal(null)}
              >
                ✕
              </button>
            </div>
            <div className="modal-body">
              <p style={{ fontSize: "13px", color: "#64748b", margin: 0 }}>
                Daftar item/transaksi yang tercatat dalam kondisi ini:
              </p>
              <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                {liveData.kondisiDetails[selectedKondisiKey].length === 0 ? (
                  <div style={{ padding: "12px", background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "8px", fontSize: "13px", color: "#64748b" }}>
                    Tidak ada item dalam kondisi ini saat ini.
                  </div>
                ) : (
                  liveData.kondisiDetails[selectedKondisiKey].map((item, idx) => (
                    <div
                      key={idx}
                      style={{
                        padding: "12px",
                        background: "#f8fafc",
                        border: "1px solid #e2e8f0",
                        borderRadius: "8px",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 600, fontSize: "13px", color: "#0f172a" }}>{item.name}</div>
                        <div style={{ fontSize: "12px", color: "#64748b" }}>{item.status} · {item.due}</div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setActiveModal(null)}
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── MODAL 4: Semua Aktivitas Pengguna ─── */}
      {activeModal === "aktivitas-semua" && (
        <div className="modal-overlay" onClick={() => setActiveModal(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Riwayat Aktivitas Sistem Lengkap</h3>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setActiveModal(null)}
              >
                ✕
              </button>
            </div>
            <div className="modal-body">
              <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                {liveData.allActivities.map((act) => {
                  const isOwner = act.penggunaPeran === "owner";
                  return (
                    <div
                      key={act.id}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "12px",
                        padding: "10px",
                        background: "#f8fafc",
                        border: "1px solid #e2e8f0",
                        borderRadius: "8px",
                      }}
                    >
                      <div className={`avatar-circle ${isOwner ? "av-amber" : "av-green"}`}>
                        {isOwner ? "OW" : "AD"}
                      </div>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: "13px", color: "#0f172a" }}>
                          <strong>{act.penggunaNama}</strong>: {act.keterangan}
                        </div>
                        <div style={{ fontSize: "11.5px", color: "#64748b" }}>{act.waktuDisplay}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setActiveModal(null)}
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

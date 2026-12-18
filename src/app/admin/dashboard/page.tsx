"use client";

import { useMemo, useSyncExternalStore } from "react";
import Link from "next/link";
import CountUp from "@/components/layout/CountUp";
import { formatRupiah } from "@/lib/format";
import {
  formatTanggalSingkat,
  getDefaultLaporanBulan,
  getKeuanganSourcesServerSnapshot,
  getKeuanganSourcesSnapshot,
  subscribeKeuanganSources,
} from "@/features/laporan/keuanganEngine";
import {
  buildLaporanStok,
  getStokSourcesServerSnapshot,
  getStokSourcesSnapshot,
  subscribeStokSources,
} from "@/features/laporan/stokEngine";
import { hitungMasaSewa } from "@/features/pengembalian/pengembalianStore";
import "./admin-dashboard.css";

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "PL";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

const AVATAR_TONES = ["av-green", "av-amber", "av-cyan"];

export default function DashboardAdminPage() {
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

  const dashboardData = useMemo(() => {
    const defaultMonth = getDefaultLaporanBulan();
    const stokReport = buildLaporanStok(
      sSources,
      { mode: "bulanan", tanggal: `${defaultMonth}-02`, bulan: defaultMonth },
      { query: "", kategori: "semua", status: "semua" }
    );

    const { bookings, sewa, jual, pengeluaran } = kSources;

    // 1. KPI Booking
    const bookingSelesai = bookings.filter((b) => b.status === "selesai");
    const bookingDraft = bookings.filter((b) => b.status === "draft");
    const bookingBatal = bookings.filter((b) => b.status === "dibatalkan");
    const bookingPerluDiproses = bookingSelesai.length + bookingDraft.length;

    // 2. KPI Pengambilan & Pengembalian
    const belumDiambilList = sewa.filter((tx) => tx.statusPengambilan === "belum_diambil");
    const sudahDiambilList = sewa.filter((tx) => tx.statusPengambilan === "sudah_diambil");
    const aktifDiPelanggan = sudahDiambilList.filter((tx) => tx.statusPengembalian !== "seluruhnya");
    const sudahDikembalikanList = sudahDiambilList.filter((tx) => tx.statusPengembalian === "seluruhnya");

    const overdueSewa = aktifDiPelanggan
      .map((tx) => ({ tx, masa: hitungMasaSewa(tx.tglSelesai, tx.statusPengembalian) }))
      .filter((row) => row.masa.statusMasaSewa === "terlambat");

    // 3. Kondisi Stok Unit & Donut Conic Gradient
    const k = stokReport.kondisi;
    const totalUnit = Math.max(
      1,
      k.tersedia + k.disewa + k.dicuci + k.persiapan + k.rusak + k.perawatan
    );
    const totalUnitDisplay = k.tersedia + k.disewa + k.dicuci + k.persiapan + k.rusak + k.perawatan;
    const segments = [
      { color: "#22c55e", val: k.tersedia },
      { color: "#0ea5e9", val: k.disewa },
      { color: "#94a3b8", val: k.dicuci },
      { color: "#f59e0b", val: k.persiapan },
      { color: "#ef4444", val: k.rusak },
      { color: "#0f172a", val: k.perawatan },
    ];
    let accPct = 0;
    const gradientStops = segments
      .map((seg) => {
        const start = accPct;
        const pct = (seg.val / totalUnit) * 100;
        accPct += pct;
        return `${seg.color} ${start.toFixed(1)}% ${accPct.toFixed(1)}%`;
      })
      .join(", ");

    // 4. Jadwal Pengambilan (prioritaskan belum_diambil lalu sudah_diambil)
    const jadwalPengambilan = [...belumDiambilList, ...sudahDiambilList].slice(0, 3);

    // 5. Jadwal Pengembalian (prioritaskan aktif di pelanggan lalu selesai)
    const jadwalPengembalian = [...aktifDiPelanggan, ...sudahDikembalikanList].slice(0, 3);

    // 6. Transaksi Terbaru (gabungan sewa & jual, urutkan kode/waktu terbaru)
    const mergedTransaksi = [
      ...sewa.map((tx) => ({
        id: tx.id,
        kode: tx.kode,
        pelanggan: tx.pelanggan?.nama || "Pelanggan",
        tipe: "Sewa" as const,
        nominal: Number(tx.totalTagihan) || 0,
        lunas: tx.status === "lunas" || tx.statusPembayaran === "lunas",
        href: "/admin/transaksi/sewa",
        sortKey: tx.waktuDibuat || tx.tglMulai || "",
      })),
      ...jual.map((tx) => ({
        id: tx.id,
        kode: tx.kode,
        pelanggan: tx.pelanggan?.nama || "Pelanggan Umum",
        tipe: "Jual" as const,
        nominal: Number(tx.total) || 0,
        lunas: tx.status === "selesai",
        href: "/admin/transaksi/jual",
        sortKey: tx.waktu || "",
      })),
    ]
      .sort((a, b) => b.sortKey.localeCompare(a.sortKey) || b.kode.localeCompare(a.kode))
      .slice(0, 3);

    // 7. Pengeluaran Terbaru
    const latestPengeluaran = [...pengeluaran]
      .sort((a, b) => (b.tanggal || "").localeCompare(a.tanggal || ""))
      .slice(0, 3);

    const tidakSiapCount = k.dicuci + k.persiapan + k.rusak + k.perawatan;

    return {
      bookingPerluDiproses,
      bookingSelesaiCount: bookingSelesai.length,
      bookingDraftCount: bookingDraft.length,
      bookingBatalCount: bookingBatal.length,
      pengambilanTotal: belumDiambilList.length + sudahDiambilList.length,
      sudahDiambilCount: sudahDiambilList.length,
      belumDiambilCount: belumDiambilList.length,
      pengembalianTotal: sudahDiambilList.length,
      sudahDikembalikanCount: sudahDikembalikanList.length,
      overdueSewa,
      kondisi: k,
      totalUnitDisplay,
      donutGradient: `conic-gradient(${gradientStops})`,
      jadwalPengambilan,
      jadwalPengembalian,
      mergedTransaksi,
      latestPengeluaran,
      tidakSiapCount,
    };
  }, [kSources, sSources]);

  return (
    <div className="main-content">
      {/* ─── Hero Banner ─── */}
      <section className="head-hero">
        <div className="hero-left">
          <span className="hero-badge">ADMIN</span>
          <h1 className="hero-title">Dashboard</h1>
          <p className="hero-sub">
            Ringkasan operasional langsung dari data toko · jam operasional 08.00–21.00 WIB
          </p>
        </div>
<<<<<<< HEAD
        <div className="hero-ridge" aria-hidden="true" />
=======
        <div className="hero-actions">
          <Link href="/admin/stok" className="btn-hero-sec">
            Cek ketersediaan
          </Link>
          <Link href="/admin/booking/baru" className="btn-hero-pri">
            + Booking baru
          </Link>
        </div>
        <div className="hero-ridge" aria-hidden="true" />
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
>>>>>>> c27c8a335fd498e4364656fe85be05f8fabf2068
      </section>

      {/* ─── Quick Actions ─── */}
      <div className="dashboard-actions">
        <Link href="/admin/stok" className="btn-dash-sec">
          Cek ketersediaan
        </Link>
        <Link href="/admin/booking/baru" className="btn-dash-acc">
          + Booking baru
        </Link>
        <Link href="/admin/transaksi/sewa/baru" className="btn-dash-pri">
          + Transaksi langsung
        </Link>
      </div>

      {/* ─── 4 KPI Metrics ─── */}
      <section className="kpi-grid">
        <div className="kpi-card kpi-dark">
          <div className="kpi-top">
            <span className="kpi-label">Booking aktif &amp; draft</span>
            <div className="kpi-icon-wrap dark-icon">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#38BDF8" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="7" y1="17" x2="17" y2="7" />
                <polyline points="7 7 17 7 17 17" />
              </svg>
            </div>
          </div>
          <div className="kpi-value"><CountUp end={dashboardData.bookingPerluDiproses} /></div>
          <div className="kpi-desc">
            {dashboardData.bookingSelesaiCount} Selesai · {dashboardData.bookingDraftCount} Draft · {dashboardData.bookingBatalCount} Dibatalkan
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Transaksi pengambilan</span>
            <div className="kpi-icon-wrap green-icon">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#166534" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
                <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
                <line x1="12" y1="22.08" x2="12" y2="12" />
              </svg>
            </div>
          </div>
          <div className="kpi-value"><CountUp end={dashboardData.pengambilanTotal} /></div>
          <div className="kpi-bottom-row">
            <span className="kpi-desc">
              {dashboardData.belumDiambilCount} menunggu · {dashboardData.sudahDiambilCount} sudah diambil
            </span>
            <svg className="sparkline" viewBox="0 0 80 24" fill="none">
              <path d="M2 18 C 20 8, 40 22, 60 10 S 78 4, 78 4" stroke="#86EFAC" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Antrean pengembalian</span>
            <div className="kpi-icon-wrap amber-icon">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#92400E" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="10" />
                <polyline points="12 6 12 12 16 14" />
              </svg>
            </div>
          </div>
          <div className="kpi-value"><CountUp end={dashboardData.pengembalianTotal} /></div>
          <div className="kpi-bottom-row">
            <span className="kpi-desc">{dashboardData.sudahDikembalikanCount} sudah dikembalikan penuh</span>
            <svg className="sparkline" viewBox="0 0 80 24" fill="none">
              <path d="M2 16 C 18 22, 35 6, 52 14 S 78 8, 78 8" stroke="#FDE68A" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Terlambat dikembalikan</span>
            <div className="kpi-icon-wrap red-icon">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#DC2626" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M18 20V10" />
                <path d="M12 20V4" />
                <path d="M6 20v-6" />
              </svg>
            </div>
          </div>
          <div className="kpi-value"><CountUp end={dashboardData.overdueSewa.length} /></div>
          <div className="kpi-bottom-row">
            <span className="kpi-alert-tag">
              {dashboardData.overdueSewa.length > 0 ? "• Perlu tindak lanjut" : "• Semua tepat waktu"}
            </span>
            <svg className="sparkline" viewBox="0 0 80 24" fill="none">
              <path d="M2 20 C 22 14, 42 22, 60 12 S 78 16, 78 16" stroke="#BAE6FD" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </div>
        </div>
      </section>

      {/* ─── Kondisi Stok Unit ─── */}
      <section className="content-card">
        <div className="card-header">
          <div>
            <h2 className="card-title">
              <span className="card-dot" />
              Kondisi stok unit
            </h2>
            <p className="card-subtitle">Barang sewa berdasarkan kondisi fisik unit (sinkron dengan stok &amp; transaksi)</p>
          </div>
          <Link href="/admin/stok" className="pill-link">
            Lihat stok
          </Link>
        </div>

        <div className="stok-body">
          <div className="donut-container">
            <div className="donut-circle" style={{ background: dashboardData.donutGradient }}>
              <div className="donut-hole">
                <span className="donut-num">{dashboardData.totalUnitDisplay}</span>
                <span className="donut-label">total unit</span>
              </div>
            </div>
          </div>

          <div className="stok-stats-grid">
            <div className="stat-pill stat-green">
              <div className="stat-head">
                <span className="stat-dot dot-green" />
                <span className="stat-name">Tersedia</span>
              </div>
              <div className="stat-value">{dashboardData.kondisi.tersedia}</div>
            </div>

            <div className="stat-pill stat-blue">
              <div className="stat-head">
                <span className="stat-dot dot-blue" />
                <span className="stat-name">Disewa</span>
              </div>
              <div className="stat-value">{dashboardData.kondisi.disewa}</div>
            </div>

            <div className="stat-pill stat-gray">
              <div className="stat-head">
                <span className="stat-dot dot-gray" />
                <span className="stat-name">Dicuci</span>
              </div>
              <div className="stat-value">{dashboardData.kondisi.dicuci}</div>
            </div>

            <div className="stat-pill stat-amber">
              <div className="stat-head">
                <span className="stat-dot dot-amber" />
                <span className="stat-name">Persiapan</span>
              </div>
              <div className="stat-value">{dashboardData.kondisi.persiapan}</div>
            </div>

            <div className="stat-pill stat-red">
              <div className="stat-head">
                <span className="stat-dot dot-red" />
                <span className="stat-name">Rusak</span>
              </div>
              <div className="stat-value">{dashboardData.kondisi.rusak}</div>
            </div>

            <div className="stat-pill stat-dark">
              <div className="stat-head">
                <span className="stat-dot dot-dark" />
                <span className="stat-name">Perawatan</span>
              </div>
              <div className="stat-value">{dashboardData.kondisi.perawatan}</div>
            </div>
          </div>
        </div>
      </section>

      {/* ─── Grid 2 Kolom: Pengambilan & Pengembalian ─── */}
      <div className="two-col-grid">
        <section className="content-card">
          <div className="card-header">
            <h2 className="card-title">
              <span className="card-dot" />
              Daftar pengambilan barang
            </h2>
            <Link href="/admin/transaksi/sewa" className="pill-link">
              Semua
            </Link>
          </div>
          <div className="list-group">
            {dashboardData.jadwalPengambilan.length === 0 ? (
              <div className="action-row">
                <div className="item-info">
                  <span className="item-title">Belum ada jadwal pengambilan</span>
                  <span className="item-sub">Transaksi penyewaan baru akan muncul di sini</span>
                </div>
              </div>
            ) : (
              dashboardData.jadwalPengambilan.map((tx, idx) => (
                <Link key={tx.id} href="/admin/transaksi/sewa" className="list-item" style={{ textDecoration: "none" }}>
                  <div className={`avatar-circle ${AVATAR_TONES[idx % AVATAR_TONES.length]}`}>
                    {getInitials(tx.pelanggan?.nama || "PL")}
                  </div>
                  <div className="item-info">
                    <span className="item-title">
                      {tx.pelanggan?.nama || "Pelanggan"} · {tx.bookingKode || tx.kode}
                    </span>
                    <span className="item-sub">{tx.barangDiPelanggan || "-"}</span>
                  </div>
                  <div className="item-end">
                    <span className="item-time">{formatTanggalSingkat(tx.tglMulai)}</span>
                    <span className={`badge ${tx.statusPengambilan === "sudah_diambil" ? "badge-green" : "badge-amber"}`}>
                      <span className="badge-dot" />
                      {tx.statusPengambilan === "sudah_diambil" ? "Sudah diambil" : "Belum diambil"}
                    </span>
                  </div>
                </Link>
              ))
            )}
          </div>
        </section>

        <section className="content-card">
          <div className="card-header">
            <h2 className="card-title">
              <span className="card-dot" />
              Daftar pengembalian barang
            </h2>
            <Link href="/admin/pengembalian" className="pill-link">
              Semua
            </Link>
          </div>
          <div className="list-group">
            {dashboardData.jadwalPengembalian.length === 0 ? (
              <div className="action-row">
                <div className="item-info">
                  <span className="item-title">Belum ada barang yang sedang disewa</span>
                  <span className="item-sub">Barang yang sudah diambil pelanggan tampil di sini</span>
                </div>
              </div>
            ) : (
              dashboardData.jadwalPengembalian.map((tx, idx) => {
                const returned = tx.statusPengembalian === "seluruhnya";
                const partial = tx.statusPengembalian === "sebagian";
                return (
                  <Link key={tx.id} href="/admin/pengembalian" className="list-item" style={{ textDecoration: "none" }}>
                    <div className={`avatar-circle ${AVATAR_TONES[idx % AVATAR_TONES.length]}`}>
                      {getInitials(tx.pelanggan?.nama || "PL")}
                    </div>
                    <div className="item-info">
                      <span className="item-title">
                        {tx.pelanggan?.nama || "Pelanggan"} · {tx.kode}
                      </span>
                      <span className="item-sub">{tx.barangDiPelanggan || "-"}</span>
                    </div>
                    <div className="item-end">
                      <span className="item-time">s.d. {formatTanggalSingkat(tx.tglSelesai)}</span>
                      <span className={`badge ${returned ? "badge-green" : partial ? "badge-amber" : "badge-blue"}`}>
                        <span className="badge-dot" />
                        {returned ? "Dikembalikan" : partial ? "Sebagian" : "Menunggu"}
                      </span>
                    </div>
                  </Link>
                );
              })
            )}
          </div>
        </section>
      </div>

      {/* ─── Grid 2 Kolom: Keterlambatan & Tindak Lanjut ─── */}
      <div className="two-col-grid">
        <section className="content-card">
          <div className="card-header">
            <h2 className="card-title">
              <span className="card-dot" />
              Keterlambatan pengembalian
            </h2>
            <Link href="/admin/pengembalian" className="pill-link">
              Buka
            </Link>
          </div>
          <div className="list-group">
            {dashboardData.overdueSewa.length === 0 ? (
              <div className="action-row">
                <div className="item-info">
                  <span className="item-title">Tidak ada keterlambatan aktif</span>
                  <span className="item-sub">Seluruh penyewaan aktif masih dalam batas jadwal kembali</span>
                </div>
              </div>
            ) : (
              dashboardData.overdueSewa.slice(0, 3).map(({ tx, masa }) => (
                <div key={tx.id} className="action-row">
                  <div className="item-info">
                    <span className="item-title">
                      {tx.pelanggan?.nama || "Pelanggan"} · {tx.kode}
                    </span>
                    <span className="item-sub">Jadwal kembali {formatTanggalSingkat(tx.tglSelesai)}</span>
                  </div>
                  <div className="row-action-end">
                    <span className="badge badge-red">
                      <span className="badge-dot" />
                      {masa.badgeLabel}
                    </span>
                    <Link href="/admin/pengembalian" className="btn-outline-sm">
                      Proses
                    </Link>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="content-card">
          <div className="card-header">
            <h2 className="card-title">
              <span className="card-dot" />
              Perlu ditindaklanjuti
            </h2>
          </div>
          <div className="list-group">
            <div className="action-row">
              <div className="item-info">
                <span className="item-title">{dashboardData.belumDiambilCount} transaksi menunggu serah terima</span>
                <span className="item-sub">Proses pelunasan &amp; jaminan saat pelanggan mengambil barang</span>
              </div>
              <Link href="/admin/transaksi/sewa" className="btn-outline-sm">
                Buka
              </Link>
            </div>

            <div className="action-row">
              <div className="item-info">
                <span className="item-title">{dashboardData.bookingDraftCount} booking berstatus Draft</span>
                <span className="item-sub">Lengkapi kesepakatan pemesanan &amp; catat resmi</span>
              </div>
              <Link href="/admin/booking" className="btn-outline-sm">
                Buka
              </Link>
            </div>

            <div className="action-row">
              <div className="item-info">
                <span className="item-title">{dashboardData.bookingSelesaiCount} booking Selesai teralokasi</span>
                <span className="item-sub">Siap dilanjutkan ke transaksi penyewaan sesuai jadwal</span>
              </div>
              <Link href="/admin/booking" className="btn-outline-sm">
                Buka
              </Link>
            </div>

            <div className="action-row">
              <div className="item-info">
                <span className="item-title">{dashboardData.tidakSiapCount} unit belum siap digunakan</span>
                <span className="item-sub">Dicuci, persiapan, rusak, atau perawatan</span>
              </div>
              <Link href="/admin/stok" className="btn-outline-sm">
                Buka
              </Link>
            </div>
          </div>
        </section>
      </div>

      {/* ─── Grid 2 Kolom: Transaksi & Pengeluaran Terbaru ─── */}
      <div className="two-col-grid">
        <section className="content-card">
          <div className="card-header">
            <h2 className="card-title">
              <span className="card-dot" />
              Transaksi terbaru
            </h2>
            <Link href="/admin/transaksi/sewa" className="pill-link">
              Semua
            </Link>
          </div>
          <div className="list-group">
            {dashboardData.mergedTransaksi.map((tx) => (
              <Link key={`${tx.tipe}-${tx.id}`} href={tx.href} className="transaction-row" style={{ textDecoration: "none" }}>
                <div className="item-info">
                  <span className="mono-code">{tx.kode}</span>
                  <span className="trans-sub">{tx.pelanggan} · {tx.tipe}</span>
                </div>
                <div className="trans-center">
                  <span className="trans-nominal">{formatRupiah(tx.nominal)}</span>
                </div>
                <span className={`badge ${tx.lunas ? "badge-green" : "badge-amber"}`}>
                  <span className="badge-dot" />
                  {tx.lunas ? "Lunas" : "Belum lunas"}
                </span>
              </Link>
            ))}
          </div>
        </section>

        <section className="content-card">
          <div className="card-header">
            <h2 className="card-title">
              <span className="card-dot" />
              Pengeluaran terbaru
            </h2>
            <Link href="/admin/pengeluaran" className="pill-link">
              Semua
            </Link>
          </div>
          <div className="list-group">
            {dashboardData.latestPengeluaran.map((item) => {
              const paid = item.statusBayar === "sudah_dibayar";
              return (
                <Link key={item.id} href="/admin/pengeluaran" className="transaction-row" style={{ textDecoration: "none" }}>
                  <div className="item-info">
                    <span className="item-title">{item.keterangan}</span>
                    <span className="item-sub">
                      {item.kategoriNama} · {formatTanggalSingkat(item.tanggal)}
                    </span>
                  </div>
                  <div className="trans-center">
                    <span className="trans-nominal">{formatRupiah(item.nominal)}</span>
                  </div>
                  <span className={`badge ${paid ? "badge-green" : "badge-amber"}`}>
                    <span className="badge-dot" />
                    {paid ? "Dibayar" : "Belum dibayar"}
                  </span>
                </Link>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}

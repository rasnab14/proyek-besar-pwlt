"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMemo, useState, useSyncExternalStore } from "react";
import CetakLaporanModal from "./CetakLaporanModal";
import {
  clampPeriodeValue,
  formatPeriodeLabel,
  formatRupiah,
  getDefaultLaporanBulan,
  getDefaultLaporanTanggal,
  getKeuanganSourcesServerSnapshot,
  getKeuanganSourcesSnapshot,
  subscribeKeuanganSources,
} from "./keuanganEngine";
import {
  buildLaporanPenyewaan,
  buildPenyewaanCsv,
  buildPenyewaanExcelHtml,
} from "./penyewaanEngine";
import PeriodeFilter from "./PeriodeFilter";
import { FilterStatusLaporanSewa, PeriodeMode, PeriodeState, StatusBayarLaporanSewa } from "./types";
import UnduhLaporanModal from "./UnduhLaporanModal";
import "./laporan.css";

function parseInitialPeriode(
  modeParam: string | null,
  periodeParam: string | null
): PeriodeState {
  const mode: PeriodeMode = modeParam === "harian" ? "harian" : "bulanan";
  const defaultBulan = getDefaultLaporanBulan();
  const defaultTanggal = getDefaultLaporanTanggal();

  return {
    mode,
    bulan: mode === "bulanan" ? clampPeriodeValue("bulanan", periodeParam) : defaultBulan,
    tanggal: mode === "harian" ? clampPeriodeValue("harian", periodeParam) : defaultTanggal,
  };
}

const STATUS_BAYAR_BADGE: Record<StatusBayarLaporanSewa, { text: string; pillClass: string }> = {
  lunas: { text: "Lunas", pillClass: "lp-pill-lunas" },
  belum_lunas: { text: "Belum lunas", pillClass: "lp-pill-belum-lunas" },
  belum_dibayar: { text: "Belum dibayar", pillClass: "lp-pill-belum-bayar" },
};

export default function LaporanPenyewaanContent() {
  const searchParams = useSearchParams();
  const sources = useSyncExternalStore(
    subscribeKeuanganSources,
    getKeuanganSourcesSnapshot,
    getKeuanganSourcesServerSnapshot
  );

  const [periode, setPeriode] = useState<PeriodeState>(() =>
    parseInitialPeriode(searchParams.get("mode"), searchParams.get("periode"))
  );
  const [query, setQuery] = useState("");
  const [filterStatus, setFilterStatus] = useState<FilterStatusLaporanSewa>("semua");
  const [activeBottomTab, setActiveBottomTab] = useState<"status" | "dibatalkan">("status");

  const [cetakOpen, setCetakOpen] = useState(false);
  const [unduhOpen, setUnduhOpen] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const activePeriodeValue = periode.mode === "harian" ? periode.tanggal : periode.bulan;
  const periodeLabel = formatPeriodeLabel(periode.mode, activePeriodeValue);

  const ringkasan = useMemo(
    () => buildLaporanPenyewaan(sources, periode, { query, status: filterStatus }),
    [sources, periode, query, filterStatus]
  );

  const detailHref = `/owner/laporan/detail?jenis=penyewaan&mode=${periode.mode}&periode=${encodeURIComponent(
    activePeriodeValue
  )}`;

  const previewStats = [
    { label: "Transaksi Sewa", value: String(ringkasan.jumlahTransaksi) },
    { label: "Pendapatan Sewa", value: formatRupiah(ringkasan.pendapatanSewa) },
    { label: "Barang Tersewa", value: `${ringkasan.totalBarangTersewa} item` },
  ];

  const previewRows = ringkasan.barisTransaksi.slice(0, 3).map((r) => ({
    left: `${r.kode} · ${r.pelangganNama}`,
    right: formatRupiah(r.nilaiSewa),
  }));

  return (
    <div className="main">
      <div className="lp-head">
        <div className="lp-head-left">
          <span className="lp-breadcrumb">OWNER / LAPORAN / LAPORAN PENYEWAAN</span>
          <h1 className="lp-title">Laporan Penyewaan</h1>
          <div className="lp-sub-row">
            <p className="lp-sub">Periode {periodeLabel}</p>
            <span className="lp-sync-pill">
              <span className="lp-sync-dot" />
              Terintegrasi data sewa &amp; booking Admin
            </span>
          </div>
        </div>

        <div className="lp-head-actions">
          <Link href={detailHref} className="btn">
            Detail laporan
          </Link>
          <button type="button" className="btn" onClick={() => setCetakOpen(true)}>
            Cetak
          </button>
          <button type="button" className="btn pri" onClick={() => setUnduhOpen(true)}>
            Unduh
          </button>
        </div>
      </div>

      {feedback && (
        <div className="lp-banner" role="status">
          <span>{feedback}</span>
          <button
            type="button"
            className="lp-banner-close"
            onClick={() => setFeedback(null)}
            aria-label="Tutup notifikasi"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Filter Bar Card */}
      <div className="lp-filter-card">
        <PeriodeFilter value={periode} onChange={setPeriode} />

        <input
          type="search"
          className="lp-search lp-search-wide"
          placeholder="Pelanggan atau barang"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Cari pelanggan, kode, atau barang"
        />

        <select
          className="lp-select"
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value as FilterStatusLaporanSewa)}
          aria-label="Filter status transaksi"
        >
          <option value="semua">Semua status</option>
          <option value="lunas">Lunas</option>
          <option value="belum_lunas">Belum lunas</option>
          <option value="belum_dibayar">Belum dibayar</option>
          <option value="terlambat">Terlambat</option>
        </select>

        {(query.trim() !== "" || filterStatus !== "semua") && (
          <button
            type="button"
            className="btn sm"
            onClick={() => {
              setQuery("");
              setFilterStatus("semua");
            }}
          >
            Reset filter
          </button>
        )}
      </div>

      {/* 4 KPI Cards */}
      <div className="lp-kpi-grid">
        <div className="lp-kpi-card is-hero">
          <div className="lp-kpi-top">
            <span className="lp-kpi-label">Jumlah transaksi sewa</span>
            <span className="lp-kpi-icon is-hero" aria-hidden="true">
              ↗
            </span>
          </div>
          <div className="lp-kpi-value">{ringkasan.jumlahTransaksi}</div>
          <div className="lp-kpi-sub">
            {ringkasan.jumlahSelesai} selesai · {ringkasan.jumlahAktif} aktif / berlangsung
          </div>
        </div>

        <div className="lp-kpi-card">
          <div className="lp-kpi-top">
            <span className="lp-kpi-label">Pendapatan sewa</span>
            <span className="lp-kpi-icon is-ok" aria-hidden="true">
              ▣
            </span>
          </div>
          <div className="lp-kpi-value">{formatRupiah(ringkasan.pendapatanSewa)}</div>
          <div className="lp-kpi-sub">Pokok sewa (tanpa denda &amp; booking batal)</div>
        </div>

        <div className="lp-kpi-card">
          <div className="lp-kpi-top">
            <span className="lp-kpi-label">Barang tersewa (item)</span>
            <span className="lp-kpi-icon is-wn" aria-hidden="true">
              ◔
            </span>
          </div>
          <div className="lp-kpi-value">{ringkasan.totalBarangTersewa}</div>
          <div className="lp-kpi-sub">Akumulasi kuantitas satuan &amp; paket disewa</div>
        </div>

        <div className="lp-kpi-card">
          <div className="lp-kpi-top">
            <span className="lp-kpi-label">Penerimaan tambahan</span>
            <span className="lp-kpi-icon is-in" aria-hidden="true">
              ▤
            </span>
          </div>
          <div className="lp-kpi-value">{formatRupiah(ringkasan.totalPenerimaanTambahan)}</div>
          <div className="lp-kpi-sub">Denda, kerusakan, kehilangan</div>
        </div>
      </div>

      {/* 2-Column Ranking Tables: Barang & Paket */}
      <div className="lp-breakdown-grid">
        <section className="lp-card" aria-labelledby="lp-freq-barang-heading">
          <div className="lp-card-head">
            <h2 id="lp-freq-barang-heading" className="lp-dot-title">
              <span className="lp-dot" />
              Frekuensi penyewaan per barang
            </h2>
            <span className="lp-hint">{ringkasan.frekuensiBarang.length} jenis barang</span>
          </div>

          {ringkasan.frekuensiBarang.length === 0 ? (
            <div className="lp-empty">
              <h3>Belum ada barang satuan disewa</h3>
              <p>Data penyewaan barang pada periode ini akan dirangkum di sini.</p>
            </div>
          ) : (
            <div className="lp-table-wrap">
              <table className="lp-table lp-table-compact">
                <thead>
                  <tr>
                    <th>BARANG</th>
                    <th className="lp-num">KALI DISEWA</th>
                    <th className="lp-num">PENDAPATAN</th>
                  </tr>
                </thead>
                <tbody>
                  {ringkasan.frekuensiBarang.slice(0, 6).map((item) => (
                    <tr key={item.nama}>
                      <td>
                        <div className="lp-ket-main">{item.nama}</div>
                        <div className="lp-ket-sub">
                          {item.kategori} · {item.totalUnit} unit tersewa
                        </div>
                      </td>
                      <td className="lp-num">{item.kaliDisewa}</td>
                      <td className="lp-num">{formatRupiah(item.pendapatan)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="lp-card" aria-labelledby="lp-freq-paket-heading">
          <div className="lp-card-head">
            <h2 id="lp-freq-paket-heading" className="lp-dot-title">
              <span className="lp-dot" />
              Paket Penyewaan
            </h2>
            <span className="lp-hint">{ringkasan.frekuensiPaket.length} paket aktif</span>
          </div>

          {ringkasan.frekuensiPaket.length === 0 ? (
            <div className="lp-empty">
              <h3>Belum ada paket disewa pada periode ini</h3>
              <p>Transaksi yang memakai Paket Penyewaan akan otomatis terhitung di sini.</p>
            </div>
          ) : (
            <div className="lp-table-wrap">
              <table className="lp-table lp-table-compact">
                <thead>
                  <tr>
                    <th>PAKET</th>
                    <th className="lp-num">DISEWA</th>
                    <th className="lp-num">PENDAPATAN</th>
                  </tr>
                </thead>
                <tbody>
                  {ringkasan.frekuensiPaket.slice(0, 6).map((item) => (
                    <tr key={item.nama}>
                      <td>
                        <span className="lp-ket-main">{item.nama}</span>
                      </td>
                      <td className="lp-num">{item.kaliDisewa}</td>
                      <td className="lp-num">{formatRupiah(item.pendapatan)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Bottom Card: Tab Status Pembayaran & Keterlambatan vs Riwayat Booking Dibatalkan */}
      <section className="lp-card" aria-labelledby="lp-sewa-bottom-heading">
        <div className="lp-card-head">
          <div className="lp-tab-group" role="tablist" aria-label="Rincian status penyewaan">
            <button
              id="lp-sewa-bottom-heading"
              type="button"
              role="tab"
              aria-selected={activeBottomTab === "status"}
              className={`lp-tab-btn ${activeBottomTab === "status" ? "is-active" : ""}`}
              onClick={() => setActiveBottomTab("status")}
            >
              <span className="lp-dot" />
              Status pembayaran &amp; keterlambatan ({ringkasan.barisTransaksi.length})
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeBottomTab === "dibatalkan"}
              className={`lp-tab-btn ${activeBottomTab === "dibatalkan" ? "is-active" : ""}`}
              onClick={() => setActiveBottomTab("dibatalkan")}
            >
              Riwayat Booking Dibatalkan ({ringkasan.bookingDibatalkan.length})
            </button>
          </div>

          {activeBottomTab === "dibatalkan" && ringkasan.totalDpHangusBatal > 0 && (
            <span className="lp-pill lp-pill-tambahan">
              Total DP hangus: {formatRupiah(ringkasan.totalDpHangusBatal)}
            </span>
          )}
        </div>

        {activeBottomTab === "status" ? (
          ringkasan.barisTransaksi.length === 0 ? (
            <div className="lp-empty">
              <h3>Tidak ada transaksi penyewaan</h3>
              <p>Coba ganti periode Harian/Bulanan atau hapus filter status untuk melihat data lain.</p>
            </div>
          ) : (
            <div className="lp-table-wrap">
              <table className="lp-table">
                <thead>
                  <tr>
                    <th>TRANSAKSI</th>
                    <th>PELANGGAN</th>
                    <th className="lp-num">NILAI</th>
                    <th>PEMBAYARAN</th>
                    <th>KETERLAMBATAN</th>
                  </tr>
                </thead>
                <tbody>
                  {ringkasan.barisTransaksi.slice(0, 8).map((row) => {
                    const badge = STATUS_BAYAR_BADGE[row.statusBayar];
                    return (
                      <tr key={row.id}>
                        <td>
                          <Link href="/owner/transaksi/sewa" className="lp-kode-link">
                            {row.kode}
                          </Link>
                        </td>
                        <td>
                          <div className="lp-ket-main">{row.pelangganNama}</div>
                          <div className="lp-ket-sub">
                            {row.tanggalMulaiDisplay} · {row.ringkasanBarang}
                          </div>
                        </td>
                        <td className="lp-num">{formatRupiah(row.nilaiSewa)}</td>
                        <td>
                          <span className={`lp-pill ${badge.pillClass}`}>
                            <span className="lp-pill-dot" />
                            {badge.text}
                          </span>
                        </td>
                        <td>
                          {row.hariTerlambat > 0 ? (
                            <span className="lp-pill lp-pill-late">
                              <span className="lp-pill-dot" />
                              {row.hariTerlambat} hari
                            </span>
                          ) : (
                            <span>—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : (
          <>
            <div className="lp-cancel-note">
              Booking yang dibatalkan <strong>tidak dihitung</strong> ke dalam jumlah transaksi
              sewa aktif maupun pendapatan sewa; dana DP hangus dicatat terpisah sebagai audit
              operasional (KF §L.2.18).
            </div>
            {ringkasan.bookingDibatalkan.length === 0 ? (
              <div className="lp-empty">
                <h3>Tidak ada booking dibatalkan pada periode ini</h3>
                <p>Data pembatalan booking beserta alasannya akan muncul otomatis di tab ini.</p>
              </div>
            ) : (
              <div className="lp-table-wrap">
                <table className="lp-table">
                  <thead>
                    <tr>
                      <th>KODE BOOKING</th>
                      <th>PELANGGAN</th>
                      <th>WAKTU BATAL</th>
                      <th>ALASAN PEMBATALAN</th>
                      <th>PELAKU</th>
                      <th className="lp-num">DP HANGUS</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ringkasan.bookingDibatalkan.map((bk) => (
                      <tr key={bk.id}>
                        <td>
                          <Link href="/owner/booking" className="lp-kode-link">
                            {bk.kode}
                          </Link>
                        </td>
                        <td>
                          <div className="lp-ket-main">{bk.pelangganNama}</div>
                          <div className="lp-ket-sub">{bk.pelangganTelepon}</div>
                        </td>
                        <td>{bk.tanggalBatalDisplay}</td>
                        <td>{bk.alasanPembatalan}</td>
                        <td>{bk.userPembatalan}</td>
                        <td className="lp-num">
                          {bk.dpHangus > 0 ? formatRupiah(bk.dpHangus) : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </section>

      <CetakLaporanModal
        isOpen={cetakOpen}
        judulLaporan="Laporan Penyewaan"
        periodeLabel={periodeLabel}
        previewStats={previewStats}
        previewRows={previewRows}
        jumlahBaris={ringkasan.barisTransaksi.length}
        onClose={() => setCetakOpen(false)}
        onPrinted={(msg) => setFeedback(msg)}
      />

      <UnduhLaporanModal
        isOpen={unduhOpen}
        modalTitle="Unduh Laporan Penyewaan"
        slugPrefix="laporan-penyewaan"
        periodeValue={activePeriodeValue}
        periodeLabel={periodeLabel}
        rowCount={ringkasan.barisTransaksi.length}
        buildCsv={() => buildPenyewaanCsv(ringkasan.barisTransaksi)}
        buildExcel={(inc) => buildPenyewaanExcelHtml(ringkasan, periodeLabel, inc)}
        onClose={() => setUnduhOpen(false)}
        onDownloaded={(msg) => setFeedback(msg)}
      />
    </div>
  );
}

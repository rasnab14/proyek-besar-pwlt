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
  buildLaporanPenjualan,
  buildPenjualanCsv,
  buildPenjualanExcelHtml,
} from "./penjualanEngine";
import PeriodeFilter from "./PeriodeFilter";
import { FilterMetodeJual, PeriodeMode, PeriodeState, SortProdukJual } from "./types";
import UnduhLaporanModal from "./UnduhLaporanModal";
import "./laporan.css";

function parseInitialPeriode(
  modeParam: string | null,
  periodeParam: string | null
): PeriodeState {
  const mode: PeriodeMode = modeParam === "harian" ? "harian" : "bulanan";
  return {
    mode,
    bulan:
      mode === "bulanan" ? clampPeriodeValue("bulanan", periodeParam) : getDefaultLaporanBulan(),
    tanggal:
      mode === "harian" ? clampPeriodeValue("harian", periodeParam) : getDefaultLaporanTanggal(),
  };
}

export default function LaporanPenjualanContent() {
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
  const [filterMetode, setFilterMetode] = useState<FilterMetodeJual>("semua");
  const [sortBy, setSortBy] = useState<SortProdukJual>("jumlah");

  const [cetakOpen, setCetakOpen] = useState(false);
  const [unduhOpen, setUnduhOpen] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const activePeriodeValue = periode.mode === "harian" ? periode.tanggal : periode.bulan;
  const periodeLabel = formatPeriodeLabel(periode.mode, activePeriodeValue);

  const ringkasan = useMemo(
    () =>
      buildLaporanPenjualan(sources, periode, {
        query,
        metode: filterMetode,
        sortBy,
      }),
    [sources, periode, query, filterMetode, sortBy]
  );

  const detailHref = `/owner/laporan/detail?jenis=penjualan&mode=${periode.mode}&periode=${encodeURIComponent(
    activePeriodeValue
  )}`;

  const rataRataPerTrx =
    ringkasan.jumlahTransaksi > 0
      ? Math.round(ringkasan.totalPendapatan / ringkasan.jumlahTransaksi)
      : 0;

  return (
    <div className="main">
      <div className="lp-head">
        <div className="lp-head-left">
          <span className="lp-breadcrumb">OWNER / LAPORAN / LAPORAN PENJUALAN</span>
          <h1 className="lp-title">Laporan Penjualan</h1>
          <div className="lp-sub-row">
            <p className="lp-sub">Periode {periodeLabel}</p>
            <span className="lp-sync-pill">
              <span className="lp-sync-dot" />
              Terintegrasi data penjualan Admin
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
          placeholder="Pelanggan atau produk"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Cari pelanggan, kode transaksi, atau produk"
        />

        <select
          className="lp-select"
          value={filterMetode}
          onChange={(e) => setFilterMetode(e.target.value as FilterMetodeJual)}
          aria-label="Filter metode pembayaran"
        >
          <option value="semua">Semua metode</option>
          <option value="tunai">Tunai</option>
          <option value="qris">QRIS</option>
          <option value="transfer">Transfer</option>
        </select>

        {(query.trim() !== "" || filterMetode !== "semua") && (
          <button
            type="button"
            className="btn sm"
            onClick={() => {
              setQuery("");
              setFilterMetode("semua");
            }}
          >
            Reset filter
          </button>
        )}
      </div>

      {/* 3 KPI Cards */}
      <div className="lp-kpi-grid-3">
        <div className="lp-kpi-card is-hero">
          <div className="lp-kpi-top">
            <span className="lp-kpi-label">Total pendapatan penjualan</span>
            <span className="lp-kpi-icon is-hero" aria-hidden="true">
              ↗
            </span>
          </div>
          <div className="lp-kpi-value">{formatRupiah(ringkasan.totalPendapatan)}</div>
          <div className="lp-kpi-sub">
            {ringkasan.totalDiskon > 0
              ? `Rata-rata ${formatRupiah(rataRataPerTrx)} / transaksi · Diskon ${formatRupiah(
                  ringkasan.totalDiskon
                )}`
              : `Rata-rata ${formatRupiah(rataRataPerTrx)} per transaksi`}
          </div>
        </div>

        <div className="lp-kpi-card">
          <div className="lp-kpi-top">
            <span className="lp-kpi-label">Jumlah transaksi</span>
            <span className="lp-kpi-icon is-ok" aria-hidden="true">
              ▣
            </span>
          </div>
          <div className="lp-kpi-value">{ringkasan.jumlahTransaksi}</div>
          <div className="lp-kpi-sub">Transaksi selesai pada periode terpilih</div>
        </div>

        <div className="lp-kpi-card">
          <div className="lp-kpi-top">
            <span className="lp-kpi-label">Produk terjual</span>
            <span className="lp-kpi-icon is-wn" aria-hidden="true">
              ◔
            </span>
          </div>
          <div className="lp-kpi-value">{ringkasan.totalProdukTerjual} pcs</div>
          <div className="lp-kpi-sub">
            {ringkasan.produkTerlarisNama !== "—"
              ? `Terlaris: ${ringkasan.produkTerlarisNama}`
              : "Belum ada produk terjual"}
          </div>
        </div>
      </div>

      <div className="lp-stack">
        {/* Card 1: Produk terjual */}
        <section className="lp-card" aria-labelledby="lp-produk-terjual-heading">
          <div className="lp-card-head">
            <h2 id="lp-produk-terjual-heading" className="lp-dot-title">
              <span className="lp-dot" />
              Produk terjual
            </h2>

            <select
              className="lp-select"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortProdukJual)}
              aria-label="Urutkan produk terjual"
            >
              <option value="jumlah">Urutkan: jumlah terjual</option>
              <option value="nilai">Urutkan: nilai penjualan</option>
              <option value="nama">Urutkan: nama produk (A–Z)</option>
            </select>
          </div>

          {ringkasan.produkTerjual.length === 0 ? (
            <div className="lp-empty">
              <h3>Belum ada produk terjual pada periode ini</h3>
              <p>Transaksi penjualan yang dicatat Admin akan otomatis dirangkum di sini.</p>
            </div>
          ) : (
            <div className="lp-table-wrap">
              <table className="lp-table">
                <thead>
                  <tr>
                    <th className="lp-rank-col">#</th>
                    <th>PRODUK</th>
                    <th className="lp-num">JUMLAH</th>
                    <th className="lp-num">NILAI PENJUALAN</th>
                  </tr>
                </thead>
                <tbody>
                  {ringkasan.produkTerjual.map((item, index) => (
                    <tr key={`${item.kode}-${item.nama}`}>
                      <td className="lp-rank-col">{index + 1}</td>
                      <td>
                        <div className="lp-ket-main">{item.nama}</div>
                        <div className="lp-ket-sub">
                          {item.kode} · {item.kategori}
                        </div>
                      </td>
                      <td className="lp-num">{item.jumlah}</td>
                      <td className="lp-num">{formatRupiah(item.nilaiPenjualan)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Card 2: Riwayat penjualan per pelanggan */}
        <section className="lp-card" aria-labelledby="lp-riwayat-pel-heading">
          <div className="lp-card-head">
            <h2 id="lp-riwayat-pel-heading" className="lp-dot-title">
              <span className="lp-dot" />
              Riwayat penjualan per pelanggan
            </h2>
            <span className="lp-hint">{ringkasan.riwayatPelanggan.length} pelanggan</span>
          </div>

          {ringkasan.riwayatPelanggan.length === 0 ? (
            <div className="lp-empty">
              <h3>Belum ada riwayat penjualan per pelanggan</h3>
              <p>Coba pilih periode lain atau reset filter pencarian untuk melihat data.</p>
            </div>
          ) : (
            <div className="lp-table-wrap">
              <table className="lp-table">
                <thead>
                  <tr>
                    <th>PELANGGAN</th>
                    <th>PRODUK</th>
                    <th className="lp-num">TRANSAKSI</th>
                    <th className="lp-num">NILAI</th>
                  </tr>
                </thead>
                <tbody>
                  {ringkasan.riwayatPelanggan.map((pel) => (
                    <tr key={`${pel.nama}-${pel.telepon}`}>
                      <td>
                        <div className="lp-ket-main">{pel.nama}</div>
                        {pel.telepon !== "—" && <div className="lp-ket-sub">{pel.telepon}</div>}
                      </td>
                      <td>{pel.produkRingkas}</td>
                      <td className="lp-num">{pel.jumlahTransaksi}</td>
                      <td className="lp-num">{formatRupiah(pel.totalNilai)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <CetakLaporanModal
        isOpen={cetakOpen}
        judulLaporan="Laporan Penjualan"
        periodeLabel={periodeLabel}
        previewStats={[
          { label: "Pendapatan", value: formatRupiah(ringkasan.totalPendapatan) },
          { label: "Transaksi", value: String(ringkasan.jumlahTransaksi) },
          { label: "Terjual", value: `${ringkasan.totalProdukTerjual} pcs` },
        ]}
        previewRows={ringkasan.produkTerjual.slice(0, 3).map((p) => ({
          left: `${p.nama} (${p.jumlah} pcs)`,
          right: formatRupiah(p.nilaiPenjualan),
        }))}
        jumlahBaris={ringkasan.barisTransaksi.length}
        onClose={() => setCetakOpen(false)}
        onPrinted={(msg) => setFeedback(msg)}
      />

      <UnduhLaporanModal
        isOpen={unduhOpen}
        modalTitle="Unduh Laporan Penjualan"
        slugPrefix="laporan-penjualan"
        periodeValue={activePeriodeValue}
        periodeLabel={periodeLabel}
        rowCount={ringkasan.barisTransaksi.length}
        buildCsv={() => buildPenjualanCsv(ringkasan.barisTransaksi)}
        buildExcel={(inc) => buildPenjualanExcelHtml(ringkasan, periodeLabel, inc)}
        onClose={() => setUnduhOpen(false)}
        onDownloaded={(msg) => setFeedback(msg)}
      />
    </div>
  );
}

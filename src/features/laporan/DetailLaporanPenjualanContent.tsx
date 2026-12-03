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
import { FilterMetodeJual, PeriodeMode, PeriodeState } from "./types";
import UnduhLaporanModal from "./UnduhLaporanModal";
import "./laporan.css";

const ITEMS_PER_PAGE = 8;

const METODE_LABEL: Record<"tunai" | "qris" | "transfer", string> = {
  tunai: "Tunai",
  qris: "QRIS",
  transfer: "Transfer",
};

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

export default function DetailLaporanPenjualanContent() {
  const searchParams = useSearchParams();
  const sources = useSyncExternalStore(
    subscribeKeuanganSources,
    getKeuanganSourcesSnapshot,
    getKeuanganSourcesServerSnapshot
  );

  const [periode, setPeriode] = useState<PeriodeState>(() =>
    parseInitialPeriode(searchParams.get("mode"), searchParams.get("periode"))
  );
  const [filterMetode, setFilterMetode] = useState<FilterMetodeJual>("semua");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);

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
        sortBy: "jumlah",
      }),
    [sources, periode, query, filterMetode]
  );

  const totalPages = Math.max(1, Math.ceil(ringkasan.barisTransaksi.length / ITEMS_PER_PAGE));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * ITEMS_PER_PAGE;
  const pageRows = ringkasan.barisTransaksi.slice(startIdx, startIdx + ITEMS_PER_PAGE);

  const backHref = `/owner/laporan/penjualan?mode=${periode.mode}&periode=${encodeURIComponent(
    activePeriodeValue
  )}`;

  return (
    <div className="main">
      <div className="lp-head">
        <div className="lp-head-left">
          <span className="lp-breadcrumb">LAPORAN / LAPORAN PENJUALAN / DETAIL</span>
          <h1 className="lp-title">Detail Laporan Penjualan</h1>
          <div className="lp-sub-row">
            <p className="lp-sub">Rincian transaksi penjualan · {periodeLabel}</p>
            <span className="lp-sync-pill">
              <span className="lp-sync-dot" />
              Sumber langsung dari modul Admin
            </span>
          </div>
        </div>

        <div className="lp-head-actions">
          <Link href={backHref} className="btn">
            Kembali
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

      <div className="lp-card">
        <div className="lp-detail-toolbar">
          <div className="lp-detail-filters">
            <PeriodeFilter
              value={periode}
              onChange={(next) => {
                setPeriode(next);
                setPage(1);
              }}
            />
            <select
              className="lp-select"
              value={filterMetode}
              onChange={(e) => {
                setFilterMetode(e.target.value as FilterMetodeJual);
                setPage(1);
              }}
              aria-label="Filter metode pembayaran"
            >
              <option value="semua">Semua metode</option>
              <option value="tunai">Tunai</option>
              <option value="qris">QRIS</option>
              <option value="transfer">Transfer</option>
            </select>
            <input
              type="search"
              className="lp-search"
              placeholder="Cari kode, pelanggan, atau produk"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              aria-label="Cari kode, pelanggan, atau produk"
            />
          </div>

          <span className="lp-hint">{ringkasan.barisTransaksi.length} transaksi tercatat</span>
        </div>

        {ringkasan.barisTransaksi.length === 0 ? (
          <div className="lp-empty">
            <h3>Tidak ada transaksi penjualan pada filter ini</h3>
            <p>Ubah periode Harian/Bulanan atau metode bayar untuk melihat transaksi lainnya.</p>
          </div>
        ) : (
          <>
            <div className="lp-table-wrap">
              <table className="lp-table">
                <thead>
                  <tr>
                    <th>TANGGAL</th>
                    <th>KODE</th>
                    <th>PELANGGAN</th>
                    <th>PRODUK TERJUAL</th>
                    <th className="lp-num">QTY</th>
                    <th>METODE</th>
                    <th className="lp-num">DISKON</th>
                    <th className="lp-num">TOTAL</th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((row) => (
                    <tr key={row.id}>
                      <td>{row.tanggalDisplay}</td>
                      <td>
                        <Link href="/owner/transaksi/jual" className="lp-kode-link">
                          {row.kode}
                        </Link>
                      </td>
                      <td>
                        <div className="lp-ket-main">{row.pelangganNama}</div>
                        <div className="lp-ket-sub">{row.pelangganTelepon}</div>
                      </td>
                      <td>
                        <div className="lp-ket-main">{row.barangRingkasan}</div>
                        <div className="lp-ket-sub">Kasir: {row.kasir}</div>
                      </td>
                      <td className="lp-num">{row.totalQty}</td>
                      <td>
                        <span className="lp-pill lp-pill-jual">
                          <span className="lp-pill-dot" />
                          {METODE_LABEL[row.metodeBayar]}
                        </span>
                      </td>
                      <td className="lp-num">
                        {row.diskon > 0 ? formatRupiah(row.diskon) : "—"}
                      </td>
                      <td className="lp-num">{formatRupiah(row.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="lp-table-foot">
              <div className="lp-foot-totals">
                <span>
                  Menampilkan {startIdx + 1}–{startIdx + pageRows.length} dari{" "}
                  {ringkasan.barisTransaksi.length} transaksi
                </span>
                <span>
                  Produk terjual: <strong>{ringkasan.totalProdukTerjual} pcs</strong>
                </span>
                <span>
                  Diskon: <strong>{formatRupiah(ringkasan.totalDiskon)}</strong>
                </span>
                <span>
                  Total: <strong>{formatRupiah(ringkasan.totalPendapatan)}</strong>
                </span>
              </div>

              <div className="lp-pager">
                <button
                  type="button"
                  className="btn sm"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Sebelumnya
                </button>
                <button
                  type="button"
                  className="btn sm"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Berikutnya
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      <CetakLaporanModal
        isOpen={cetakOpen}
        judulLaporan="Detail Laporan Penjualan"
        periodeLabel={periodeLabel}
        previewStats={[
          { label: "Pendapatan", value: formatRupiah(ringkasan.totalPendapatan) },
          { label: "Transaksi", value: String(ringkasan.jumlahTransaksi) },
          { label: "Terjual", value: `${ringkasan.totalProdukTerjual} pcs` },
        ]}
        previewRows={ringkasan.barisTransaksi.slice(0, 3).map((r) => ({
          left: `${r.kode} · ${r.pelangganNama}`,
          right: formatRupiah(r.total),
        }))}
        jumlahBaris={ringkasan.barisTransaksi.length}
        onClose={() => setCetakOpen(false)}
        onPrinted={(msg) => setFeedback(msg)}
      />

      <UnduhLaporanModal
        isOpen={unduhOpen}
        modalTitle="Unduh Detail Laporan Penjualan"
        slugPrefix="detail-laporan-penjualan"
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

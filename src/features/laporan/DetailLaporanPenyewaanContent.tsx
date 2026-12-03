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

const ITEMS_PER_PAGE = 8;

const STATUS_BAYAR_BADGE: Record<StatusBayarLaporanSewa, { text: string; pillClass: string }> = {
  lunas: { text: "Lunas", pillClass: "lp-pill-lunas" },
  belum_lunas: { text: "Belum lunas", pillClass: "lp-pill-belum-lunas" },
  belum_dibayar: { text: "Belum dibayar", pillClass: "lp-pill-belum-bayar" },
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

export default function DetailLaporanPenyewaanContent() {
  const searchParams = useSearchParams();
  const sources = useSyncExternalStore(
    subscribeKeuanganSources,
    getKeuanganSourcesSnapshot,
    getKeuanganSourcesServerSnapshot
  );

  const [periode, setPeriode] = useState<PeriodeState>(() =>
    parseInitialPeriode(searchParams.get("mode"), searchParams.get("periode"))
  );
  const [filterStatus, setFilterStatus] = useState<FilterStatusLaporanSewa>("semua");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);

  const [cetakOpen, setCetakOpen] = useState(false);
  const [unduhOpen, setUnduhOpen] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const activePeriodeValue = periode.mode === "harian" ? periode.tanggal : periode.bulan;
  const periodeLabel = formatPeriodeLabel(periode.mode, activePeriodeValue);

  const ringkasan = useMemo(
    () => buildLaporanPenyewaan(sources, periode, { query, status: filterStatus }),
    [sources, periode, query, filterStatus]
  );

  const totalPages = Math.max(1, Math.ceil(ringkasan.barisTransaksi.length / ITEMS_PER_PAGE));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * ITEMS_PER_PAGE;
  const pageRows = ringkasan.barisTransaksi.slice(startIdx, startIdx + ITEMS_PER_PAGE);

  const backHref = `/owner/laporan/penyewaan?mode=${periode.mode}&periode=${encodeURIComponent(
    activePeriodeValue
  )}`;

  return (
    <div className="main">
      <div className="lp-head">
        <div className="lp-head-left">
          <span className="lp-breadcrumb">LAPORAN / LAPORAN PENYEWAAN / DETAIL</span>
          <h1 className="lp-title">Detail Laporan Penyewaan</h1>
          <div className="lp-sub-row">
            <p className="lp-sub">Rincian transaksi penyewaan · {periodeLabel}</p>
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
              value={filterStatus}
              onChange={(e) => {
                setFilterStatus(e.target.value as FilterStatusLaporanSewa);
                setPage(1);
              }}
              aria-label="Filter status penyewaan"
            >
              <option value="semua">Semua status</option>
              <option value="lunas">Lunas</option>
              <option value="belum_lunas">Belum lunas</option>
              <option value="belum_dibayar">Belum dibayar</option>
              <option value="terlambat">Terlambat</option>
            </select>
            <input
              type="search"
              className="lp-search"
              placeholder="Cari kode, pelanggan, atau barang"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              aria-label="Cari kode, pelanggan, atau barang"
            />
          </div>
          <span className="lp-hint">{ringkasan.barisTransaksi.length} transaksi tercatat</span>
        </div>

        {ringkasan.barisTransaksi.length === 0 ? (
          <div className="lp-empty">
            <h3>Tidak ada transaksi penyewaan pada filter ini</h3>
            <p>Ubah periode Harian/Bulanan atau status untuk menampilkan transaksi lainnya.</p>
          </div>
        ) : (
          <>
            <div className="lp-table-wrap">
              <table className="lp-table">
                <thead>
                  <tr>
                    <th>TGL SEWA</th>
                    <th>KODE</th>
                    <th>PELANGGAN</th>
                    <th>BARANG / PAKET</th>
                    <th className="lp-num">NILAI SEWA</th>
                    <th className="lp-num">DITERIMA</th>
                    <th className="lp-num">TAMBAHAN</th>
                    <th>PEMBAYARAN</th>
                    <th>KETERLAMBATAN</th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((row) => {
                    const badge = STATUS_BAYAR_BADGE[row.statusBayar];
                    return (
                      <tr key={row.id}>
                        <td>{row.tanggalMulaiDisplay}</td>
                        <td>
                          <Link href="/owner/transaksi/sewa" className="lp-kode-link">
                            {row.kode}
                          </Link>
                        </td>
                        <td>
                          <div className="lp-ket-main">{row.pelangganNama}</div>
                          <div className="lp-ket-sub">{row.pelangganTelepon}</div>
                        </td>
                        <td>
                          <div className="lp-ket-main">{row.ringkasanBarang}</div>
                          <div className="lp-ket-sub">
                            {row.totalItem} item · {row.durasiHari} hari (kembali {row.tanggalSelesaiDisplay})
                          </div>
                        </td>
                        <td className="lp-num">{formatRupiah(row.nilaiSewa)}</td>
                        <td className="lp-num">{formatRupiah(row.diterima)}</td>
                        <td className="lp-num">
                          {row.biayaTambahan > 0 ? formatRupiah(row.biayaTambahan) : "—"}
                        </td>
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

            <div className="lp-table-foot">
              <div className="lp-foot-totals">
                <span>
                  Menampilkan {startIdx + 1}–{startIdx + pageRows.length} dari{" "}
                  {ringkasan.barisTransaksi.length} transaksi
                </span>
                <span>
                  Nilai sewa: <strong>{formatRupiah(ringkasan.pendapatanSewa)}</strong>
                </span>
                <span>
                  Item tersewa: <strong>{ringkasan.totalBarangTersewa}</strong>
                </span>
                <span>
                  Tambahan: <strong>{formatRupiah(ringkasan.totalPenerimaanTambahan)}</strong>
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
        judulLaporan="Detail Laporan Penyewaan"
        periodeLabel={periodeLabel}
        previewStats={[
          { label: "Transaksi", value: String(ringkasan.jumlahTransaksi) },
          { label: "Pendapatan", value: formatRupiah(ringkasan.pendapatanSewa) },
          { label: "Tambahan", value: formatRupiah(ringkasan.totalPenerimaanTambahan) },
        ]}
        previewRows={ringkasan.barisTransaksi.slice(0, 3).map((r) => ({
          left: `${r.kode} · ${r.pelangganNama}`,
          right: formatRupiah(r.nilaiSewa),
        }))}
        jumlahBaris={ringkasan.barisTransaksi.length}
        onClose={() => setCetakOpen(false)}
        onPrinted={(msg) => setFeedback(msg)}
      />

      <UnduhLaporanModal
        isOpen={unduhOpen}
        modalTitle="Unduh Detail Laporan Penyewaan"
        slugPrefix="detail-laporan-penyewaan"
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

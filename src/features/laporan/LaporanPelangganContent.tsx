"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import CetakLaporanModal from "./CetakLaporanModal";
import {
  clampPeriodeValue,
  formatPeriodeLabel,
  formatRupiah,
  getDefaultLaporanBulan,
  getDefaultLaporanTanggal,
} from "./keuanganEngine";
import {
  buildLaporanPelanggan,
  buildPelangganCsv,
  buildPelangganExcelHtml,
  getPelangganLaporanSourcesServerSnapshot,
  getPelangganLaporanSourcesSnapshot,
  subscribePelangganLaporanSources,
} from "./pelangganEngine";
import PeriodeFilter from "./PeriodeFilter";
import { BarisLaporanPelanggan, PeriodeMode, PeriodeState, SortLaporanPelanggan } from "./types";
import UnduhLaporanModal from "./UnduhLaporanModal";
import "./laporan.css";

const ITEMS_PER_PAGE = 10;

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

function WalkInDetailModal({
  row,
  periodeLabel,
  onClose,
}: {
  row: BarisLaporanPelanggan;
  periodeLabel: string;
  onClose: () => void;
}) {
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose]);

  return (
    <div
      className="lp-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="lp-walkin-title"
      onClick={onClose}
    >
      <div className="lp-modal lp-modal-wide" onClick={(e) => e.stopPropagation()}>
        <div className="lp-modal-head">
          <div>
            <h2 id="lp-walkin-title" className="lp-modal-title">
              Riwayat Transaksi · {row.nama}
            </h2>
            <p className="lp-modal-sub">
              {row.telepon !== "—" ? `${row.telepon} · ` : ""}Periode {periodeLabel}
            </p>
          </div>
          <button type="button" className="btn sm" onClick={onClose}>
            Tutup
          </button>
        </div>

        <div className="lp-modal-body">
          <div className="lp-table-wrap">
            <table className="lp-table lp-table-compact">
              <thead>
                <tr>
                  <th>TANGGAL</th>
                  <th>KODE</th>
                  <th>JENIS</th>
                  <th>ITEM</th>
                  <th className="lp-num">NILAI</th>
                </tr>
              </thead>
              <tbody>
                {row.transaksiPeriode.map((trx) => (
                  <tr key={trx.kode}>
                    <td>{trx.tanggalDisplay}</td>
                    <td>
                      <span className="lp-ket-main">{trx.kode}</span>
                    </td>
                    <td>
                      <span
                        className={`lp-pill ${
                          trx.jenis === "sewa" ? "lp-pill-sewa" : "lp-pill-jual"
                        }`}
                      >
                        <span className="lp-pill-dot" />
                        {trx.jenis === "sewa" ? "Sewa" : "Jual"}
                      </span>
                    </td>
                    <td>{trx.ringkasan}</td>
                    <td className="lp-num">{formatRupiah(trx.nilai)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lp-modal-foot">
          <span className="lp-hint">
            Total {row.totalTransaksi} transaksi · {formatRupiah(row.totalNilai)}
          </span>
          <div className="lp-modal-foot-actions">
            <button type="button" className="btn pri" onClick={onClose}>
              Tutup
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function LaporanPelangganContent() {
  const searchParams = useSearchParams();
  const sources = useSyncExternalStore(
    subscribePelangganLaporanSources,
    getPelangganLaporanSourcesSnapshot,
    getPelangganLaporanSourcesServerSnapshot
  );

  const [periode, setPeriode] = useState<PeriodeState>(() =>
    parseInitialPeriode(searchParams.get("mode"), searchParams.get("periode"))
  );
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState<SortLaporanPelanggan>("transaksi");
  const [page, setPage] = useState(1);

  const [walkInModalRow, setWalkInModalRow] = useState<BarisLaporanPelanggan | null>(null);
  const [cetakOpen, setCetakOpen] = useState(false);
  const [unduhOpen, setUnduhOpen] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const activePeriodeValue = periode.mode === "harian" ? periode.tanggal : periode.bulan;
  const periodeLabel = formatPeriodeLabel(periode.mode, activePeriodeValue);

  const ringkasan = useMemo(
    () => buildLaporanPelanggan(sources, periode, { query, sortBy }),
    [sources, periode, query, sortBy]
  );

  const totalPages = Math.max(1, Math.ceil(ringkasan.barisPelanggan.length / ITEMS_PER_PAGE));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * ITEMS_PER_PAGE;
  const pageRows = ringkasan.barisPelanggan.slice(startIdx, startIdx + ITEMS_PER_PAGE);

  return (
    <div className="main">
      <div className="lp-head">
        <div className="lp-head-left">
          <span className="lp-breadcrumb">OWNER / LAPORAN / LAPORAN PELANGGAN</span>
          <h1 className="lp-title">Laporan Pelanggan</h1>
          <div className="lp-sub-row">
            <p className="lp-sub">Periode {periodeLabel}</p>
            <span className="lp-sync-pill">
              <span className="lp-sync-dot" />
              Terintegrasi data pelanggan &amp; transaksi Admin
            </span>
          </div>
        </div>

        <div className="lp-head-actions">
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

      {/* 3 KPI Cards */}
      <div className="lp-kpi-grid-3">
        <div className="lp-kpi-card is-hero">
          <div className="lp-kpi-top">
            <span className="lp-kpi-label">Pelanggan bertransaksi</span>
            <span className="lp-kpi-icon is-hero" aria-hidden="true">
              ↗
            </span>
          </div>
          <div className="lp-kpi-value">{ringkasan.jumlahPelanggan}</div>
          <div className="lp-kpi-sub">
            Total {ringkasan.totalTransaksiKeseluruhan} transaksi pada periode ini
          </div>
        </div>

        <div className="lp-kpi-card">
          <div className="lp-kpi-top">
            <span className="lp-kpi-label">Paling sering bertransaksi</span>
            <span className="lp-kpi-icon is-ok" aria-hidden="true">
              ▣
            </span>
          </div>
          <div className="lp-kpi-value">{ringkasan.pelangganTeraktifNama}</div>
          <div className="lp-kpi-sub">
            {ringkasan.pelangganTeraktifTransaksi > 0
              ? `${ringkasan.pelangganTeraktifTransaksi} transaksi`
              : "Belum ada transaksi pada periode ini"}
          </div>
        </div>

        <div className="lp-kpi-card">
          <div className="lp-kpi-top">
            <span className="lp-kpi-label">Total nilai transaksi</span>
            <span className="lp-kpi-icon is-wn" aria-hidden="true">
              ◔
            </span>
          </div>
          <div className="lp-kpi-value">{formatRupiah(ringkasan.totalNilaiKeseluruhan)}</div>
          <div className="lp-kpi-sub">
            Sewa {formatRupiah(ringkasan.totalNilaiSewa)} · Jual{" "}
            {formatRupiah(ringkasan.totalNilaiJual)}
          </div>
        </div>
      </div>

      {/* Main Filter & Ranking Table Card */}
      <section className="lp-card" aria-label="Daftar peringkat pelanggan">
        <div className="lp-detail-toolbar">
          <div className="lp-detail-filters">
            <PeriodeFilter
              value={periode}
              onChange={(next) => {
                setPeriode(next);
                setPage(1);
              }}
            />

            <input
              type="search"
              className="lp-search lp-search-wide"
              placeholder="Cari pelanggan"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              aria-label="Cari nama, kode, atau nomor telepon pelanggan"
            />

            <select
              className="lp-select"
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value as SortLaporanPelanggan);
                setPage(1);
              }}
              aria-label="Urutkan daftar pelanggan"
            >
              <option value="transaksi">Urutkan: jumlah transaksi</option>
              <option value="nilai">Urutkan: total nilai transaksi</option>
              <option value="sewa">Urutkan: sewa terbanyak</option>
              <option value="jual">Urutkan: jual terbanyak</option>
              <option value="nama">Urutkan: nama pelanggan (A–Z)</option>
            </select>
          </div>

          {query.trim() !== "" && (
            <button
              type="button"
              className="btn sm"
              onClick={() => {
                setQuery("");
                setPage(1);
              }}
            >
              Reset filter
            </button>
          )}
        </div>

        {ringkasan.barisPelanggan.length === 0 ? (
          <div className="lp-empty">
            <h3>Belum ada pelanggan bertransaksi pada periode ini</h3>
            <p>Ubah periode Harian/Bulanan atau hapus kata kunci pencarian untuk melihat data lain.</p>
          </div>
        ) : (
          <>
            <div className="lp-table-wrap">
              <table className="lp-table">
                <thead>
                  <tr>
                    <th className="lp-rank-col">#</th>
                    <th>PELANGGAN</th>
                    <th className="lp-num">SEWA</th>
                    <th className="lp-num">JUAL</th>
                    <th className="lp-num">TOTAL TRANSAKSI</th>
                    <th className="lp-num">TOTAL NILAI</th>
                    <th aria-label="Detail" />
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((row, idx) => (
                    <tr key={row.key}>
                      <td className="lp-rank-col">{startIdx + idx + 1}</td>
                      <td>
                        <div className="lp-ket-main">{row.nama}</div>
                        <div className="lp-ket-sub">
                          {row.kodePelanggan ? `${row.kodePelanggan} · ` : ""}
                          {row.telepon}
                        </div>
                      </td>
                      <td className="lp-num">{row.jumlahSewa}</td>
                      <td className="lp-num">{row.jumlahJual}</td>
                      <td className="lp-num">{row.totalTransaksi}</td>
                      <td className="lp-num">{formatRupiah(row.totalNilai)}</td>
                      <td className="lp-num">
                        {row.pelangganId ? (
                          <Link href={`/owner/pelanggan/${row.pelangganId}`} className="btn sm">
                            Detail
                          </Link>
                        ) : (
                          <button
                            type="button"
                            className="btn sm"
                            onClick={() => setWalkInModalRow(row)}
                          >
                            Detail
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="lp-table-foot">
              <div className="lp-foot-totals">
                <span>
                  Menampilkan {startIdx + 1}–{startIdx + pageRows.length} dari{" "}
                  {ringkasan.barisPelanggan.length} pelanggan
                </span>
                <span>
                  Total transaksi: <strong>{ringkasan.totalTransaksiKeseluruhan}</strong>
                </span>
                <span>
                  Total nilai: <strong>{formatRupiah(ringkasan.totalNilaiKeseluruhan)}</strong>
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
      </section>

      {walkInModalRow && (
        <WalkInDetailModal
          key={walkInModalRow.key}
          row={walkInModalRow}
          periodeLabel={periodeLabel}
          onClose={() => setWalkInModalRow(null)}
        />
      )}

      <CetakLaporanModal
        isOpen={cetakOpen}
        judulLaporan="Laporan Pelanggan"
        periodeLabel={periodeLabel}
        previewStats={[
          { label: "Pelanggan", value: String(ringkasan.jumlahPelanggan) },
          { label: "Teraktif", value: ringkasan.pelangganTeraktifNama },
          { label: "Total Nilai", value: formatRupiah(ringkasan.totalNilaiKeseluruhan) },
        ]}
        previewRows={ringkasan.barisPelanggan.slice(0, 3).map((r) => ({
          left: `${r.nama} (${r.totalTransaksi}x)`,
          right: formatRupiah(r.totalNilai),
        }))}
        jumlahBaris={ringkasan.barisPelanggan.length}
        onClose={() => setCetakOpen(false)}
        onPrinted={(msg) => setFeedback(msg)}
      />

      <UnduhLaporanModal
        isOpen={unduhOpen}
        modalTitle="Unduh Laporan Pelanggan"
        slugPrefix="laporan-pelanggan"
        periodeValue={activePeriodeValue}
        periodeLabel={periodeLabel}
        rowCount={ringkasan.barisPelanggan.length}
        buildCsv={() => buildPelangganCsv(ringkasan.barisPelanggan)}
        buildExcel={(inc) => buildPelangganExcelHtml(ringkasan, periodeLabel, inc)}
        onClose={() => setUnduhOpen(false)}
        onDownloaded={(msg) => setFeedback(msg)}
      />
    </div>
  );
}

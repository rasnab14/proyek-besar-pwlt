"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMemo, useState, useSyncExternalStore } from "react";
import CetakLaporanModal from "./CetakLaporanModal";
import {
  clampPeriodeValue,
  formatPeriodeLabel,
  getDefaultLaporanBulan,
  getDefaultLaporanTanggal,
} from "./keuanganEngine";
import PeriodeFilter from "./PeriodeFilter";
import {
  buildLaporanStok,
  buildStokCsv,
  buildStokExcelHtml,
  getStokSourcesServerSnapshot,
  getStokSourcesSnapshot,
  subscribeStokSources,
} from "./stokEngine";
import { FilterStatusStokLaporan, PeriodeMode, PeriodeState } from "./types";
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

export default function DetailLaporanStokContent() {
  const searchParams = useSearchParams();
  const sources = useSyncExternalStore(
    subscribeStokSources,
    getStokSourcesSnapshot,
    getStokSourcesServerSnapshot
  );

  const [periode, setPeriode] = useState<PeriodeState>(() =>
    parseInitialPeriode(searchParams.get("mode"), searchParams.get("periode"))
  );
  const [filterKategori, setFilterKategori] = useState("semua");
  const [filterStatus, setFilterStatus] = useState<FilterStatusStokLaporan>("semua");
  const [query, setQuery] = useState("");
  const [activeTab, setActiveTab] = useState<"variasi" | "pergerakan">("variasi");
  const [page, setPage] = useState(1);

  const [cetakOpen, setCetakOpen] = useState(false);
  const [unduhOpen, setUnduhOpen] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const activePeriodeValue = periode.mode === "harian" ? periode.tanggal : periode.bulan;
  const periodeLabel = formatPeriodeLabel(periode.mode, activePeriodeValue);

  const ringkasan = useMemo(
    () =>
      buildLaporanStok(sources, periode, {
        query,
        kategori: filterKategori,
        status: filterStatus,
      }),
    [sources, periode, query, filterKategori, filterStatus]
  );

  const activeRowsCount =
    activeTab === "variasi"
      ? ringkasan.detailBarang.length
      : ringkasan.pergerakanStok.length;
  const totalPages = Math.max(1, Math.ceil(activeRowsCount / ITEMS_PER_PAGE));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * ITEMS_PER_PAGE;

  const pageVariasi = ringkasan.detailBarang.slice(startIdx, startIdx + ITEMS_PER_PAGE);
  const pagePergerakan = ringkasan.pergerakanStok.slice(startIdx, startIdx + ITEMS_PER_PAGE);

  const backHref = `/owner/laporan/stok?mode=${periode.mode}&periode=${encodeURIComponent(
    activePeriodeValue
  )}`;

  return (
    <div className="main">
      <div className="lp-head">
        <div className="lp-head-left">
          <span className="lp-breadcrumb">LAPORAN / LAPORAN STOK / DETAIL</span>
          <h1 className="lp-title">Detail Laporan Stok</h1>
          <div className="lp-sub-row">
            <p className="lp-sub">Rincian stok per variasi &amp; log pergerakan · {periodeLabel}</p>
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
              value={filterKategori}
              onChange={(e) => {
                setFilterKategori(e.target.value);
                setPage(1);
              }}
              aria-label="Filter kategori"
            >
              <option value="semua">Semua kategori</option>
              {ringkasan.daftarKategori.map((kat) => (
                <option key={kat} value={kat}>
                  {kat}
                </option>
              ))}
            </select>
            <select
              className="lp-select"
              value={filterStatus}
              onChange={(e) => {
                setFilterStatus(e.target.value as FilterStatusStokLaporan);
                setPage(1);
              }}
              aria-label="Filter status kondisi"
            >
              <option value="semua">Semua status</option>
              <option value="tersedia">Tersedia</option>
              <option value="disewa">Disewa</option>
              <option value="dicuci">Dicuci</option>
              <option value="persiapan">Persiapan</option>
              <option value="rusak">Rusak</option>
              <option value="perawatan">Perawatan</option>
            </select>
            <input
              type="search"
              className="lp-search"
              placeholder="Cari barang atau unit"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              aria-label="Cari barang atau kode unit"
            />
          </div>
        </div>

        <div className="lp-card-head">
          <div className="lp-tab-group" role="tablist" aria-label="Tab detail laporan stok">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "variasi"}
              className={`lp-tab-btn ${activeTab === "variasi" ? "is-active" : ""}`}
              onClick={() => {
                setActiveTab("variasi");
                setPage(1);
              }}
            >
              <span className="lp-dot" />
              Stok Barang &amp; Variasi ({ringkasan.detailBarang.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "pergerakan"}
              className={`lp-tab-btn ${activeTab === "pergerakan" ? "is-active" : ""}`}
              onClick={() => {
                setActiveTab("pergerakan");
                setPage(1);
              }}
            >
              Pergerakan &amp; Kondisi ({ringkasan.pergerakanStok.length})
            </button>
          </div>

          <span className="lp-hint">{activeRowsCount} baris tercatat</span>
        </div>

        {activeRowsCount === 0 ? (
          <div className="lp-empty">
            <h3>Tidak ada data pada filter ini</h3>
            <p>Ubah kategori, status kondisi, atau periode untuk melihat data stok lainnya.</p>
          </div>
        ) : (
          <>
            {activeTab === "variasi" ? (
              <div className="lp-table-wrap">
                <table className="lp-table">
                  <thead>
                    <tr>
                      <th>KODE</th>
                      <th>NAMA BARANG</th>
                      <th>KATEGORI</th>
                      <th>JENIS</th>
                      <th>VARIASI</th>
                      <th className="lp-num">TOTAL STOK</th>
                      <th>STATUS</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pageVariasi.map((row) => (
                      <tr key={row.id}>
                        <td>
                          <Link
                            href={`/owner/barang/${encodeURIComponent(row.kodeBarang)}`}
                            className="lp-kode-link"
                          >
                            {row.kodeBarang}
                          </Link>
                        </td>
                        <td>
                          <span className="lp-ket-main">{row.namaBarang}</span>
                        </td>
                        <td>{row.kategori}</td>
                        <td>{row.jenis === "sewa" ? "Sewa" : "Jual"}</td>
                        <td>{row.variasiNama}</td>
                        <td className="lp-num">
                          {row.totalStok} {row.satuan}
                        </td>
                        <td>
                          <span
                            className={`lp-pill ${
                              row.statusRingkas === "Habis"
                                ? "lp-pill-belum-bayar"
                                : row.statusRingkas === "Menipis"
                                  ? "lp-pill-tambahan"
                                  : row.kondisiUtama === "disewa"
                                    ? "lp-pill-sewa"
                                    : "lp-pill-lunas"
                            }`}
                          >
                            <span className="lp-pill-dot" />
                            {row.statusRingkas}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="lp-table-wrap">
                <table className="lp-table">
                  <thead>
                    <tr>
                      <th>WAKTU</th>
                      <th>BARANG / UNIT</th>
                      <th>TIPE</th>
                      <th>PERUBAHAN</th>
                      <th>OLEH</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pagePergerakan.map((mov) => (
                      <tr key={mov.id}>
                        <td>{mov.waktuDisplay}</td>
                        <td>
                          <span className="lp-ket-main">{mov.barangUnit}</span>
                        </td>
                        <td>
                          <span
                            className={`lp-pill ${
                              mov.tipe === "kondisi"
                                ? "lp-pill-tambahan"
                                : mov.tipe === "penyesuaian"
                                  ? "lp-pill-sewa"
                                  : "lp-pill-jual"
                            }`}
                          >
                            <span className="lp-pill-dot" />
                            {mov.tipe === "kondisi"
                              ? "Ubah kondisi"
                              : mov.tipe === "penyesuaian"
                                ? "Penyesuaian"
                                : "Transaksi"}
                          </span>
                        </td>
                        <td>{mov.perubahan}</td>
                        <td>{mov.oleh}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="lp-table-foot">
              <div className="lp-foot-totals">
                <span>
                  Menampilkan {startIdx + 1}–
                  {startIdx + (activeTab === "variasi" ? pageVariasi.length : pagePergerakan.length)}{" "}
                  dari {activeRowsCount} baris
                </span>
                <span>
                  Barang Sewa: <strong>{ringkasan.totalKeseluruhanUnitSewa} unit</strong>
                </span>
                <span>
                  Barang Jual: <strong>{ringkasan.totalKeseluruhanPcsJual} pcs</strong>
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
        judulLaporan="Detail Laporan Stok"
        periodeLabel={periodeLabel}
        previewStats={[
          { label: "Tersedia", value: `${ringkasan.kondisi.tersedia} unit` },
          { label: "Disewa", value: `${ringkasan.kondisi.disewa} unit` },
          { label: "Barang Jual", value: `${ringkasan.totalKeseluruhanPcsJual} pcs` },
        ]}
        previewRows={ringkasan.detailBarang.slice(0, 3).map((r) => ({
          left: `${r.namaBarang} · ${r.variasiNama}`,
          right: `${r.totalStok} ${r.satuan}`,
        }))}
        jumlahBaris={ringkasan.detailBarang.length}
        onClose={() => setCetakOpen(false)}
        onPrinted={(msg) => setFeedback(msg)}
      />

      <UnduhLaporanModal
        isOpen={unduhOpen}
        modalTitle="Unduh Detail Laporan Stok"
        slugPrefix="detail-laporan-stok"
        periodeValue={activePeriodeValue}
        periodeLabel={periodeLabel}
        rowCount={ringkasan.detailBarang.length}
        buildCsv={() => buildStokCsv(ringkasan.detailBarang)}
        buildExcel={(inc) => buildStokExcelHtml(ringkasan, periodeLabel, inc)}
        onClose={() => setUnduhOpen(false)}
        onDownloaded={(msg) => setFeedback(msg)}
      />
    </div>
  );
}

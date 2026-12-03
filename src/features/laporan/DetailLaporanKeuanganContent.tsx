"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMemo, useState, useSyncExternalStore } from "react";
import CetakLaporanModal from "./CetakLaporanModal";
import {
  buildLaporanKeuangan,
  clampPeriodeValue,
  formatPeriodeLabel,
  formatRupiah,
  getDefaultLaporanBulan,
  getDefaultLaporanTanggal,
  getKeuanganSourcesServerSnapshot,
  getKeuanganSourcesSnapshot,
  subscribeKeuanganSources,
} from "./keuanganEngine";
import PeriodeFilter from "./PeriodeFilter";
import { JenisBarisKeuangan, PeriodeMode, PeriodeState } from "./types";
import UnduhLaporanModal from "./UnduhLaporanModal";
import "./laporan.css";

const ITEMS_PER_PAGE = 8;

const JENIS_LABEL: Record<JenisBarisKeuangan, { text: string; pillClass: string }> = {
  jual: { text: "Jual", pillClass: "lp-pill-jual" },
  sewa: { text: "Sewa", pillClass: "lp-pill-sewa" },
  tambahan: { text: "Tambahan", pillClass: "lp-pill-tambahan" },
  pengeluaran: { text: "Pengeluaran", pillClass: "lp-pill-pengeluaran" },
};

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

export default function DetailLaporanKeuanganContent() {
  const searchParams = useSearchParams();
  const sources = useSyncExternalStore(
    subscribeKeuanganSources,
    getKeuanganSourcesSnapshot,
    getKeuanganSourcesServerSnapshot
  );

  const [periode, setPeriode] = useState<PeriodeState>(() =>
    parseInitialPeriode(searchParams.get("mode"), searchParams.get("periode"))
  );
  const [filterJenis, setFilterJenis] = useState<"semua" | JenisBarisKeuangan>("semua");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);

  const [cetakOpen, setCetakOpen] = useState(false);
  const [unduhOpen, setUnduhOpen] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const activePeriodeValue = periode.mode === "harian" ? periode.tanggal : periode.bulan;
  const periodeLabel = formatPeriodeLabel(periode.mode, activePeriodeValue);

  const ringkasan = useMemo(
    () => buildLaporanKeuangan(sources, periode),
    [sources, periode]
  );

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ringkasan.barisDetail.filter((row) => {
      if (filterJenis !== "semua" && row.jenis !== filterJenis) return false;
      if (q) {
        const matchKode = row.kode.toLowerCase().includes(q);
        const matchKet = row.keterangan.toLowerCase().includes(q);
        const matchSub = (row.subKeterangan || "").toLowerCase().includes(q);
        if (!matchKode && !matchKet && !matchSub) return false;
      }
      return true;
    });
  }, [ringkasan.barisDetail, filterJenis, query]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / ITEMS_PER_PAGE));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * ITEMS_PER_PAGE;
  const pageRows = filteredRows.slice(startIdx, startIdx + ITEMS_PER_PAGE);

  const filteredTotals = useMemo(() => {
    return filteredRows.reduce(
      (acc, r) => ({
        tagihan: acc.tagihan + r.tagihan,
        diterima: acc.diterima + r.diterima,
        keluar: acc.keluar + r.keluar,
      }),
      { tagihan: 0, diterima: 0, keluar: 0 }
    );
  }, [filteredRows]);

  const backHref = `/owner/laporan/keuangan?mode=${periode.mode}&periode=${encodeURIComponent(
    activePeriodeValue
  )}`;

  return (
    <div className="main">
      <div className="lp-head">
        <div className="lp-head-left">
          <span className="lp-breadcrumb">LAPORAN / LAPORAN KEUANGAN / DETAIL</span>
          <h1 className="lp-title">Detail Laporan Keuangan</h1>
          <div className="lp-sub-row">
            <p className="lp-sub">Rincian transaksi pembentuk angka · {periodeLabel}</p>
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
              value={filterJenis}
              onChange={(e) => {
                setFilterJenis(e.target.value as "semua" | JenisBarisKeuangan);
                setPage(1);
              }}
              aria-label="Filter jenis transaksi"
            >
              <option value="semua">Semua jenis</option>
              <option value="jual">Jual</option>
              <option value="sewa">Sewa</option>
              <option value="tambahan">Tambahan</option>
              <option value="pengeluaran">Pengeluaran</option>
            </select>
            <input
              type="search"
              className="lp-search"
              placeholder="Cari kode atau keterangan"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              aria-label="Cari kode atau keterangan"
            />
          </div>

          <span className="lp-hint">{filteredRows.length} baris tercatat</span>
        </div>

        {filteredRows.length === 0 ? (
          <div className="lp-empty">
            <h3>Tidak ada rincian transaksi pada filter ini</h3>
            <p>Ubah periode Harian/Bulanan atau jenis transaksi untuk melihat entri keuangan lainnya.</p>
          </div>
        ) : (
          <>
            <div className="lp-table-wrap">
              <table className="lp-table">
                <thead>
                  <tr>
                    <th>TANGGAL</th>
                    <th>KODE</th>
                    <th>JENIS</th>
                    <th>KETERANGAN</th>
                    <th className="lp-num">TAGIHAN</th>
                    <th className="lp-num">DITERIMA</th>
                    <th className="lp-num">KELUAR</th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((row) => {
                    const badge = JENIS_LABEL[row.jenis];
                    return (
                      <tr key={row.id}>
                        <td>{row.tanggalDisplay}</td>
                        <td>
                          {row.kode !== "—" && row.href ? (
                            <Link href={row.href} className="lp-kode-link">
                              {row.kode}
                            </Link>
                          ) : (
                            <span>—</span>
                          )}
                        </td>
                        <td>
                          <span className={`lp-pill ${badge.pillClass}`}>
                            <span className="lp-pill-dot" />
                            {badge.text}
                          </span>
                        </td>
                        <td>
                          <div className="lp-ket-main">{row.keterangan}</div>
                          {row.subKeterangan && (
                            <div className="lp-ket-sub">{row.subKeterangan}</div>
                          )}
                        </td>
                        <td className="lp-num">
                          {row.tagihan > 0 ? formatRupiah(row.tagihan) : "—"}
                        </td>
                        <td className="lp-num">
                          {row.diterima > 0 ? formatRupiah(row.diterima) : "—"}
                        </td>
                        <td className="lp-num">
                          {row.keluar > 0 ? formatRupiah(row.keluar) : "—"}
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
                  Menampilkan {startIdx + 1}–{startIdx + pageRows.length} dari {filteredRows.length}{" "}
                  baris
                </span>
                <span>
                  Tagihan: <strong>{formatRupiah(filteredTotals.tagihan)}</strong>
                </span>
                <span>
                  Diterima: <strong>{formatRupiah(filteredTotals.diterima)}</strong>
                </span>
                <span>
                  Keluar: <strong>{formatRupiah(filteredTotals.keluar)}</strong>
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
        judulLaporan="Detail Laporan Keuangan"
        periodeLabel={periodeLabel}
        ringkasan={ringkasan}
        jumlahBaris={filteredRows.length}
        onClose={() => setCetakOpen(false)}
        onPrinted={(msg) => setFeedback(msg)}
      />

      <UnduhLaporanModal
        isOpen={unduhOpen}
        slugPrefix="detail-laporan-keuangan"
        periodeValue={activePeriodeValue}
        periodeLabel={periodeLabel}
        ringkasan={ringkasan}
        rows={filteredRows}
        onClose={() => setUnduhOpen(false)}
        onDownloaded={(msg) => setFeedback(msg)}
      />
    </div>
  );
}

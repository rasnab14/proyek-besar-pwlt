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
import { PeriodeMode, PeriodeState } from "./types";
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

export default function LaporanKeuanganContent() {
  const searchParams = useSearchParams();
  const sources = useSyncExternalStore(
    subscribeKeuanganSources,
    getKeuanganSourcesSnapshot,
    getKeuanganSourcesServerSnapshot
  );

  const [periode, setPeriode] = useState<PeriodeState>(() =>
    parseInitialPeriode(searchParams.get("mode"), searchParams.get("periode"))
  );
  const [cetakOpen, setCetakOpen] = useState(false);
  const [unduhOpen, setUnduhOpen] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const activePeriodeValue = periode.mode === "harian" ? periode.tanggal : periode.bulan;
  const periodeLabel = formatPeriodeLabel(periode.mode, activePeriodeValue);

  const ringkasan = useMemo(
    () => buildLaporanKeuangan(sources, periode),
    [sources, periode]
  );

  const detailHref = `/owner/laporan/detail?mode=${periode.mode}&periode=${encodeURIComponent(
    activePeriodeValue
  )}`;

  return (
    <div className="main">
      <div className="lp-head">
        <div className="lp-head-left">
          <span className="lp-breadcrumb">OWNER / LAPORAN / LAPORAN KEUANGAN</span>
          <h1 className="lp-title">Laporan Keuangan</h1>
          <div className="lp-sub-row">
            <p className="lp-sub">Periode {periodeLabel}</p>
            <span className="lp-sync-pill" title="Angka dihitung otomatis dari data operasional Admin">
              <span className="lp-sync-dot" />
              Terintegrasi data Admin ({ringkasan.barisDetail.length} entri)
            </span>
          </div>
        </div>

        <div className="lp-head-actions">
          <PeriodeFilter value={periode} onChange={setPeriode} />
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

      {/* 4 KPI Cards */}
      <div className="lp-kpi-grid">
        <div className="lp-kpi-card is-hero">
          <div className="lp-kpi-top">
            <span className="lp-kpi-label">Pembayaran diterima</span>
            <span className="lp-kpi-icon is-hero" aria-hidden="true">
              ↗
            </span>
          </div>
          <div className="lp-kpi-value">{formatRupiah(ringkasan.totalPembayaranDiterima)}</div>
          <div className="lp-kpi-sub">
            Sewa &amp; jual {formatRupiah(ringkasan.diterimaSewaJual)} · Tambahan{" "}
            {formatRupiah(ringkasan.totalPenerimaanTambahan)}
          </div>
        </div>

        <div className="lp-kpi-card">
          <div className="lp-kpi-top">
            <span className="lp-kpi-label">Pengeluaran</span>
            <span className="lp-kpi-icon is-ok" aria-hidden="true">
              ▣
            </span>
          </div>
          <div className="lp-kpi-value">{formatRupiah(ringkasan.totalPengeluaran)}</div>
          <div className="lp-kpi-sub">
            {ringkasan.pengeluaranBelumDibayar > 0
              ? `Termasuk belum dibayar ${formatRupiah(ringkasan.pengeluaranBelumDibayar)}`
              : "Seluruhnya sudah dibayar"}
          </div>
        </div>

        <div className="lp-kpi-card">
          <div className="lp-kpi-top">
            <span className="lp-kpi-label">Selisih (diterima − keluar)</span>
            <span className="lp-kpi-icon is-wn" aria-hidden="true">
              ◔
            </span>
          </div>
          <div className={`lp-kpi-value ${ringkasan.selisih < 0 ? "is-negative" : ""}`}>
            {formatRupiah(ringkasan.selisih)}
          </div>
          <div className="lp-kpi-sub">
            {ringkasan.selisih >= 0 ? "Surplus kas periode berjalan" : "Defisit kas periode berjalan"}
          </div>
        </div>

        <div className="lp-kpi-card">
          <div className="lp-kpi-top">
            <span className="lp-kpi-label">Belum diterima</span>
            <span className="lp-kpi-icon is-in" aria-hidden="true">
              ▤
            </span>
          </div>
          <div className="lp-kpi-value">{formatRupiah(ringkasan.belumDiterima)}</div>
          <div className="lp-kpi-sub">
            {ringkasan.jumlahBelumLunas > 0
              ? `${ringkasan.jumlahBelumLunas} transaksi sewa/booking belum lunas`
              : "Seluruh tagihan periode ini sudah lunas"}
          </div>
        </div>
      </div>

      {/* Breakdown 2 Columns */}
      <div className="lp-breakdown-grid">
        <section className="lp-panel" aria-labelledby="lp-pendapatan-heading">
          <h2 id="lp-pendapatan-heading" className="lp-panel-title">
            Pendapatan
          </h2>
          <div className="lp-line-list">
            <div className="lp-line-row">
              <span>Tagihan transaksi penyewaan</span>
              <span className="lp-line-val">{formatRupiah(ringkasan.tagihanSewa)}</span>
            </div>
            <div className="lp-line-row">
              <span>Tagihan transaksi penjualan</span>
              <span className="lp-line-val">{formatRupiah(ringkasan.tagihanJual)}</span>
            </div>
            <div className="lp-line-row">
              <span>Total tagihan</span>
              <span className="lp-line-val">{formatRupiah(ringkasan.totalTagihan)}</span>
            </div>
            <div className="lp-line-row">
              <span>Dikurangi belum diterima</span>
              <span className="lp-line-val is-minus">
                {ringkasan.belumDiterima > 0
                  ? `- ${formatRupiah(ringkasan.belumDiterima)}`
                  : formatRupiah(0)}
              </span>
            </div>
            <div className="lp-line-row is-total">
              <span>Pembayaran diterima (sewa &amp; jual)</span>
              <span className="lp-line-val">{formatRupiah(ringkasan.diterimaSewaJual)}</span>
            </div>
          </div>
        </section>

        <section className="lp-panel" aria-labelledby="lp-tambahan-heading">
          <h2 id="lp-tambahan-heading" className="lp-panel-title">
            Penerimaan tambahan (terpisah dari pendapatan sewa)
          </h2>
          <div className="lp-line-list">
            <div className="lp-line-row">
              <span>Denda keterlambatan</span>
              <span className="lp-line-val">{formatRupiah(ringkasan.dendaKeterlambatan)}</span>
            </div>
            <div className="lp-line-row">
              <span>Biaya kerusakan</span>
              <span className="lp-line-val">{formatRupiah(ringkasan.biayaKerusakan)}</span>
            </div>
            <div className="lp-line-row">
              <span>Biaya kehilangan</span>
              <span className="lp-line-val">{formatRupiah(ringkasan.biayaKehilangan)}</span>
            </div>
            <div className="lp-line-row">
              <span>DP hangus (booking batal)</span>
              <span className="lp-line-val">{formatRupiah(ringkasan.dpHangus)}</span>
            </div>
            <div className="lp-line-row is-total">
              <span>Total penerimaan tambahan</span>
              <span className="lp-line-val">{formatRupiah(ringkasan.totalPenerimaanTambahan)}</span>
            </div>
          </div>
        </section>
      </div>

      {/* Pengeluaran Per Kategori */}
      <section className="lp-card" aria-labelledby="lp-kat-heading">
        <div className="lp-card-head">
          <h2 id="lp-kat-heading" className="lp-dot-title">
            <span className="lp-dot" />
            Pengeluaran per kategori
          </h2>
          <Link href="/owner/pengeluaran" className="btn sm">
            Kelola pengeluaran
          </Link>
        </div>

        {ringkasan.pengeluaranPerKategori.length === 0 ? (
          <div className="lp-empty">
            <h3>Belum ada pengeluaran pada periode ini</h3>
            <p>Catatan pengeluaran yang ditambahkan Admin atau Owner akan otomatis muncul di sini.</p>
          </div>
        ) : (
          <div className="lp-table-wrap">
            <table className="lp-table">
              <thead>
                <tr>
                  <th>KATEGORI</th>
                  <th className="lp-num">NOMINAL</th>
                  <th>PROPORSI</th>
                </tr>
              </thead>
              <tbody>
                {ringkasan.pengeluaranPerKategori.map((item) => (
                  <tr key={item.kategori}>
                    <td>
                      <span className="lp-ket-main">{item.kategori}</span>
                      <div className="lp-ket-sub">{item.jumlahTransaksi} transaksi pengeluaran</div>
                    </td>
                    <td className="lp-num">{formatRupiah(item.nominal)}</td>
                    <td>
                      <div className="lp-prop-wrap">
                        <div className="lp-prop-track" aria-hidden="true">
                          <div
                            className="lp-prop-fill"
                            style={{ width: `${Math.max(4, item.proporsiPersen)}%` }}
                          />
                        </div>
                        <span className="lp-prop-pct">{item.proporsiPersen}%</span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <CetakLaporanModal
        isOpen={cetakOpen}
        judulLaporan="Laporan Keuangan"
        periodeLabel={periodeLabel}
        ringkasan={ringkasan}
        jumlahBaris={ringkasan.barisDetail.length}
        onClose={() => setCetakOpen(false)}
        onPrinted={(msg) => setFeedback(msg)}
      />

      <UnduhLaporanModal
        isOpen={unduhOpen}
        slugPrefix="laporan-keuangan"
        periodeValue={activePeriodeValue}
        periodeLabel={periodeLabel}
        ringkasan={ringkasan}
        rows={ringkasan.barisDetail}
        onClose={() => setUnduhOpen(false)}
        onDownloaded={(msg) => setFeedback(msg)}
      />
    </div>
  );
}

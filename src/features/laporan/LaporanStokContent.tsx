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
import { FilterStatusStokLaporan, KondisiStokLaporan, PeriodeMode, PeriodeState } from "./types";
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

const KONDISI_CARDS: {
  kode: KondisiStokLaporan;
  label: string;
  accentClass: string;
}[] = [
  { kode: "tersedia", label: "Tersedia", accentClass: "is-ok" },
  { kode: "disewa", label: "Disewa", accentClass: "is-in" },
  { kode: "dicuci", label: "Dicuci", accentClass: "is-nu" },
  { kode: "persiapan", label: "Persiapan", accentClass: "is-wn" },
  { kode: "rusak", label: "Rusak", accentClass: "is-er" },
  { kode: "perawatan", label: "Perawatan", accentClass: "is-dk" },
];

export default function LaporanStokContent() {
  const searchParams = useSearchParams();
  const sources = useSyncExternalStore(
    subscribeStokSources,
    getStokSourcesSnapshot,
    getStokSourcesServerSnapshot
  );

  const [periode, setPeriode] = useState<PeriodeState>(() =>
    parseInitialPeriode(searchParams.get("mode"), searchParams.get("periode"))
  );
  const [query, setQuery] = useState("");
  const [filterKategori, setFilterKategori] = useState("semua");
  const [filterStatus, setFilterStatus] = useState<FilterStatusStokLaporan>("semua");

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

  const detailHref = `/owner/laporan/detail?jenis=stok&mode=${periode.mode}&periode=${encodeURIComponent(
    activePeriodeValue
  )}`;

  const hasFilter = query.trim() !== "" || filterKategori !== "semua" || filterStatus !== "semua";

  return (
    <div className="main">
      <div className="lp-head">
        <div className="lp-head-left">
          <span className="lp-breadcrumb">OWNER / LAPORAN / LAPORAN STOK</span>
          <h1 className="lp-title">Laporan Stok</h1>
          <div className="lp-sub-row">
            <p className="lp-sub">Periode {periodeLabel}</p>
            <span className="lp-sync-pill">
              <span className="lp-sync-dot" />
              Total inventaris: {ringkasan.totalKeseluruhanUnitSewa} unit sewa ·{" "}
              {ringkasan.totalKeseluruhanPcsJual} pcs jual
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

      {/* Filter Card */}
      <div className="lp-filter-card">
        <PeriodeFilter value={periode} onChange={setPeriode} />

        <input
          type="search"
          className="lp-search lp-search-wide"
          placeholder="Nama barang"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Cari nama barang atau kode unit"
        />

        <select
          className="lp-select"
          value={filterKategori}
          onChange={(e) => setFilterKategori(e.target.value)}
          aria-label="Filter kategori barang"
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
          onChange={(e) => setFilterStatus(e.target.value as FilterStatusStokLaporan)}
          aria-label="Filter status operasional barang"
        >
          <option value="semua">Semua status</option>
          {KONDISI_CARDS.map((c) => (
            <option key={c.kode} value={c.kode}>
              {c.label}
            </option>
          ))}
        </select>

        {hasFilter && (
          <button
            type="button"
            className="btn sm"
            onClick={() => {
              setQuery("");
              setFilterKategori("semua");
              setFilterStatus("semua");
            }}
          >
            Reset filter
          </button>
        )}
      </div>

      {/* 6 Condition Strip */}
      <div className="lp-kpi-grid-6" role="group" aria-label="Ringkasan 6 kondisi unit">
        {KONDISI_CARDS.map((card) => {
          const isSelected = filterStatus === card.kode;
          return (
            <button
              key={card.kode}
              type="button"
              className={`lp-cond-card ${card.accentClass} ${isSelected ? "is-selected" : ""}`}
              onClick={() => setFilterStatus(isSelected ? "semua" : card.kode)}
              title={`Klik untuk menyaring status ${card.label}`}
            >
              <span className="lp-cond-label">{card.label}</span>
              <strong className="lp-cond-val">{ringkasan.kondisi[card.kode]}</strong>
            </button>
          );
        })}
      </div>

      {/* 2-Column Mid Section */}
      <div className="lp-breakdown-grid">
        <section className="lp-card" aria-labelledby="lp-kat-stok-heading">
          <div className="lp-card-head">
            <h2 id="lp-kat-stok-heading" className="lp-dot-title">
              <span className="lp-dot" />
              Stok per kategori dan jenis
            </h2>
            <Link href="/owner/stok" className="btn sm">
              Kelola stok
            </Link>
          </div>

          {ringkasan.stokPerKategoriJenis.length === 0 ? (
            <div className="lp-empty">
              <h3>Tidak ada stok pada filter ini</h3>
              <p>Ubah kategori atau kata kunci pencarian untuk melihat ringkasan stok.</p>
            </div>
          ) : (
            <div className="lp-table-wrap">
              <table className="lp-table lp-table-compact">
                <thead>
                  <tr>
                    <th>KATEGORI</th>
                    <th>JENIS</th>
                    <th className="lp-num">TOTAL</th>
                  </tr>
                </thead>
                <tbody>
                  {ringkasan.stokPerKategoriJenis.map((item) => (
                    <tr key={`${item.kategori}-${item.jenis}`}>
                      <td>
                        <span className="lp-ket-main">{item.kategori}</span>
                        <div className="lp-ket-sub">{item.jumlahBarang} produk terdaftar</div>
                      </td>
                      <td>{item.jenis === "sewa" ? "Sewa" : "Jual"}</td>
                      <td className="lp-num">
                        {item.total} {item.satuan}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="lp-card" aria-labelledby="lp-alokasi-heading">
          <div className="lp-card-head">
            <h2 id="lp-alokasi-heading" className="lp-dot-title">
              <span className="lp-dot" />
              Dialokasikan booking / belum dikembalikan
            </h2>
            <span className="lp-hint">{ringkasan.alokasiBookingSewa.length} barang</span>
          </div>

          {ringkasan.alokasiBookingSewa.length === 0 ? (
            <div className="lp-empty">
              <h3>Tidak ada alokasi booking maupun unit di pelanggan</h3>
              <p>Unit yang dikunci booking Selesai atau sedang disewa akan tampil otomatis di sini.</p>
            </div>
          ) : (
            <div className="lp-table-wrap">
              <table className="lp-table lp-table-compact">
                <thead>
                  <tr>
                    <th>BARANG</th>
                    <th className="lp-num">DIBOOKING</th>
                    <th className="lp-num">DI PELANGGAN</th>
                  </tr>
                </thead>
                <tbody>
                  {ringkasan.alokasiBookingSewa.slice(0, 6).map((item) => (
                    <tr key={item.barang}>
                      <td>
                        <span className="lp-ket-main">{item.barang}</span>
                      </td>
                      <td className="lp-num">{item.dibooking}</td>
                      <td className="lp-num">{item.diPelanggan}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Bottom Card: Pergerakan stok & perubahan kondisi */}
      <section className="lp-card" aria-labelledby="lp-gerak-heading">
        <div className="lp-card-head">
          <h2 id="lp-gerak-heading" className="lp-dot-title">
            <span className="lp-dot" />
            Pergerakan stok &amp; perubahan kondisi
          </h2>
          <Link href="/owner/riwayat" className="btn sm">
            Riwayat lengkap
          </Link>
        </div>

        {ringkasan.pergerakanStok.length === 0 ? (
          <div className="lp-empty">
            <h3>Belum ada pergerakan stok pada periode ini</h3>
            <p>
              Penambahan stok atau perubahan kondisi unit oleh Admin akan otomatis tampil di sini.
            </p>
          </div>
        ) : (
          <div className="lp-table-wrap">
            <table className="lp-table">
              <thead>
                <tr>
                  <th>WAKTU</th>
                  <th>BARANG / UNIT</th>
                  <th>PERUBAHAN</th>
                  <th>OLEH</th>
                </tr>
              </thead>
              <tbody>
                {ringkasan.pergerakanStok.slice(0, 8).map((mov) => (
                  <tr key={mov.id}>
                    <td>{mov.waktuDisplay}</td>
                    <td>
                      <span className="lp-ket-main">{mov.barangUnit}</span>
                    </td>
                    <td>{mov.perubahan}</td>
                    <td>{mov.oleh}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <CetakLaporanModal
        isOpen={cetakOpen}
        judulLaporan="Laporan Stok"
        periodeLabel={periodeLabel}
        previewStats={[
          { label: "Tersedia", value: `${ringkasan.kondisi.tersedia} unit` },
          { label: "Disewa", value: `${ringkasan.kondisi.disewa} unit` },
          { label: "Barang Jual", value: `${ringkasan.totalKeseluruhanPcsJual} pcs` },
        ]}
        previewRows={ringkasan.stokPerKategoriJenis.slice(0, 3).map((k) => ({
          left: `${k.kategori} (${k.jenis === "sewa" ? "Sewa" : "Jual"})`,
          right: `${k.total} ${k.satuan}`,
        }))}
        jumlahBaris={ringkasan.detailBarang.length}
        onClose={() => setCetakOpen(false)}
        onPrinted={(msg) => setFeedback(msg)}
      />

      <UnduhLaporanModal
        isOpen={unduhOpen}
        modalTitle="Unduh Laporan Stok"
        slugPrefix="laporan-stok"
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

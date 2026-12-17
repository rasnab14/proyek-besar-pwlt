// src/features/pengeluaran/PengeluaranPageContent.tsx
"use client";

import React, { useState, useMemo, useEffect, useSyncExternalStore } from "react";
import Link from "next/link";
import { PengeluaranRecord } from "./types";
import {
  ensurePengeluaranHydrated,
  subscribePengeluaran,
  getPengeluaranSnapshot,
  getPengeluaranServerSnapshot,
  subscribeKategoriPengeluaran,
  getKategoriPengeluaranSnapshot,
  getKategoriPengeluaranServerSnapshot,
  toggleStatusBayarPengeluaranAsync,
  deletePengeluaranAsync,
  restorePengeluaranAsync,
} from "./pengeluaranStore";
import { getPengeluaranLampiranSignedUrl } from "./pengeluaranSupabase";
import { KelolaKategoriModal } from "./KelolaKategoriModal";
import {
  getCurrentPermissionsServerSnapshot,
  getCurrentPermissionsSnapshot,
  subscribeCurrentPermissions,
} from "@/features/pengguna/currentPermissionsStore";
import "./pengeluaran.css";

interface PengeluaranPageContentProps {
  role: "admin" | "owner";
}

type PresetKey = "bulan_ini" | "bulan_lalu" | "okt_nov" | "semua" | "custom";

const BULAN_PENDEK = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
];

function formatTanggalPendek(iso: string): string {
  if (!iso || !iso.includes("-")) return iso || "-";
  const [, m, d] = iso.split("-").map(Number);
  if (!m || !d) return iso;
  return `${d} ${BULAN_PENDEK[m - 1] || ""}`;
}

function formatTanggalLengkap(iso: string): string {
  if (!iso || !iso.includes("-")) return iso || "-";
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return `${d} ${BULAN_PENDEK[m - 1] || ""} ${y}`;
}

function getMonthRange(year: number, monthIndex: number): { start: string; end: string } {
  const first = new Date(year, monthIndex, 1);
  const last = new Date(year, monthIndex + 1, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    start: `${first.getFullYear()}-${pad(first.getMonth() + 1)}-${pad(first.getDate())}`,
    end: `${last.getFullYear()}-${pad(last.getMonth() + 1)}-${pad(last.getDate())}`,
  };
}

export function PengeluaranPageContent({ role }: PengeluaranPageContentProps) {
  const pengeluaranList = useSyncExternalStore(
    subscribePengeluaran,
    getPengeluaranSnapshot,
    getPengeluaranServerSnapshot
  );
  const kategoriList = useSyncExternalStore(
    subscribeKategoriPengeluaran,
    getKategoriPengeluaranSnapshot,
    getKategoriPengeluaranServerSnapshot
  );
  const permissions = useSyncExternalStore(
    subscribeCurrentPermissions,
    getCurrentPermissionsSnapshot,
    getCurrentPermissionsServerSnapshot
  );
  const canManageKategori =
    role === "owner" || permissions.matriks.kategori_pengeluaran;

  useEffect(() => {
    void ensurePengeluaranHydrated();
  }, []);

  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [activePreset, setActivePreset] = useState<PresetKey>("semua");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"semua" | "sudah_dibayar" | "belum_dibayar">(
    "semua"
  );
  const [kategoriFilter, setKategoriFilter] = useState<string>("semua");
  const [isKategoriOpen, setIsKategoriOpen] = useState(false);
  const [deletedItem, setDeletedItem] = useState<PengeluaranRecord | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const basePath = role === "owner" ? "/owner/pengeluaran" : "/admin/pengeluaran";
  const formBasePath = `${basePath}/form`;

  const isPeriodInvalid = Boolean(startDate && endDate && endDate < startDate);

  const handleApplyPreset = (preset: PresetKey) => {
    setActivePreset(preset);
    const now = new Date();
    if (preset === "bulan_ini") {
      const r = getMonthRange(now.getFullYear(), now.getMonth());
      setStartDate(r.start);
      setEndDate(r.end);
    } else if (preset === "bulan_lalu") {
      const r = getMonthRange(now.getFullYear(), now.getMonth() - 1);
      setStartDate(r.start);
      setEndDate(r.end);
    } else if (preset === "okt_nov") {
      setStartDate("2026-10-01");
      setEndDate("2026-11-30");
    } else if (preset === "semua") {
      setStartDate("");
      setEndDate("");
    }
  };

  // Filter berdasarkan periode terlebih dahulu untuk KPI & chip jumlah
  const periodRecords = useMemo(() => {
    if (isPeriodInvalid) return [];
    return pengeluaranList.filter((item) => {
      if (startDate && item.tanggal < startDate) return false;
      if (endDate && item.tanggal > endDate) return false;
      return true;
    });
  }, [pengeluaranList, startDate, endDate, isPeriodInvalid]);

  const totalNominal = useMemo(
    () => periodRecords.reduce((acc, r) => acc + r.nominal, 0),
    [periodRecords]
  );

  const totalBelumDibayar = useMemo(
    () =>
      periodRecords
        .filter((r) => r.statusBayar === "belum_dibayar")
        .reduce((acc, r) => acc + r.nominal, 0),
    [periodRecords]
  );

  const paidCount = useMemo(
    () => periodRecords.filter((r) => r.statusBayar === "sudah_dibayar").length,
    [periodRecords]
  );
  const unpaidCount = useMemo(
    () => periodRecords.filter((r) => r.statusBayar === "belum_dibayar").length,
    [periodRecords]
  );

  // Ringkasan Per Kategori pada periode aktif
  const categoryBreakdown = useMemo(() => {
    const totals: Record<string, number> = {};
    periodRecords.forEach((r) => {
      totals[r.kategoriNama] = (totals[r.kategoriNama] || 0) + r.nominal;
    });
    const orderedNames: string[] = [];
    kategoriList.forEach((k) => {
      if (k.aktif || totals[k.nama]) {
        orderedNames.push(k.nama);
      }
    });
    Object.keys(totals).forEach((name) => {
      if (!orderedNames.includes(name)) orderedNames.push(name);
    });
    return orderedNames
      .filter((name) => totals[name] > 0 || kategoriList.some((k) => k.nama === name && k.aktif))
      .map((name) => ({ nama: name, total: totals[name] || 0 }));
  }, [periodRecords, kategoriList]);

  // Daftar kategori untuk chip filter
  const filterCategories = useMemo(() => {
    const names = new Set<string>();
    kategoriList.forEach((k) => {
      if (k.aktif) names.add(k.nama);
    });
    periodRecords.forEach((r) => names.add(r.kategoriNama));
    return Array.from(names);
  }, [kategoriList, periodRecords]);

  // Data tabel setelah status, kategori, dan pencarian diterapkan
  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return periodRecords.filter((r) => {
      if (statusFilter !== "semua" && r.statusBayar !== statusFilter) return false;
      if (kategoriFilter !== "semua" && r.kategoriNama !== kategoriFilter) return false;
      if (q) {
        const matchKet = r.keterangan.toLowerCase().includes(q);
        const matchKat = r.kategoriNama.toLowerCase().includes(q);
        const matchCatatan = (r.catatan || "").toLowerCase().includes(q);
        if (!matchKet && !matchKat && !matchCatatan) return false;
      }
      return true;
    });
  }, [periodRecords, statusFilter, kategoriFilter, searchQuery]);

  const periodLabel = useMemo(() => {
    if (startDate && endDate) {
      return `${formatTanggalLengkap(startDate)} – ${formatTanggalLengkap(endDate)}`;
    }
    if (startDate) return `Mulai ${formatTanggalLengkap(startDate)}`;
    if (endDate) return `Sampai ${formatTanggalLengkap(endDate)}`;
    return "Semua periode";
  }, [startDate, endDate]);

  const handleResetFilters = () => {
    setSearchQuery("");
    setStatusFilter("semua");
    setKategoriFilter("semua");
    handleApplyPreset("semua");
  };

  const handleToggleBayarRow = async (item: PengeluaranRecord) => {
    if (busyId) return;
    setActionError(null);
    setBusyId(item.id);
    try {
      const res = await toggleStatusBayarPengeluaranAsync(item.id, role);
      if (!res.ok) {
        setActionError(res.error || "Gagal mengubah status pembayaran.");
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteRow = async (item: PengeluaranRecord) => {
    if (busyId) return;
    setActionError(null);
    setBusyId(item.id);
    try {
      const res = await deletePengeluaranAsync(item.id);
      if (!res.ok) {
        setActionError(res.error || "Gagal menghapus data pengeluaran.");
        return;
      }
      if (res.deleted) {
        setDeletedItem(res.deleted);
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleUndoDelete = async () => {
    if (!deletedItem) return;
    const itemToRestore = deletedItem;
    setActionError(null);
    const res = await restorePengeluaranAsync(itemToRestore);
    if (!res.ok) {
      setActionError(res.error || "Gagal mengembalikan pengeluaran.");
      return;
    }
    setDeletedItem(null);
  };

  const handleOpenLampiran = async (item: PengeluaranRecord) => {
    if (item.lampiranSignedUrl) {
      window.open(item.lampiranSignedUrl, "_blank", "noopener,noreferrer");
      return;
    }
    if (item.lampiranPath) {
      const signed = await getPengeluaranLampiranSignedUrl(item.lampiranPath);
      if (signed) {
        window.open(signed, "_blank", "noopener,noreferrer");
        return;
      }
    }
    setActionError("Tautan lampiran belum tersedia atau file tidak ditemukan di penyimpanan.");
  };

  return (
    <div className="main">
      <div className="pgl-page">
        {/* Header */}
        <div className="pgl-header">
          <div>
            <span className="pgl-badge">PENGELUARAN</span>
            <h1 className="pgl-title">Pengeluaran</h1>
            <p className="pgl-subtitle">Biaya operasional toko.</p>
          </div>

          <div className="pgl-header-actions">
            {canManageKategori && (
              <button
                type="button"
                className="btn"
                onClick={() => setIsKategoriOpen(true)}
              >
                Kelola kategori
              </button>
            )}
            <Link
              href={formBasePath}
              className="btn pri"
              style={{ textDecoration: "none" }}
            >
              + Catat pengeluaran
            </Link>
          </div>
        </div>

        {actionError && (
          <div className="pgl-error-inline" role="alert" style={{ marginBottom: 12 }}>
            {actionError}
          </div>
        )}

        {/* Kartu Ringkasan Atas */}
        <div className="pgl-summary-grid">
          <div className="pgl-hero-card">
            <div className="pgl-hero-period">Total pengeluaran · {periodLabel}</div>
            <div className="pgl-hero-value">
              Rp {totalNominal.toLocaleString("id-ID")}
            </div>
            <div className="pgl-hero-sub">
              Belum dibayar Rp {totalBelumDibayar.toLocaleString("id-ID")}
            </div>
          </div>

          <div className="pgl-cat-card">
            <h2 className="pgl-cat-card-title">Per kategori</h2>
            {categoryBreakdown.length === 0 ? (
              <p className="pgl-helper">Belum ada pengeluaran pada periode ini.</p>
            ) : (
              <div className="pgl-cat-list">
                {categoryBreakdown.map((cat) => (
                  <div key={cat.nama} className="pgl-cat-row">
                    <span className="pgl-cat-name">{cat.nama}</span>
                    <span className="pgl-cat-amount">
                      Rp {cat.total.toLocaleString("id-ID")}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Kartu Filter & Tabel */}
        <div className="pgl-main-card">
          <div className="pgl-filters">
            {/* Baris Periode */}
            <div className="pgl-filter-row">
              <span className="pgl-period-label">Periode</span>
              <input
                type="date"
                className="pgl-date-input"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setActivePreset("custom");
                }}
              />
              <span className="pgl-period-label">sampai</span>
              <input
                type="date"
                className="pgl-date-input"
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  setActivePreset("custom");
                }}
              />

              <button
                type="button"
                className={`pgl-chip ${activePreset === "bulan_ini" ? "active" : ""}`}
                onClick={() => handleApplyPreset("bulan_ini")}
              >
                Bulan ini
              </button>
              <button
                type="button"
                className={`pgl-chip ${activePreset === "bulan_lalu" ? "active" : ""}`}
                onClick={() => handleApplyPreset("bulan_lalu")}
              >
                Bulan lalu
              </button>
              <button
                type="button"
                className={`pgl-chip ${activePreset === "okt_nov" ? "active" : ""}`}
                onClick={() => handleApplyPreset("okt_nov")}
              >
                Okt – Nov
              </button>
              <button
                type="button"
                className={`pgl-chip ${activePreset === "semua" ? "active" : ""}`}
                onClick={() => handleApplyPreset("semua")}
              >
                Semua
              </button>
            </div>

            {isPeriodInvalid && (
              <div className="pgl-error-inline">
                Tanggal akhir periode tidak boleh lebih awal dari tanggal mulai.
              </div>
            )}

            {/* Baris Pencarian & Status */}
            <div className="pgl-filter-row">
              <input
                type="text"
                className="pgl-search-input"
                placeholder="Cari keterangan pengeluaran"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />

              <div className="pgl-chips">
                <button
                  type="button"
                  className={`pgl-chip ${statusFilter === "semua" ? "active" : ""}`}
                  onClick={() => setStatusFilter("semua")}
                >
                  <span>Semua</span>
                  <span className="pgl-chip-count">{periodRecords.length}</span>
                </button>
                <button
                  type="button"
                  className={`pgl-chip ${statusFilter === "sudah_dibayar" ? "active" : ""}`}
                  onClick={() => setStatusFilter("sudah_dibayar")}
                >
                  <span>Dibayar</span>
                  <span className="pgl-chip-count">{paidCount}</span>
                </button>
                <button
                  type="button"
                  className={`pgl-chip ${statusFilter === "belum_dibayar" ? "active" : ""}`}
                  onClick={() => setStatusFilter("belum_dibayar")}
                >
                  <span>Belum dibayar</span>
                  <span className="pgl-chip-count">{unpaidCount}</span>
                </button>
              </div>
            </div>

            {/* Baris Kategori */}
            <div className="pgl-chips">
              <button
                type="button"
                className={`pgl-chip ${kategoriFilter === "semua" ? "active" : ""}`}
                onClick={() => setKategoriFilter("semua")}
              >
                Semua kategori
              </button>
              {filterCategories.map((catName) => (
                <button
                  key={catName}
                  type="button"
                  className={`pgl-chip ${kategoriFilter === catName ? "active" : ""}`}
                  onClick={() => setKategoriFilter(catName)}
                >
                  {catName}
                </button>
              ))}
            </div>
          </div>

          {/* Tabel Daftar Pengeluaran */}
          <div className="pgl-table-wrap">
            {filteredRows.length === 0 ? (
              <div className="pgl-empty">
                <p style={{ margin: 0, fontSize: "14px" }}>
                  Tidak ada data pengeluaran yang cocok dengan filter saat ini.
                </p>
                <button type="button" className="btn sm" onClick={handleResetFilters}>
                  Reset filter
                </button>
              </div>
            ) : (
              <table className="pgl-table">
                <thead>
                  <tr>
                    <th>TANGGAL</th>
                    <th>KETERANGAN</th>
                    <th>KATEGORI</th>
                    <th>METODE</th>
                    <th className="pgl-th-num">NOMINAL</th>
                    <th>STATUS</th>
                    <th className="pgl-th-act">AKSI</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRows.map((item) => {
                    const isPaid = item.statusBayar === "sudah_dibayar";
                    return (
                      <tr key={item.id}>
                        <td style={{ whiteSpace: "nowrap", color: "var(--n600)" }}>
                          {formatTanggalPendek(item.tanggal)}
                        </td>
                        <td>
                          <div className="pgl-item-title">{item.keterangan}</div>
                          {item.lampiranNama && (
                            <div className="pgl-item-note">
                              Lampiran:{" "}
                              {item.lampiranSignedUrl || (item.lampiranPath && item.lampiranPath.includes("/")) ? (
                                <button
                                  type="button"
                                  onClick={() => handleOpenLampiran(item)}
                                  style={{
                                    background: "none",
                                    border: "none",
                                    padding: 0,
                                    color: "#0284C7",
                                    textDecoration: "underline",
                                    cursor: "pointer",
                                    font: "inherit",
                                    fontWeight: 600,
                                  }}
                                >
                                  {item.lampiranNama}
                                </button>
                              ) : (
                                item.lampiranNama
                              )}
                            </div>
                          )}
                        </td>
                        <td>{item.kategoriNama}</td>
                        <td style={{ color: "var(--n600)" }}>
                          {isPaid ? item.metode || "Tunai" : item.metode || "—"}
                        </td>
                        <td className="pgl-td-num" style={{ fontWeight: 700 }}>
                          Rp {item.nominal.toLocaleString("id-ID")}
                        </td>
                        <td>
                          <span className={`pgl-status-pill ${isPaid ? "paid" : "unpaid"}`}>
                            <span className="pgl-dot" />
                            {isPaid ? "Dibayar" : "Belum dibayar"}
                          </span>
                        </td>
                        <td className="pgl-td-act">
                          <div className="pgl-row-actions">
                            <button
                              type="button"
                              className="btn sm"
                              disabled={busyId === item.id}
                              onClick={() => handleToggleBayarRow(item)}
                            >
                              {isPaid ? "Batalkan bayar" : "Tandai dibayar"}
                            </button>
                            <Link
                              href={`${formBasePath}?id=${encodeURIComponent(item.id)}`}
                              className="btn sm"
                              style={{ textDecoration: "none" }}
                            >
                              Ubah
                            </Link>
                            <button
                              type="button"
                              className="btn sm dng"
                              onClick={() => handleDeleteRow(item)}
                            >
                              Hapus
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>

      <KelolaKategoriModal
        isOpen={isKategoriOpen}
        onClose={() => setIsKategoriOpen(false)}
      />

      {deletedItem && (
        <div className="pgl-toast" role="status">
          <span>Pengeluaran &ldquo;{deletedItem.keterangan}&rdquo; dihapus.</span>
          <button type="button" className="pgl-toast-undo" onClick={handleUndoDelete}>
            Urungkan
          </button>
          <button
            type="button"
            onClick={() => setDeletedItem(null)}
            style={{
              background: "none",
              border: "none",
              color: "rgba(255,255,255,0.7)",
              cursor: "pointer",
              fontSize: "15px",
              padding: "0 2px",
            }}
            aria-label="Tutup notifikasi"
          >
            ✕
          </button>
        </div>
      )}
    </div>
  );
}

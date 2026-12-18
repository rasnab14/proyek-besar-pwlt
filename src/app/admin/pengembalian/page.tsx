// app/admin/pengembalian/page.tsx
"use client";

import React, { Suspense, useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import "@/features/transaksi-sewa/transaksi.css";
import { isSupabaseConfigured } from "@/lib/supabase/browser";
import {
  TransaksiSewaRecord,
  ensureSewaHydrated,
  getStoredTransaksiSewa,
  hasSewaHydrated,
  SewaDetailModal,
  PrintReceiptModal,
} from "@/features/transaksi-sewa";
import {
  PengembalianTable,
  ProsesKembaliModal,
  hitungMasaSewa,
} from "@/features/pengembalian";

function AdminPengembalianContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const trxParam = searchParams.get("trx") || "";
  const [records, setRecords] = useState<TransaksiSewaRecord[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(isSupabaseConfigured());
  const [searchQuery, setSearchQuery] = useState(() => trxParam);
  const [filterStatus, setFilterStatus] = useState<"semua" | "aktif" | "terlambat" | "selesai">("semua");

  // Modals
  const [selectedRecord, setSelectedRecord] = useState<TransaksiSewaRecord | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [prosesRecord, setProsesRecord] = useState<TransaksiSewaRecord | null>(null);
  const [isProsesOpen, setIsProsesOpen] = useState(false);
  const [receiptRecord, setReceiptRecord] = useState<TransaksiSewaRecord | null>(null);
  const [isReceiptOpen, setIsReceiptOpen] = useState(false);

  const reloadData = () => {
    // Pengembalian memantau transaksi yang sudah serah terima (sudah_diambil)
    const all = getStoredTransaksiSewa();
    const sewaAktif = all.filter((r) => r.statusPengambilan === "sudah_diambil");
    setRecords(sewaAktif);
  };

  useEffect(() => {
    let active = true;
    const handleUpdate = () => {
      if (active) {
        const all = getStoredTransaksiSewa();
        setRecords(all.filter((r) => r.statusPengambilan === "sudah_diambil"));
        if (all.length > 0 || hasSewaHydrated()) {
          setIsLoading(false);
        }
      }
    };
    handleUpdate();
    window.addEventListener("summit_transaksi_updated", handleUpdate);
    window.addEventListener("storage", handleUpdate);
    void ensureSewaHydrated().then(() => {
      if (active) {
        handleUpdate();
        setIsLoading(false);
      }
    });
    return () => {
      active = false;
      window.removeEventListener("summit_transaksi_updated", handleUpdate);
      window.removeEventListener("storage", handleUpdate);
    };
  }, []);

  // Filtered
  const filteredRecords = useMemo(() => {
    return records.filter((r) => {
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchKode = r.kode.toLowerCase().includes(q);
        const matchNama = r.pelanggan.nama.toLowerCase().includes(q);
        const matchBarang = (r.barangDiPelanggan || "").toLowerCase().includes(q);
        const matchJaminan = (r.jaminanFisik || "").toLowerCase().includes(q);
        if (!matchKode && !matchNama && !matchBarang && !matchJaminan) return false;
      }

      const tracking = hitungMasaSewa(r.tglSelesai, r.statusPengembalian);
      if (filterStatus === "aktif" && r.statusPengembalian === "seluruhnya") return false;
      if (filterStatus === "terlambat" && tracking.statusMasaSewa !== "terlambat") return false;
      if (filterStatus === "selesai" && r.statusPengembalian !== "seluruhnya") return false;

      return true;
    });
  }, [records, searchQuery, filterStatus]);

  // Metrik Ringkasan
  const sedangDisewa = records.filter((r) => r.statusPengembalian !== "seluruhnya").length;
  const terlambatCount = records.filter(
    (r) => r.statusPengembalian !== "seluruhnya" && hitungMasaSewa(r.tglSelesai, r.statusPengembalian).statusMasaSewa === "terlambat"
  ).length;
  const jatuhTempoHariIni = records.filter(
    (r) => r.statusPengembalian !== "seluruhnya" && hitungMasaSewa(r.tglSelesai, r.statusPengembalian).sisaHari === 0
  ).length;
  const sudahSelesai = records.filter((r) => r.statusPengembalian === "seluruhnya").length;

  return (
    <div className="main">
      <div className="tx-page-container">
        {/* Header */}
        <div className="tx-header-wrap">
          <div className="tx-header-left">
            <span className="tx-breadcrumb">ADMIN / PENGEMBALIAN &amp; TRACKING MASA SEWA</span>
            <h1 className="tx-title">Pengembalian Unit</h1>
            <p className="tx-subtitle">
              Pemeriksaan fisik unit kembali, denda keterlambatan, dan pencatatan kondisi
            </p>
          </div>
          <div className="tx-header-actions">
            <Link href="/admin/transaksi/sewa" className="tx-btn-secondary">
              Transaksi Penyewaan
            </Link>
          </div>
        </div>

        {/* 4 Kartu KPI Ringkasan (§B.1 & §H) */}
        <div className="tx-summary-grid">
          {/* Card 1: Sedang Disewa */}
          <div className="tx-summary-card">
            <div className="tx-card-header">
              <span className="tx-card-title">Sedang disewa</span>
              <div className="tx-card-icon tx-icon-blue">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <polyline points="23 6 13.5 15.5 8.5 10.5 1 18" />
                </svg>
              </div>
            </div>
            <div className="tx-card-main">
              <span className="tx-card-value">{sedangDisewa}</span>
              <span className="tx-card-sub">Unit di pelanggan</span>
            </div>
          </div>

          {/* Card 2: Jatuh Tempo Hari Ini */}
          <div className="tx-summary-card">
            <div className="tx-card-header">
              <span className="tx-card-title">Jadwal hari ini</span>
              <div className="tx-card-icon tx-icon-amber">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <circle cx="12" cy="12" r="10" />
                  <polyline points="12 6 12 12 16 14" />
                </svg>
              </div>
            </div>
            <div className="tx-card-main">
              <span className="tx-card-value">{jatuhTempoHariIni}</span>
              <span className="tx-card-sub">Batas s.d. 21.00 WIB</span>
            </div>
          </div>

          {/* Card 3: Terlambat */}
          <div className="tx-summary-card">
            <div className="tx-card-header">
              <span className="tx-card-title">Terlambat kembali</span>
              <div className="tx-card-icon" style={{ background: "#FEE2E2", color: "#DC2626" }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                  <line x1="12" y1="9" x2="12" y2="13" />
                  <line x1="12" y1="17" x2="12.01" y2="17" />
                </svg>
              </div>
            </div>
            <div className="tx-card-main">
              <span className="tx-card-value" style={{ color: terlambatCount > 0 ? "#DC2626" : "inherit" }}>
                {terlambatCount}
              </span>
              <span className="tx-card-sub">Dikenakan denda</span>
            </div>
          </div>

          {/* Card 4: Selesai Kembali */}
          <div className="tx-summary-card">
            <div className="tx-card-header">
              <span className="tx-card-title">Selesai dikembalikan</span>
              <div className="tx-card-icon tx-icon-green">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                  <polyline points="22 4 12 14.01 9 11.01" />
                </svg>
              </div>
            </div>
            <div className="tx-card-main">
              <span className="tx-card-value">{sudahSelesai}</span>
              <span className="tx-card-sub">Jaminan dilepas</span>
            </div>
          </div>
        </div>

        {trxParam && searchQuery === trxParam && (
          <div
            style={{
              marginBottom: "14px",
              padding: "10px 14px",
              borderRadius: "10px",
              background: "#EFF6FF",
              border: "1px solid #BFDBFE",
              color: "#1E40AF",
              fontSize: "13px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "12px",
              flexWrap: "wrap",
            }}
          >
            <span>
              Menampilkan transaksi <strong className="tx-mono">{trxParam}</strong> yang siap
              dipantau &amp; diproses pengembaliannya.
            </span>
            <button
              type="button"
              className="tx-btn-secondary"
              style={{ padding: "5px 10px", fontSize: "12px" }}
              onClick={() => {
                setSearchQuery("");
                router.replace("/admin/pengembalian");
              }}
            >
              Tampilkan Semua
            </button>
          </div>
        )}

        {/* Filter Bar */}
        <div className="tx-filter-bar">
          <div className="tx-search-wrap">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="tx-search-icon">
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              type="text"
              placeholder="Cari kode transaksi, penyewa, barang, atau jaminan..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="tx-search-input"
            />
          </div>

          <div className="tx-filter-group">
            <select
              className="tx-select"
              value={filterStatus}
              onChange={(e) =>
                setFilterStatus(e.target.value as "semua" | "aktif" | "terlambat" | "selesai")
              }
            >
              <option value="semua">Semua Status</option>
              <option value="aktif">Belum Selesai (Aktif)</option>
              <option value="terlambat">Hanya Terlambat</option>
              <option value="selesai">Sudah Selesai</option>
            </select>
          </div>
        </div>

        {/* Tabel Antrean Pengembalian */}
        {isLoading && records.length === 0 ? (
          <div style={{ padding: "32px 16px", textAlign: "center", color: "#64748B", fontSize: "13.5px", background: "#FFFFFF", borderRadius: "12px", border: "1px solid #E2E8F0" }}>
            Memuat data pengembalian...
          </div>
        ) : (
          <PengembalianTable
            role="admin"
            records={filteredRecords}
            onOpenDetail={(r) => {
              setSelectedRecord(r);
              setIsDetailOpen(true);
            }}
            onOpenProsesKembali={(r) => {
              setProsesRecord(r);
              setIsProsesOpen(true);
            }}
          />
        )}
      </div>

      {/* Modal Proses Pengembalian */}
      <ProsesKembaliModal
        key={isProsesOpen && prosesRecord ? prosesRecord.id : "closed"}
        record={prosesRecord}
        isOpen={isProsesOpen}
        onClose={() => setIsProsesOpen(false)}
        onSuccess={() => reloadData()}
      />

      {/* Detail Modal */}
      <SewaDetailModal
        record={selectedRecord}
        isOpen={isDetailOpen}
        onClose={() => setIsDetailOpen(false)}
        onOpenReceipt={(r) => {
          setIsDetailOpen(false);
          setReceiptRecord(r);
          setIsReceiptOpen(true);
        }}
      />

      {/* Print Receipt Modal */}
      <PrintReceiptModal
        record={receiptRecord}
        isOpen={isReceiptOpen}
        onClose={() => setIsReceiptOpen(false)}
      />
    </div>
  );
}

export default function AdminPengembalianPage() {
  return (
    <Suspense fallback={<div className="tx-page" style={{ padding: "24px" }}>Memuat data pengembalian...</div>}>
      <AdminPengembalianContent />
    </Suspense>
  );
}

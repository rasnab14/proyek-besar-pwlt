// app/owner/transaksi/jual/page.tsx
"use client";

import React, { useState, useEffect, useMemo } from "react";
import "@/features/transaksi-sewa/transaksi.css";
import { isSupabaseConfigured } from "@/lib/supabase/browser";
import {
  TransaksiJualRecord,
  JualFilterState,
  ensureJualHydrated,
  getStoredTransaksiJual,
  hasJualHydrated,
  JualHeader,
  JualSummaryCards,
  JualFilterBar,
  JualTable,
  JualDetailModal,
  PrintReceiptJualModal,
} from "@/features/transaksi-jual";

export default function OwnerTransaksiJualPage() {
  const [records, setRecords] = useState<TransaksiJualRecord[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(isSupabaseConfigured());
  const [filters, setFilters] = useState<JualFilterState>({
    searchQuery: "",
    status: "semua",
    metode: "semua",
    dateRange: "Semua tanggal",
    datePreset: "semua",
    startDate: "",
    endDate: "",
  });

  const [selectedRecord, setSelectedRecord] = useState<TransaksiJualRecord | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [isPrintOpen, setIsPrintOpen] = useState(false);

  useEffect(() => {
    let active = true;
    const handleUpdate = () => {
      if (active) {
        const next = getStoredTransaksiJual();
        setRecords(next);
        if (next.length > 0 || hasJualHydrated()) {
          setIsLoading(false);
        }
      }
    };
    handleUpdate();
    window.addEventListener("summit_transaksijual_updated", handleUpdate);
    window.addEventListener("storage", handleUpdate);
    void ensureJualHydrated().then(() => {
      if (active) {
        handleUpdate();
        setIsLoading(false);
      }
    });
    return () => {
      active = false;
      window.removeEventListener("summit_transaksijual_updated", handleUpdate);
      window.removeEventListener("storage", handleUpdate);
    };
  }, []);

  const filteredRecords = useMemo(() => {
    return records.filter((r) => {
      if (filters.searchQuery.trim()) {
        const q = filters.searchQuery.toLowerCase().trim();
        const matchKode = r.kode.toLowerCase().includes(q);
        const matchPelanggan = r.pelanggan.nama.toLowerCase().includes(q);
        const matchBarang = r.barangRingkasan.toLowerCase().includes(q);
        if (!matchKode && !matchPelanggan && !matchBarang) return false;
      }
      if (filters.status !== "semua" && r.status !== filters.status) {
        return false;
      }
      if (filters.metode !== "semua" && r.metodeBayar !== filters.metode) {
        return false;
      }
      const txDate = String(r.waktu || "").slice(0, 10);
      if (filters.startDate && /^\d{4}-\d{2}-\d{2}$/.test(txDate) && txDate < filters.startDate) {
        return false;
      }
      if (filters.endDate && /^\d{4}-\d{2}-\d{2}$/.test(txDate) && txDate > filters.endDate) {
        return false;
      }
      return true;
    });
  }, [records, filters]);

  const handleOpenDetail = (r: TransaksiJualRecord) => {
    setSelectedRecord(r);
    setIsDetailOpen(true);
  };

  const handleOpenPrint = (r: TransaksiJualRecord) => {
    setSelectedRecord(r);
    setIsPrintOpen(true);
  };

  return (
    <div className="main">
      <div className="tx-page-container">
        {/* Header with Title & Monitoring Tabs */}
        <JualHeader role="owner" />

        {/* 3 Summary Cards */}
        <JualSummaryCards records={records} />

        {/* Filter Bar */}
        <JualFilterBar
          filters={filters}
          onFilterChange={(newF) => setFilters((prev) => ({ ...prev, ...newF }))}
        />

        {/* Table Data (Owner Mode: Detail & Struk only) */}
        {isLoading && records.length === 0 ? (
          <div style={{ padding: "32px 16px", textAlign: "center", color: "#64748B", fontSize: "13.5px", background: "#FFFFFF", borderRadius: "12px", border: "1px solid #E2E8F0" }}>
            Memuat data transaksi penjualan...
          </div>
        ) : (
          <JualTable
            records={filteredRecords}
            onDetail={handleOpenDetail}
            onEdit={() => {}}
            onPrint={handleOpenPrint}
            onDelete={() => {}}
            role="owner"
          />
        )}
      </div>

      <JualDetailModal
        isOpen={isDetailOpen}
        record={selectedRecord}
        onClose={() => setIsDetailOpen(false)}
        onPrint={(r) => {
          setIsDetailOpen(false);
          handleOpenPrint(r);
        }}
      />

      <PrintReceiptJualModal
        isOpen={isPrintOpen}
        record={selectedRecord}
        onClose={() => setIsPrintOpen(false)}
      />
    </div>
  );
}

// app/admin/transaksi/jual/page.tsx
"use client";

import React, { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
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
  JualDeleteModal,
  PrintReceiptJualModal,
} from "@/features/transaksi-jual";

export default function AdminTransaksiJualPage() {
  const router = useRouter();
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

  // Modal states
  const [selectedRecord, setSelectedRecord] = useState<TransaksiJualRecord | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [isPrintOpen, setIsPrintOpen] = useState(false);

  // Sync data
  const reloadData = () => {
    setRecords(getStoredTransaksiJual());
  };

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

  // Filtered records
  const filteredRecords = useMemo(() => {
    return records.filter((r) => {
      // Search query
      if (filters.searchQuery.trim()) {
        const q = filters.searchQuery.toLowerCase().trim();
        const matchKode = r.kode.toLowerCase().includes(q);
        const matchPelanggan = r.pelanggan.nama.toLowerCase().includes(q);
        const matchBarang = r.barangRingkasan.toLowerCase().includes(q);
        if (!matchKode && !matchPelanggan && !matchBarang) return false;
      }

      // Status
      if (filters.status !== "semua" && r.status !== filters.status) {
        return false;
      }

      // Metode Pembayaran
      if (filters.metode !== "semua" && r.metodeBayar !== filters.metode) {
        return false;
      }

      // Filter Rentang Tanggal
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

  // Handlers for CRUD + Print
  const handleOpenDetail = (r: TransaksiJualRecord) => {
    setSelectedRecord(r);
    setIsDetailOpen(true);
  };

  const handleOpenEdit = (r: TransaksiJualRecord) => {
    // Arahkan langsung ke form transaksi penjualan untuk koreksi pesanan / barang
    router.push(`/admin/transaksi/jual/baru?edit=${r.id}`);
  };

  const handleOpenDelete = (r: TransaksiJualRecord) => {
    setSelectedRecord(r);
    setIsDeleteOpen(true);
  };

  const handleOpenPrint = (r: TransaksiJualRecord) => {
    setSelectedRecord(r);
    setIsPrintOpen(true);
  };

  return (
    <div className="main">
      <div className="tx-page-container">
        {/* Header with Title & Action Button */}
        <JualHeader role="admin" />

        {/* 3 Summary Cards (Card 3: Transaksi Selesai) */}
        <JualSummaryCards records={records} />

        {/* Filter Bar */}
        <JualFilterBar
          filters={filters}
          onFilterChange={(newF) => setFilters((prev) => ({ ...prev, ...newF }))}
        />

        {/* Table Data (Columns: KODE | TANGGAL | PELANGGAN | BARANG | TOTAL | STATUS | AKSI) */}
        {isLoading && records.length === 0 ? (
          <div style={{ padding: "32px 16px", textAlign: "center", color: "#64748B", fontSize: "13.5px", background: "#FFFFFF", borderRadius: "12px", border: "1px solid #E2E8F0" }}>
            Memuat data transaksi penjualan...
          </div>
        ) : (
          <JualTable
            records={filteredRecords}
            onDetail={handleOpenDetail}
            onEdit={handleOpenEdit}
            onPrint={handleOpenPrint}
            onDelete={handleOpenDelete}
            role="admin"
          />
        )}
      </div>

      {/* Modals: Read (dengan Cetak Struk), Delete, Print */}
      <JualDetailModal
        isOpen={isDetailOpen}
        record={selectedRecord}
        onClose={() => setIsDetailOpen(false)}
        onPrint={(r) => {
          setIsDetailOpen(false);
          handleOpenPrint(r);
        }}
      />

      <JualDeleteModal
        isOpen={isDeleteOpen}
        record={selectedRecord}
        onClose={() => setIsDeleteOpen(false)}
        onSuccess={() => reloadData()}
      />

      <PrintReceiptJualModal
        isOpen={isPrintOpen}
        record={selectedRecord}
        onClose={() => setIsPrintOpen(false)}
      />
    </div>
  );
}

// components/pelanggan/PelangganPageContent.tsx
"use client";

import React, { useState, useMemo, useSyncExternalStore } from "react";
import Link from "next/link";
import "@/features/barang/barang.css";
import "@/features/transaksi-sewa/transaksi.css";
import {
  subscribePelanggan,
  getPelangganSnapshot,
  getPelangganServerSnapshot,
} from "./pelangganStore";

interface PelangganPageContentProps {
  role: "admin" | "owner";
}

export function PelangganPageContent({ role }: PelangganPageContentProps) {
  const pelangganList = useSyncExternalStore(
    subscribePelanggan,
    getPelangganSnapshot,
    getPelangganServerSnapshot
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 4; // Menampilkan 4 item per halaman sesuai screenshot referensi

  const basePath = role === "owner" ? "/owner/pelanggan" : "/admin/pelanggan";

  // Filter pencarian berdasarkan kode, nama, nomor telepon, atau alamat
  const filteredList = useMemo(() => {
    if (!searchQuery.trim()) return pelangganList;
    const q = searchQuery.toLowerCase();
    return pelangganList.filter(
      (p) =>
        p.kode.toLowerCase().includes(q) ||
        p.nama.toLowerCase().includes(q) ||
        p.telepon.toLowerCase().includes(q) ||
        (p.alamat || "").toLowerCase().includes(q)
    );
  }, [pelangganList, searchQuery]);

  // Total pelanggan sesuai jumlah data aktual yang terfilter
  const totalDisplayCount = filteredList.length;
  const totalPages = Math.ceil(filteredList.length / itemsPerPage);

  const paginatedItems = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return filteredList.slice(start, start + itemsPerPage);
  }, [filteredList, currentPage, itemsPerPage]);

  const startItem = filteredList.length === 0 ? 0 : (currentPage - 1) * itemsPerPage + 1;
  const endItem = Math.min(currentPage * itemsPerPage, filteredList.length);

  return (
    <div className="main">
      <div className="brg-form-container" style={{ gap: "20px" }}>
        {/* Header Breadcrumbs & Title Sesuai Screenshot */}
        <div>
          <span className="brg-badge">DATA PELANGGAN</span>
          <h1 className="brg-title" style={{ marginTop: "6px", marginBottom: "4px" }}>
            Data Pelanggan
          </h1>
          <p className="brg-subtitle" style={{ margin: 0 }}>
            Tersimpan otomatis saat mencatat booking atau transaksi.
          </p>
        </div>

        {/* Card Tabel Data Pelanggan */}
        <div className="brg-card brg-card-pad-responsive" style={{ width: "100%" }}>
          {/* Input Pencarian */}
          <div style={{ marginBottom: "20px" }}>
            <input
              type="text"
              placeholder="Cari kode, nama, atau nomor telepon"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
              className="tx-input"
              style={{
                width: "100%",
                maxWidth: "340px",
                height: "38px",
                borderRadius: "8px",
                border: "1.5px solid #CBD5E1",
                padding: "0 14px",
                fontSize: "13px",
                color: "#0F172A",
              }}
            />
          </div>

          {/* Tabel Pelanggan */}
          <div style={{ overflowX: "auto", border: "1.5px solid #E2E8F0", borderRadius: "10px" }}>
            <table style={{ width: "100%", minWidth: "620px", borderCollapse: "collapse", fontSize: "13px" }}>
              <thead>
                <tr
                  style={{
                    background: "#F8FAFC",
                    borderBottom: "1.5px solid #E2E8F0",
                    color: "#64748B",
                    fontSize: "11px",
                    fontWeight: 700,
                    textTransform: "uppercase",
                  }}
                >
                  <th style={{ padding: "12px 16px", textAlign: "left" }}>KODE</th>
                  <th style={{ padding: "12px 16px", textAlign: "left" }}>NAMA</th>
                  <th style={{ padding: "12px 16px", textAlign: "left" }}>NO. TELEPON</th>
                  <th style={{ padding: "12px 16px", textAlign: "left" }}>ALAMAT</th>
                  <th style={{ padding: "12px 16px", textAlign: "center" }}>TRANSAKSI SEWA</th>
                  <th style={{ padding: "12px 16px", textAlign: "center" }}>TRANSAKSI JUAL</th>
                  <th style={{ padding: "12px 16px", textAlign: "right" }}></th>
                </tr>
              </thead>
              <tbody>
                {paginatedItems.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ padding: "35px", textAlign: "center", color: "#64748B" }}>
                      Tidak ada data pelanggan yang cocok dengan pencarian.
                    </td>
                  </tr>
                ) : (
                  paginatedItems.map((p, idx) => (
                    <tr
                      key={p.id}
                      style={{
                        borderBottom: idx < paginatedItems.length - 1 ? "1px solid #F1F5F9" : "none",
                      }}
                    >
                      {/* KODE */}
                      <td
                        style={{
                          padding: "13px 16px",
                          color: "#0284C7",
                          fontWeight: 700,
                          fontFamily: "monospace",
                          fontSize: "12.5px",
                        }}
                      >
                        {p.kode}
                      </td>

                      {/* NAMA */}
                      <td style={{ padding: "13px 16px", fontWeight: 700, color: "#0F172A", fontSize: "13px" }}>
                        {p.nama}
                      </td>

                      {/* NO. TELEPON */}
                      <td style={{ padding: "13px 16px", color: "#334155", fontSize: "12.5px" }}>
                        {p.telepon}
                      </td>

                      {/* ALAMAT */}
                      <td style={{ padding: "13px 16px", color: "#475569", fontSize: "12.5px" }}>
                        {p.alamat && p.alamat !== "-" ? p.alamat : "—"}
                      </td>

                      {/* TRANSAKSI SEWA */}
                      <td style={{ padding: "13px 16px", textAlign: "center", fontWeight: 600, color: "#0F172A" }}>
                        {p.transaksiSewa}
                      </td>

                      {/* TRANSAKSI JUAL */}
                      <td style={{ padding: "13px 16px", textAlign: "center", fontWeight: 600, color: "#0F172A" }}>
                        {p.transaksiJual}
                      </td>

                      {/* AKSI */}
                      <td style={{ padding: "13px 16px", textAlign: "right" }}>
                        <Link
                          href={`${basePath}/${p.kode || p.id}`}
                          className="tx-btn-secondary"
                          style={{
                            textDecoration: "none",
                            padding: "5px 14px",
                            fontSize: "12px",
                            fontWeight: 600,
                            borderRadius: "6px",
                            background: "#FFFFFF",
                            border: "1.5px solid #CBD5E1",
                            color: "#0F172A",
                            display: "inline-block",
                          }}
                        >
                          Detail
                        </Link>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Footer Paginasi Sesuai Gambar Referensi */}
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginTop: "16px",
              flexWrap: "wrap",
              gap: "10px",
            }}
          >
            <span style={{ fontSize: "12.5px", color: "#64748B" }}>
              Menampilkan {startItem}-{endItem} dari {totalDisplayCount} pelanggan
            </span>

            <div style={{ display: "flex", gap: "8px" }}>
              <button
                type="button"
                onClick={() => setCurrentPage((prev) => Math.max(1, prev - 1))}
                disabled={currentPage <= 1}
                className="tx-btn-secondary"
                style={{
                  padding: "6px 14px",
                  fontSize: "12px",
                  borderRadius: "6px",
                  cursor: currentPage <= 1 ? "not-allowed" : "pointer",
                  opacity: currentPage <= 1 ? 0.5 : 1,
                  background: "#FFFFFF",
                  border: "1.5px solid #E2E8F0",
                  color: "#0F172A",
                }}
              >
                Sebelumnya
              </button>
              <button
                type="button"
                onClick={() => setCurrentPage((prev) => Math.min(totalPages || 1, prev + 1))}
                disabled={currentPage >= totalPages || totalPages === 0}
                className="tx-btn-secondary"
                style={{
                  padding: "6px 14px",
                  fontSize: "12px",
                  borderRadius: "6px",
                  cursor: currentPage >= totalPages || totalPages === 0 ? "not-allowed" : "pointer",
                  opacity: currentPage >= totalPages || totalPages === 0 ? 0.5 : 1,
                  background: "#FFFFFF",
                  border: "1.5px solid #E2E8F0",
                  color: "#0F172A",
                }}
              >
                Berikutnya
              </button>
            </div>
          </div>
        </div>

        {/* Info Banner Biru di Bawah Tabel Sesuai Screenshot */}
        <div
          style={{
            background: "#EFF6FF",
            border: "1.5px solid #BAE6FD",
            borderRadius: "10px",
            padding: "14px 20px",
            display: "flex",
            alignItems: "center",
            gap: "10px",
          }}
        >
          <span style={{ fontSize: "12.5px", color: "#0284C7", fontWeight: 500 }}>
            Satu booking yang dilanjutkan menjadi transaksi penyewaan dihitung sebagai satu transaksi.
          </span>
        </div>
      </div>
    </div>
  );
}

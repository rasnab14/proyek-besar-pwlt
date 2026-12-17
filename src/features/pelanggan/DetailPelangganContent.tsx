// components/pelanggan/DetailPelangganContent.tsx
"use client";

import React, { useState, useEffect, useMemo, useSyncExternalStore } from "react";
import Link from "next/link";
import "@/features/barang/barang.css";
import "@/features/transaksi-sewa/transaksi.css";
import { RiwayatTransaksiPelanggan } from "./types";
import {
  subscribePelanggan,
  getPelangganSnapshot,
  getPelangganServerSnapshot,
} from "./pelangganStore";

interface DetailPelangganContentProps {
  id: string;
  role: "admin" | "owner";
  backHref?: string;
}

export function DetailPelangganContent({ id, role, backHref }: DetailPelangganContentProps) {
  const pelangganList = useSyncExternalStore(
    subscribePelanggan,
    getPelangganSnapshot,
    getPelangganServerSnapshot
  );
  const [filterType, setFilterType] = useState<"semua" | "sewa" | "jual">("semua");
  const [selectedTrx, setSelectedTrx] = useState<RiwayatTransaksiPelanggan | null>(null);

  const basePath = backHref || (role === "owner" ? "/owner/pelanggan" : "/admin/pelanggan");

  const decodedId = decodeURIComponent(id);

  const pelanggan = useMemo(() => {
    return (
      pelangganList.find(
        (p) =>
          p.id.toLowerCase() === decodedId.toLowerCase() ||
          p.kode.toLowerCase() === decodedId.toLowerCase()
      ) || null
    );
  }, [pelangganList, decodedId]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSelectedTrx(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  if (!pelanggan) {
    return (
      <div className="main">
        <div className="brg-form-container">
          <div className="brg-card" style={{ padding: "40px", textAlign: "center" }}>
            <h2 style={{ fontSize: "18px", color: "#0F172A", margin: "0 0 10px" }}>
              Data Pelanggan Tidak Ditemukan
            </h2>
            <p style={{ color: "#64748B", fontSize: "13px", marginBottom: "20px" }}>
              Pelanggan dengan identifikasi <strong>{decodedId}</strong> tidak terdaftar di sistem.
            </p>
            <Link href={basePath} className="tx-btn-primary" style={{ textDecoration: "none" }}>
              ← {backHref ? "Kembali" : "Kembali ke Data Pelanggan"}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const riwayat = pelanggan.riwayatTransaksi || [];
  const filteredRiwayat = riwayat.filter((trx) => {
    if (filterType === "semua") return true;
    return trx.jenis === filterType;
  });

  const totalTrans = (pelanggan.transaksiSewa || 0) + (pelanggan.transaksiJual || 0);

  return (
    <div className="main">
      <div className="brg-form-container" style={{ gap: "22px" }}>
        {/* Header Breadcrumbs & Title */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "16px", flexWrap: "wrap" }}>
          <div>
            <span className="brg-badge">DATA PELANGGAN / DETAIL PELANGGAN</span>
            <h1 className="brg-title" style={{ marginTop: "6px", marginBottom: "4px" }}>
              Detail Pelanggan
            </h1>
            <p className="brg-subtitle" style={{ margin: 0 }}>
              Profil pelanggan, kontak, dan rekam jejak riwayat transaksi rental maupun penjualan.
            </p>
          </div>

          <div>
            <Link
              href={basePath}
              className="tx-btn-secondary"
              style={{
                textDecoration: "none",
                padding: "8px 18px",
                fontSize: "13px",
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
              }}
            >
              ← {backHref ? "Kembali" : "Kembali ke Data Pelanggan"}
            </Link>
          </div>
        </div>

        {/* Profil Pelanggan Card */}
        <div className="brg-card brg-card-pad-responsive" style={{ width: "100%" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "18px", marginBottom: "24px", flexWrap: "wrap" }}>
            <div
              style={{
                width: "56px",
                height: "56px",
                borderRadius: "14px",
                background: "linear-gradient(135deg, #0284C7 0%, #0369A1 100%)",
                color: "#FFFFFF",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "20px",
                fontWeight: 800,
                boxShadow: "0 4px 6px -1px rgba(2, 132, 199, 0.2)",
              }}
            >
              {pelanggan.nama.charAt(0)}
            </div>

            <div style={{ flex: "1 1 auto" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                <h2 style={{ fontSize: "20px", fontWeight: 800, color: "#0F172A", margin: 0 }}>
                  {pelanggan.nama}
                </h2>
                <span
                  style={{
                    background: "#F0F9FF",
                    border: "1px solid #BAE6FD",
                    color: "#0284C7",
                    fontSize: "12px",
                    fontWeight: 700,
                    padding: "3px 10px",
                    borderRadius: "6px",
                    fontFamily: "monospace",
                  }}
                >
                  {pelanggan.kode}
                </span>
                <span
                  style={{
                    background: "#F0FDF4",
                    border: "1px solid #BBF7D0",
                    color: "#166534",
                    fontSize: "11.5px",
                    fontWeight: 700,
                    padding: "3px 10px",
                    borderRadius: "14px",
                  }}
                >
                  • Pelanggan Aktif
                </span>
              </div>
              <p style={{ margin: "4px 0 0", fontSize: "13px", color: "#64748B" }}>
                Terdaftar sejak: {pelanggan.dibuatPada || "2026-06-14"} · Instansi: {pelanggan.instansi || "Pribadi"}
              </p>
            </div>
          </div>

          {/* Rincian Grid Info */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
              gap: "16px",
              padding: "18px 20px",
              background: "#F8FAFC",
              borderRadius: "10px",
              border: "1px solid #E2E8F0",
            }}
          >
            <div>
              <span style={{ fontSize: "11.5px", color: "#64748B", fontWeight: 600, textTransform: "uppercase" }}>
                Nomor Telepon / WhatsApp
              </span>
              <div style={{ fontSize: "14px", fontWeight: 700, color: "#0F172A", marginTop: "3px" }}>
                {pelanggan.telepon}
              </div>
            </div>

            <div>
              <span style={{ fontSize: "11.5px", color: "#64748B", fontWeight: 600, textTransform: "uppercase" }}>
                Alamat Domisili
              </span>
              <div style={{ fontSize: "14px", fontWeight: 600, color: "#0F172A", marginTop: "3px" }}>
                {pelanggan.alamat && pelanggan.alamat !== "-" ? pelanggan.alamat : "—"}
              </div>
            </div>

            <div>
              <span style={{ fontSize: "11.5px", color: "#64748B", fontWeight: 600, textTransform: "uppercase" }}>
                Catatan Pelanggan
              </span>
              <div style={{ fontSize: "13px", color: "#475569", marginTop: "3px" }}>
                {pelanggan.catatan || "Tidak ada catatan khusus."}
              </div>
            </div>
          </div>
        </div>

        {/* 4 KPI Summary Cards */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "16px" }}>
          {/* Card 1: Total Transaksi */}
          <div className="brg-card" style={{ padding: "20px 24px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div>
              <span style={{ fontSize: "12px", color: "#64748B", fontWeight: 600 }}>Total Transaksi</span>
              <div style={{ fontSize: "28px", fontWeight: 800, color: "#0F172A", marginTop: "4px" }}>
                {totalTrans}
              </div>
            </div>
            <div style={{ width: "42px", height: "42px", borderRadius: "10px", background: "#EFF6FF", color: "#0284C7", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                <circle cx="8.5" cy="7" r="4" />
                <polyline points="17 11 19 13 23 9" />
              </svg>
            </div>
          </div>

          {/* Card 2: Transaksi Sewa */}
          <div className="brg-card" style={{ padding: "20px 24px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div>
              <span style={{ fontSize: "12px", color: "#0284C7", fontWeight: 600 }}>Transaksi Sewa</span>
              <div style={{ fontSize: "28px", fontWeight: 800, color: "#0284C7", marginTop: "4px" }}>
                {pelanggan.transaksiSewa}
              </div>
            </div>
            <div style={{ width: "42px", height: "42px", borderRadius: "10px", background: "#F0F9FF", color: "#0284C7", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <rect x="2" y="7" width="20" height="14" rx="2" ry="2" />
                <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
              </svg>
            </div>
          </div>

          {/* Card 3: Transaksi Jual */}
          <div className="brg-card" style={{ padding: "20px 24px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div>
              <span style={{ fontSize: "12px", color: "#166534", fontWeight: 600 }}>Transaksi Jual</span>
              <div style={{ fontSize: "28px", fontWeight: 800, color: "#166534", marginTop: "4px" }}>
                {pelanggan.transaksiJual}
              </div>
            </div>
            <div style={{ width: "42px", height: "42px", borderRadius: "10px", background: "#F0FDF4", color: "#166534", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <circle cx="9" cy="21" r="1" />
                <circle cx="20" cy="21" r="1" />
                <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
              </svg>
            </div>
          </div>

          {/* Card 4: Status Loyalitas */}
          <div className="brg-card" style={{ padding: "20px 24px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div>
              <span style={{ fontSize: "12px", color: "#B45309", fontWeight: 600 }}>Tingkat Loyalitas</span>
              <div style={{ fontSize: "20px", fontWeight: 800, color: "#B45309", marginTop: "8px" }}>
                {totalTrans >= 8 ? "Prioritas Utama" : totalTrans >= 3 ? "Reguler Aktif" : "Pelanggan Baru"}
              </div>
            </div>
            <div style={{ width: "42px", height: "42px", borderRadius: "10px", background: "#FFFBEB", color: "#B45309", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
              </svg>
            </div>
          </div>
        </div>

        {/* Tabel Riwayat Transaksi Pelanggan */}
        <div className="brg-card" style={{ width: "100%", padding: "26px 30px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "18px", flexWrap: "wrap", gap: "12px" }}>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <span style={{ width: "6px", height: "6px", background: "#0284C7", borderRadius: "50%" }} />
                <h3 style={{ fontSize: "15px", fontWeight: 700, color: "#0F172A", margin: 0 }}>
                  Riwayat Transaksi Pelanggan
                </h3>
              </div>
              <p style={{ margin: "4px 0 0 14px", fontSize: "12.5px", color: "#64748B" }}>
                Daftar transaksi penyewaan maupun penjualan yang dilakukan oleh pelanggan ini.
              </p>
            </div>

            {/* Filter Pill: Semua / Penyewaan / Penjualan */}
            <div style={{ display: "flex", gap: "6px" }}>
              <button
                type="button"
                onClick={() => setFilterType("semua")}
                style={{
                  padding: "5px 12px",
                  borderRadius: "6px",
                  fontSize: "12px",
                  fontWeight: 600,
                  cursor: "pointer",
                  border: filterType === "semua" ? "1.5px solid #0284C7" : "1.5px solid #E2E8F0",
                  background: filterType === "semua" ? "#0284C7" : "#FFFFFF",
                  color: filterType === "semua" ? "#FFFFFF" : "#475569",
                }}
              >
                Semua ({riwayat.length})
              </button>
              <button
                type="button"
                onClick={() => setFilterType("sewa")}
                style={{
                  padding: "5px 12px",
                  borderRadius: "6px",
                  fontSize: "12px",
                  fontWeight: 600,
                  cursor: "pointer",
                  border: filterType === "sewa" ? "1.5px solid #0284C7" : "1.5px solid #E2E8F0",
                  background: filterType === "sewa" ? "#0284C7" : "#FFFFFF",
                  color: filterType === "sewa" ? "#FFFFFF" : "#475569",
                }}
              >
                Sewa ({riwayat.filter((r) => r.jenis === "sewa").length})
              </button>
              <button
                type="button"
                onClick={() => setFilterType("jual")}
                style={{
                  padding: "5px 12px",
                  borderRadius: "6px",
                  fontSize: "12px",
                  fontWeight: 600,
                  cursor: "pointer",
                  border: filterType === "jual" ? "1.5px solid #0284C7" : "1.5px solid #E2E8F0",
                  background: filterType === "jual" ? "#0284C7" : "#FFFFFF",
                  color: filterType === "jual" ? "#FFFFFF" : "#475569",
                }}
              >
                Jual ({riwayat.filter((r) => r.jenis === "jual").length})
              </button>
            </div>
          </div>

          <div style={{ overflowX: "auto", border: "1.5px solid #E2E8F0", borderRadius: "10px" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "13px" }}>
              <thead>
                <tr style={{ background: "#F8FAFC", borderBottom: "1.5px solid #E2E8F0", color: "#64748B", fontSize: "11px", fontWeight: 700 }}>
                  <th style={{ padding: "12px 14px", textAlign: "left" }}>KODE TRANSAKSI</th>
                  <th style={{ padding: "12px 14px", textAlign: "left" }}>TIPE</th>
                  <th style={{ padding: "12px 14px", textAlign: "left" }}>TANGGAL</th>
                  <th style={{ padding: "12px 14px", textAlign: "left" }}>ITEM BARANG</th>
                  <th style={{ padding: "12px 14px", textAlign: "right" }}>TOTAL BIAYA</th>
                  <th style={{ padding: "12px 14px", textAlign: "center" }}>STATUS</th>
                  <th style={{ padding: "12px 14px", textAlign: "right" }}>AKSI</th>
                </tr>
              </thead>
              <tbody>
                {filteredRiwayat.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ padding: "30px", textAlign: "center", color: "#64748B" }}>
                      Belum ada riwayat transaksi yang sesuai.
                    </td>
                  </tr>
                ) : (
                  filteredRiwayat.map((trx, idx) => (
                    <tr key={trx.id} style={{ borderBottom: idx < filteredRiwayat.length - 1 ? "1px solid #F1F5F9" : "none" }}>
                      <td style={{ padding: "12px 14px", fontWeight: 700, color: "#0284C7", fontFamily: "monospace" }}>
                        <button
                          type="button"
                          onClick={() => setSelectedTrx(trx)}
                          style={{
                            background: "none",
                            border: "none",
                            padding: 0,
                            font: "inherit",
                            cursor: "pointer",
                            color: "#0284C7",
                            fontWeight: 700,
                            textDecoration: "underline",
                            textUnderlineOffset: "2px",
                          }}
                          title="Klik untuk melihat ringkasan transaksi"
                        >
                          {trx.kode}
                        </button>
                      </td>
                      <td style={{ padding: "12px 14px" }}>
                        <span
                          style={{
                            display: "inline-block",
                            padding: "3px 8px",
                            borderRadius: "12px",
                            fontSize: "11px",
                            fontWeight: 700,
                            background: trx.jenis === "sewa" ? "#EFF6FF" : "#F0FDF4",
                            color: trx.jenis === "sewa" ? "#1D4ED8" : "#166534",
                          }}
                        >
                          {trx.jenis === "sewa" ? "Penyewaan" : "Penjualan"}
                        </span>
                      </td>
                      <td style={{ padding: "12px 14px", color: "#334155", fontSize: "12.5px" }}>
                        {trx.tanggal}
                      </td>
                      <td style={{ padding: "12px 14px", color: "#0F172A", fontWeight: 500 }}>
                        {trx.items}
                      </td>
                      <td style={{ padding: "12px 14px", textAlign: "right", fontWeight: 700, color: "#0F172A" }}>
                        Rp {trx.total.toLocaleString("id-ID")}
                      </td>
                      <td style={{ padding: "12px 14px", textAlign: "center" }}>
                        <span
                          style={{
                            display: "inline-block",
                            padding: "3px 9px",
                            borderRadius: "12px",
                            fontSize: "11.5px",
                            fontWeight: 700,
                            background: "#F0FDF4",
                            color: "#166534",
                          }}
                        >
                          • {trx.status}
                        </span>
                      </td>
                      <td style={{ padding: "12px 14px", textAlign: "right" }}>
                        <button
                          type="button"
                          onClick={() => setSelectedTrx(trx)}
                          className="tx-btn-secondary"
                          style={{
                            padding: "5px 12px",
                            fontSize: "11.5px",
                            fontWeight: 600,
                            borderRadius: "6px",
                            background: "#FFFFFF",
                            border: "1.5px solid #CBD5E1",
                            color: "#0F172A",
                            cursor: "pointer",
                            display: "inline-block",
                          }}
                        >
                          Detail
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Modal Popup Ringkasan Transaksi */}
      {selectedTrx && (
        <div
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: "rgba(15, 23, 42, 0.65)",
            backdropFilter: "blur(3px)",
            zIndex: 9999,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "20px",
          }}
          onClick={() => setSelectedTrx(null)}
        >
          <div
            style={{
              backgroundColor: "#FFFFFF",
              borderRadius: "16px",
              width: "100%",
              maxWidth: "640px",
              maxHeight: "90vh",
              display: "flex",
              flexDirection: "column",
              boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.25)",
              overflow: "hidden",
              border: "1px solid #E2E8F0",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header Modal */}
            <div
              style={{
                padding: "20px 24px",
                borderBottom: "1.5px solid #F1F5F9",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                background: "#F8FAFC",
              }}
            >
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "4px" }}>
                  <span
                    style={{
                      fontSize: "11px",
                      fontWeight: 700,
                      color: "#0284C7",
                      letterSpacing: "0.5px",
                      textTransform: "uppercase",
                    }}
                  >
                    Ringkasan Transaksi
                  </span>
                  <span
                    style={{
                      padding: "2px 8px",
                      borderRadius: "12px",
                      fontSize: "10.5px",
                      fontWeight: 700,
                      background: selectedTrx.jenis === "sewa" ? "#EFF6FF" : "#F0FDF4",
                      color: selectedTrx.jenis === "sewa" ? "#1D4ED8" : "#166534",
                    }}
                  >
                    {selectedTrx.jenis === "sewa" ? "Penyewaan" : "Penjualan"}
                  </span>
                  <span
                    style={{
                      padding: "2px 8px",
                      borderRadius: "12px",
                      fontSize: "10.5px",
                      fontWeight: 700,
                      background: "#DCFCE7",
                      color: "#166534",
                    }}
                  >
                    • {selectedTrx.status}
                  </span>
                </div>
                <h3
                  style={{
                    margin: 0,
                    fontSize: "20px",
                    fontWeight: 800,
                    color: "#0F172A",
                    fontFamily: "monospace",
                    letterSpacing: "-0.3px",
                  }}
                >
                  {selectedTrx.kode}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTrx(null)}
                style={{
                  background: "#F1F5F9",
                  border: "none",
                  borderRadius: "50%",
                  width: "34px",
                  height: "34px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer",
                  color: "#64748B",
                  fontSize: "16px",
                  fontWeight: 700,
                }}
                title="Tutup Ringkasan"
              >
                ✕
              </button>
            </div>

            {/* Body Modal */}
            <div
              style={{
                padding: "24px",
                overflowY: "auto",
                flex: 1,
                display: "flex",
                flexDirection: "column",
                gap: "18px",
              }}
            >
              {/* Info Pelanggan & Waktu */}
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: "16px",
                  padding: "16px",
                  background: "#F8FAFC",
                  borderRadius: "10px",
                  border: "1px solid #E2E8F0",
                }}
              >
                <div>
                  <div
                    style={{
                      fontSize: "11px",
                      color: "#64748B",
                      fontWeight: 700,
                      textTransform: "uppercase",
                      marginBottom: "4px",
                    }}
                  >
                    Pelanggan
                  </div>
                  <div style={{ fontWeight: 700, color: "#0F172A", fontSize: "14px" }}>
                    {pelanggan.nama}
                  </div>
                  <div style={{ color: "#475569", fontSize: "12.5px", marginTop: "2px" }}>
                    {pelanggan.telepon}
                  </div>
                  {pelanggan.alamat && pelanggan.alamat !== "-" && (
                    <div style={{ color: "#64748B", fontSize: "11.5px", marginTop: "3px" }}>
                      {pelanggan.alamat}
                    </div>
                  )}
                </div>

                <div>
                  <div
                    style={{
                      fontSize: "11px",
                      color: "#64748B",
                      fontWeight: 700,
                      textTransform: "uppercase",
                      marginBottom: "4px",
                    }}
                  >
                    {selectedTrx.jenis === "sewa" ? "Periode Sewa" : "Tanggal Pembelian"}
                  </div>
                  <div style={{ fontWeight: 700, color: "#0F172A", fontSize: "13.5px" }}>
                    {selectedTrx.tanggal}
                  </div>
                  {selectedTrx.durasi && (
                    <div style={{ color: "#0284C7", fontSize: "12px", fontWeight: 600, marginTop: "2px" }}>
                      Durasi: {selectedTrx.durasi}
                    </div>
                  )}
                  <div style={{ color: "#64748B", fontSize: "11.5px", marginTop: "4px" }}>
                    Petugas: {selectedTrx.petugas || "Admin Toko"}
                  </div>
                </div>
              </div>

              {/* Rincian Item Barang */}
              <div>
                <div
                  style={{
                    fontSize: "12px",
                    fontWeight: 700,
                    color: "#334155",
                    textTransform: "uppercase",
                    letterSpacing: "0.5px",
                    marginBottom: "8px",
                  }}
                >
                  {selectedTrx.jenis === "sewa" ? "Daftar Item Disewa" : "Daftar Item Dibeli"}
                </div>
                <div style={{ border: "1px solid #E2E8F0", borderRadius: "10px", overflow: "hidden" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "12.5px" }}>
                    <thead>
                      <tr style={{ background: "#F1F5F9", color: "#475569", fontSize: "11px", fontWeight: 700 }}>
                        <th style={{ padding: "10px 14px", textAlign: "left" }}>NAMA BARANG</th>
                        <th style={{ padding: "10px 14px", textAlign: "center", width: "70px" }}>JUMLAH</th>
                        <th style={{ padding: "10px 14px", textAlign: "right", width: "120px" }}>
                          {selectedTrx.jenis === "sewa" ? "TARIF / HARI" : "HARGA SATUAN"}
                        </th>
                        <th style={{ padding: "10px 14px", textAlign: "right", width: "120px" }}>SUBTOTAL</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedTrx.rincianItems && selectedTrx.rincianItems.length > 0 ? (
                        selectedTrx.rincianItems.map((item, i) => (
                          <tr
                            key={i}
                            style={{
                              borderBottom:
                                i < selectedTrx.rincianItems!.length - 1 ? "1px solid #F1F5F9" : "none",
                            }}
                          >
                            <td style={{ padding: "10px 14px", fontWeight: 600, color: "#0F172A" }}>
                              {item.nama}
                            </td>
                            <td style={{ padding: "10px 14px", textAlign: "center", color: "#475569" }}>
                              {item.qty} pcs
                            </td>
                            <td style={{ padding: "10px 14px", textAlign: "right", color: "#64748B" }}>
                              Rp {(item.tarif || 0).toLocaleString("id-ID")}
                            </td>
                            <td style={{ padding: "10px 14px", textAlign: "right", fontWeight: 700, color: "#0F172A" }}>
                              Rp {item.subtotal.toLocaleString("id-ID")}
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={4} style={{ padding: "12px 14px", color: "#0F172A" }}>
                            <div style={{ fontWeight: 600 }}>{selectedTrx.items}</div>
                            <div style={{ fontSize: "11.5px", color: "#64748B", marginTop: "2px" }}>
                              Rincian item transaksi sewa/jual.
                            </div>
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Ringkasan Pembayaran & Jaminan */}
              <div
                style={{
                  background: "#F8FAFC",
                  borderRadius: "10px",
                  border: "1px solid #E2E8F0",
                  padding: "16px",
                }}
              >
                <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                  {selectedTrx.jenis === "sewa" && selectedTrx.jaminan && (
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: "12.5px" }}>
                      <span style={{ color: "#64748B" }}>Jaminan Fisik:</span>
                      <span style={{ fontWeight: 600, color: "#0F172A" }}>{selectedTrx.jaminan}</span>
                    </div>
                  )}
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: "12.5px" }}>
                    <span style={{ color: "#64748B" }}>Metode Pembayaran:</span>
                    <span style={{ fontWeight: 600, color: "#0F172A" }}>
                      {selectedTrx.metodePembayaran || "Tunai / Cash"}
                    </span>
                  </div>
                  {selectedTrx.jenis === "sewa" && selectedTrx.dp !== undefined && (
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: "12.5px" }}>
                      <span style={{ color: "#64748B" }}>Uang Muka (DP):</span>
                      <span style={{ fontWeight: 600, color: "#0F172A" }}>
                        Rp {selectedTrx.dp.toLocaleString("id-ID")}
                      </span>
                    </div>
                  )}
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      fontSize: "14px",
                      fontWeight: 800,
                      color: "#0F172A",
                      paddingTop: "10px",
                      borderTop: "1.5px dashed #CBD5E1",
                      marginTop: "4px",
                    }}
                  >
                    <span>Total Pembayaran:</span>
                    <span style={{ color: "#0284C7", fontSize: "17px" }}>
                      Rp {selectedTrx.total.toLocaleString("id-ID")}
                    </span>
                  </div>
                </div>
                {selectedTrx.catatan && (
                  <div
                    style={{
                      marginTop: "12px",
                      padding: "8px 12px",
                      background: "#FFFFFF",
                      borderRadius: "6px",
                      border: "1px solid #E2E8F0",
                      fontSize: "12px",
                      color: "#475569",
                    }}
                  >
                    <strong>Catatan Transaksi:</strong> {selectedTrx.catatan}
                  </div>
                )}
              </div>
            </div>

            {/* Footer Modal */}
            <div
              style={{
                padding: "16px 24px",
                borderTop: "1.5px solid #F1F5F9",
                background: "#F8FAFC",
                display: "flex",
                justifyContent: "flex-end",
                alignItems: "center",
              }}
            >
              <button
                type="button"
                onClick={() => setSelectedTrx(null)}
                className="tx-btn-primary"
                style={{
                  padding: "9px 24px",
                  fontSize: "13px",
                  fontWeight: 700,
                  borderRadius: "8px",
                  cursor: "pointer",
                }}
              >
                Tutup Ringkasan
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

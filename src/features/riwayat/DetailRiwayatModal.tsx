// src/features/riwayat/DetailRiwayatModal.tsx
"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { EntitasAktivitas, RiwayatAktivitasRecord } from "./types";

interface DetailRiwayatModalProps {
  record: RiwayatAktivitasRecord | null;
  role: "admin" | "owner";
  jenisLabelMap: Record<RiwayatAktivitasRecord["jenis"], string>;
  onClose: () => void;
}

function resolveEntityRoute(
  entitas: EntitasAktivitas,
  role: "admin" | "owner",
  kode: string,
  dataSudahDihapus?: boolean
): string | null {
  if (dataSudahDihapus || !kode || kode === "—") return null;
  const prefix = role === "owner" ? "/owner" : "/admin";

  switch (entitas) {
    case "booking":
      return `${prefix}/booking`;
    case "transaksi_sewa":
      return `${prefix}/transaksi/sewa`;
    case "transaksi_jual":
      return `${prefix}/transaksi/jual`;
    case "pengembalian":
      return `${prefix}/pengembalian`;
    case "unit_barang":
      return `${prefix}/stok`;
    case "pengeluaran":
      return `${prefix}/pengeluaran`;
    case "pelanggan":
      return `${prefix}/pelanggan/${encodeURIComponent(kode)}`;
    case "pengguna":
      return role === "owner" ? "/owner/pengguna" : null;
    case "autentikasi":
    default:
      return null;
  }
}

export function DetailRiwayatModal({
  record,
  role,
  jenisLabelMap,
  onClose,
}: DetailRiwayatModalProps) {
  useEffect(() => {
    if (!record) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [record, onClose]);

  if (!record) return null;

  const targetHref = resolveEntityRoute(
    record.entitas,
    role,
    record.dataTerkaitKode,
    record.dataSudahDihapus
  );

  return (
    <div className="rwy-modal-overlay" onClick={onClose}>
      <div className="rwy-modal" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="rwy-modal-header">
          <div>
            <div className="rwy-modal-badges">
              <span className="rwy-badge" style={{ marginBottom: 0 }}>
                DETAIL RIWAYAT AKTIVITAS
              </span>
              <span className={`rwy-pill ${record.jenis}`}>
                <span className="rwy-pill-dot" />
                {jenisLabelMap[record.jenis]}
              </span>
            </div>
            <h2 className="rwy-modal-title">
              {record.entitasLabel}
              {record.dataTerkaitKode && record.dataTerkaitKode !== "—"
                ? ` · ${record.dataTerkaitKode}`
                : ""}
            </h2>
          </div>
          <button
            type="button"
            className="rwy-modal-close"
            onClick={onClose}
            aria-label="Tutup detail riwayat"
          >
            ✕
          </button>
        </div>

        {/* Body */}
        <div className="rwy-modal-body">
          <div className="rwy-modal-meta-box">
            <div className="rwy-meta-item">
              <span className="rwy-meta-label">Waktu Aktivitas</span>
              <span className="rwy-meta-val">{record.waktuLengkap}</span>
            </div>

            <div className="rwy-meta-item">
              <span className="rwy-meta-label">Pengguna</span>
              <span className="rwy-meta-val">
                {record.penggunaNama}
                <span className="rwy-role-tag">
                  {record.penggunaPeran === "owner" ? "Owner" : "Admin"}
                </span>
              </span>
            </div>

            <div className="rwy-meta-item">
              <span className="rwy-meta-label">Modul / Entitas</span>
              <span className="rwy-meta-val">{record.entitasLabel}</span>
            </div>

            <div className="rwy-meta-item">
              <span className="rwy-meta-label">Data Terkait</span>
              <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: "6px" }}>
                {targetHref ? (
                  <Link
                    href={targetHref}
                    className="rwy-ref-code"
                    style={{ textDecoration: "underline" }}
                    onClick={onClose}
                  >
                    {record.dataTerkaitKode} →
                  </Link>
                ) : (
                  <span className="rwy-ref-code" style={{ color: "var(--k)" }}>
                    {record.dataTerkaitKode || "—"}
                  </span>
                )}
                {record.dataSudahDihapus && (
                  <span className="rwy-deleted-tag">
                    Data telah dihapus · riwayat tetap dipertahankan
                  </span>
                )}
              </div>
            </div>

            <div className="rwy-meta-item" style={{ gridColumn: "1 / -1" }}>
              <span className="rwy-meta-label">Keterangan</span>
              <span className="rwy-meta-val" style={{ fontWeight: 500 }}>
                {record.keterangan}
              </span>
            </div>
          </div>

          {record.alasan && (
            <div className="rwy-modal-reason">
              <strong>Alasan {jenisLabelMap[record.jenis]}:</strong> {record.alasan}
            </div>
          )}

          {record.perubahan && record.perubahan.length > 0 && (
            <div className="rwy-modal-diff-wrap">
              <div className="rwy-modal-diff-head">Perbandingan Data (Sebelum &amp; Sesudah)</div>
              <div className="rwy-table-wrap">
                <table className="rwy-table" style={{ minWidth: "480px" }}>
                  <thead>
                    <tr>
                      <th>ATRIBUT</th>
                      <th>SEBELUM</th>
                      <th>SESUDAH</th>
                    </tr>
                  </thead>
                  <tbody>
                    {record.perubahan.map((row, idx) => (
                      <tr key={idx}>
                        <td style={{ fontWeight: 600 }}>{row.field}</td>
                        <td style={{ color: "var(--n600)" }}>{row.sebelum}</td>
                        <td style={{ fontWeight: 600, color: "var(--acc-t)" }}>{row.sesudah}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="rwy-info-banner">
            Catatan riwayat aktivitas bersifat permanen (hanya dapat dilihat) dan tidak dapat
            diubah maupun dihapus.
          </div>
        </div>

        {/* Footer */}
        <div className="rwy-modal-footer">
          <button type="button" className="btn pri" onClick={onClose}>
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}

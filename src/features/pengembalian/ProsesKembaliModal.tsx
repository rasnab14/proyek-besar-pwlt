// src/features/pengembalian/ProsesKembaliModal.tsx
"use client";

import React, { useState, useEffect } from "react";
import { TransaksiSewaRecord, StatusPengembalian } from "@/features/transaksi-sewa/types";
import "@/features/transaksi-sewa/transaksi.css";
import { selesaikanPengembalianAsync, hitungMasaSewa } from "./pengembalianStore";
import "./pengembalian.css";

interface ProsesKembaliModalProps {
  record: TransaksiSewaRecord | null;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export function ProsesKembaliModal({
  record,
  isOpen,
  onClose,
  onSuccess,
}: ProsesKembaliModalProps) {
  const initialTracking = record
    ? hitungMasaSewa(record.tglSelesai, record.statusPengembalian)
    : null;

  const [statusKembali, setStatusKembali] = useState<StatusPengembalian>("seluruhnya");
  const [dendaNominal, setDendaNominal] = useState<number>(0);
  const [dendaKet, setDendaKet] = useState<string>(() =>
    initialTracking?.statusMasaSewa === "terlambat"
      ? `Denda keterlambatan ${initialTracking.hariTerlambat} hari`
      : ""
  );
  const [kembalikanJaminan, setKembalikanJaminan] = useState<boolean>(true);
  const [catatan, setCatatan] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !record) return null;

  const tracking = hitungMasaSewa(record.tglSelesai, record.statusPengembalian);
  const isLanjutan = record.statusPengembalian === "sebagian";
  const jaminanLabel = record.jaminanFisik || "Belum dicatat";

  const handleChangeStatus = (nextStatus: StatusPengembalian) => {
    setStatusKembali(nextStatus);
    setKembalikanJaminan(nextStatus === "seluruhnya");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      await selesaikanPengembalianAsync(record.id, {
        statusPengembalian: statusKembali,
        biayaTambahan: dendaNominal,
        biayaTambahanKet: dendaKet,
        catatan,
        kembalikanJaminan,
      });
      onSuccess();
      onClose();
    } catch (err) {
      console.error("Gagal memproses pengembalian:", err);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="tx-modal-overlay" onClick={onClose}>
      <div
        className="tx-modal-container"
        style={{ maxWidth: "580px" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="tx-modal-header">
          <div>
            <h2 className="tx-modal-title">
              {isLanjutan ? "Lanjutkan Pengembalian Barang" : "Formulir Pengembalian Barang"}
            </h2>
            <p className="ret-modal-subtitle">
              Pemeriksaan fisik unit kembali, biaya tambahan, dan pelepasan jaminan ·{" "}
              <strong>{record.kode}</strong>
            </p>
          </div>
          <button
            type="button"
            className="tx-modal-close"
            onClick={onClose}
            aria-label="Tutup modal pengembalian"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="ret-modal-form">
          <div className="tx-modal-body">
            {isLanjutan && (
              <div className="ret-partial-banner">
                <span>
                  <strong>Pengembalian Bertahap:</strong> Transaksi ini sebelumnya berstatus{" "}
                  <em>Dikembalikan Sebagian</em>. Periksa sisa unit yang masih berada di pelanggan
                  untuk menuntaskan pengembalian.
                  {record.biayaTambahan && record.biayaTambahan > 0
                    ? ` Biaya tambahan tercatat sebelumnya: Rp ${record.biayaTambahan.toLocaleString("id-ID")}.`
                    : ""}
                </span>
              </div>
            )}

            {/* Ringkasan Penyewa & Jaminan */}
            <div className="ret-summary-box">
              <div className="ret-summary-row">
                <span className="ret-summary-label">Penyewa</span>
                <span className="ret-summary-val">
                  {record.pelanggan.nama} ({record.pelanggan.telepon})
                </span>
              </div>
              <div className="ret-summary-row">
                <span className="ret-summary-label">Barang di Pelanggan</span>
                <span className="ret-summary-val">
                  {record.barangDiPelanggan ||
                    record.items?.map((it) => `${it.nama} ×${it.jumlah}`).join(", ") ||
                    "-"}
                </span>
              </div>
              <div className="ret-summary-row">
                <span className="ret-summary-label">Jadwal Kembali</span>
                <span className="ret-summary-val">
                  {record.tglKembaliDisplay || record.tglSelesai}
                </span>
              </div>
              <div className="ret-summary-row">
                <span className="ret-summary-label">Status Waktu</span>
                <span className="tx-dot-badge">
                  <span className={`tx-dot ${tracking.badgeClass}`} />
                  {tracking.badgeLabel}
                </span>
              </div>
              <div className="ret-summary-row">
                <span className="ret-summary-label">Jaminan Tersimpan</span>
                <span className="ret-summary-val highlight">{jaminanLabel}</span>
              </div>
            </div>

            {/* Kondisi Pengembalian Barang */}
            <div className="ret-field">
              <label className="ret-label">Kondisi Pengembalian Barang</label>
              <div className="ret-radio-group">
                <label
                  className={`ret-radio-card ${
                    statusKembali === "seluruhnya" ? "active" : ""
                  }`}
                >
                  <input
                    type="radio"
                    name="statusKembali"
                    checked={statusKembali === "seluruhnya"}
                    onChange={() => handleChangeStatus("seluruhnya")}
                  />
                  <div>
                    <span className="ret-radio-title">Dikembalikan Seluruhnya</span>
                    <span className="ret-radio-desc">
                      Semua unit lengkap &amp; transaksi pengembalian selesai.
                    </span>
                  </div>
                </label>

                <label
                  className={`ret-radio-card ${
                    statusKembali === "sebagian" ? "active" : ""
                  }`}
                >
                  <input
                    type="radio"
                    name="statusKembali"
                    checked={statusKembali === "sebagian"}
                    onChange={() => handleChangeStatus("sebagian")}
                  />
                  <div>
                    <span className="ret-radio-title">Dikembalikan Sebagian</span>
                    <span className="ret-radio-desc">
                      Masih ada sisa unit di pelanggan untuk tahap berikutnya.
                    </span>
                  </div>
                </label>
              </div>
            </div>

            {/* Biaya Tambahan / Denda */}
            <div className="ret-field">
              <label className="ret-label">Biaya Tambahan / Denda (Jika Ada)</label>
              <div className="ret-input-prefix-wrap">
                <span className="ret-input-prefix">Rp</span>
                <input
                  type="number"
                  min="0"
                  step="5000"
                  value={dendaNominal}
                  onChange={(e) => setDendaNominal(Math.max(0, Number(e.target.value) || 0))}
                  placeholder="0"
                />
              </div>
              <p className="ret-hint">
                Masukkan nominal secara manual sesuai ketentuan toko (isi 0 jika tidak ada denda).
              </p>
              {dendaNominal > 0 && (
                <input
                  type="text"
                  className="tx-input"
                  value={dendaKet}
                  onChange={(e) => setDendaKet(e.target.value)}
                  placeholder="Alasan biaya tambahan (keterlambatan / kerusakan / kehilangan)..."
                />
              )}
            </div>

            {/* Checkbox Jaminan */}
            <label className="ret-jaminan-check">
              <input
                type="checkbox"
                checked={kembalikanJaminan}
                onChange={(e) => setKembalikanJaminan(e.target.checked)}
              />
              <span>
                Serahkan kembali jaminan fisik (<strong>{jaminanLabel}</strong>) kepada pelanggan
              </span>
            </label>

            {/* Catatan Pemeriksaan */}
            <div className="ret-field">
              <label className="ret-label">Catatan Pemeriksaan Unit (Opsional)</label>
              <textarea
                className="tx-input"
                rows={2}
                value={catatan}
                onChange={(e) => setCatatan(e.target.value)}
                placeholder="Contoh: Unit lengkap, bersih, siap masuk antrean cuci/persiapan..."
              />
            </div>
          </div>

          <div className="tx-modal-footer">
            <button
              type="button"
              className="tx-btn-secondary"
              onClick={onClose}
              disabled={isSubmitting}
            >
              Batal
            </button>
            <button type="submit" className="tx-btn-primary" disabled={isSubmitting}>
              {isSubmitting
                ? "Menyimpan..."
                : statusKembali === "sebagian"
                  ? "Simpan Pengembalian Sebagian"
                  : "Simpan & Selesaikan Pengembalian"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

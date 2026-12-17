// src/features/pengembalian/ProsesKembaliModal.tsx
"use client";

import React, { useState, useEffect } from "react";
import {
  MetodePembayaran,
  TransaksiSewaRecord,
  StatusPengembalian,
} from "@/features/transaksi-sewa/types";
import type { KondisiKembaliDb, KondisiSetelahDb } from "@/features/transaksi-sewa/rentalSupabase";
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
  const [biayaDibayarSekarang, setBiayaDibayarSekarang] = useState<boolean>(true);
  const [metodeBiaya, setMetodeBiaya] = useState<MetodePembayaran>("tunai");
  const [kondisiUnit, setKondisiUnit] = useState<KondisiKembaliDb>("baik");
  const [kondisiSetelah, setKondisiSetelah] = useState<KondisiSetelahDb>("tersedia");
  const pendingUnits = (record?.assignedUnits || []).filter((u) => !u.waktuKembali);
  const [selectedSewaUnitIds, setSelectedSewaUnitIds] = useState<string[]>(() =>
    pendingUnits.slice(0, Math.max(1, Math.floor(pendingUnits.length / 2))).map((u) => u.sewaUnitId)
  );
  const [catatan, setCatatan] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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

  const handleChangeKondisiUnit = (nextKondisi: KondisiKembaliDb) => {
    setKondisiUnit(nextKondisi);
    if (nextKondisi === "perlu_cuci") setKondisiSetelah("dicuci");
    else if (nextKondisi === "perlu_persiapan") setKondisiSetelah("persiapan");
    else if (nextKondisi === "rusak" || nextKondisi === "hilang" || nextKondisi === "tidak_lengkap")
      setKondisiSetelah("rusak");
    else setKondisiSetelah("tersedia");
  };

  const toggleUnitReturn = (sewaUnitId: string) => {
    setSelectedSewaUnitIds((prev) =>
      prev.includes(sewaUnitId) ? prev.filter((id) => id !== sewaUnitId) : [...prev, sewaUnitId]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (statusKembali === "sebagian" && pendingUnits.length > 0 && selectedSewaUnitIds.length === 0) {
      setErrorMsg("Pilih minimal 1 unit yang dikembalikan pada tahap ini.");
      return;
    }
    setIsSubmitting(true);
    try {
      await selesaikanPengembalianAsync(record.id, {
        statusPengembalian: statusKembali,
        biayaTambahan: dendaNominal,
        biayaTambahanKet: dendaKet,
        biayaTambahanDibayar: biayaDibayarSekarang,
        metodeBiayaTambahan: metodeBiaya,
        kondisiUnit,
        kondisiSetelah,
        returnedSewaUnitIds:
          statusKembali === "sebagian"
            ? selectedSewaUnitIds.map((id) => Number(id)).filter((n) => Number.isFinite(n) && n > 0)
            : undefined,
        catatan,
        kembalikanJaminan,
      });
      onSuccess();
      onClose();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Gagal memproses pengembalian ke database.";
      setErrorMsg(message);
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
          {errorMsg && (
            <div
              role="alert"
              style={{
                margin: "12px 20px 0",
                padding: "10px 14px",
                borderRadius: "8px",
                background: "#FEF2F2",
                border: "1px solid #FECACA",
                color: "#B91C1C",
                fontSize: "13px",
                fontWeight: 500,
              }}
            >
              {errorMsg}
            </div>
          )}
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

            {statusKembali === "sebagian" && pendingUnits.length > 0 && (
              <div className="ret-field">
                <label className="ret-label">Pilih Unit yang Dikembalikan Sekarang</label>
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "6px",
                    maxHeight: "140px",
                    overflowY: "auto",
                    padding: "10px",
                    borderRadius: "8px",
                    border: "1px solid #E2E8F0",
                    background: "#F8FAFC",
                  }}
                >
                  {pendingUnits.map((u) => (
                    <label
                      key={u.sewaUnitId}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "8px",
                        fontSize: "12.5px",
                        cursor: "pointer",
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={selectedSewaUnitIds.includes(u.sewaUnitId)}
                        onChange={() => toggleUnitReturn(u.sewaUnitId)}
                      />
                      <span className="tx-mono" style={{ fontWeight: 700 }}>
                        {u.kodeUnit}
                      </span>
                      <span style={{ color: "#475569" }}>— {u.namaBarang}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}

            {/* Kondisi Fisik Unit Saat Kembali */}
            <div className="ret-field">
              <label className="ret-label">Kondisi Fisik Unit Kembali</label>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                <div>
                  <select
                    className="tx-input"
                    value={kondisiUnit}
                    onChange={(e) => handleChangeKondisiUnit(e.target.value as KondisiKembaliDb)}
                  >
                    <option value="baik">Baik &amp; Lengkap</option>
                    <option value="perlu_cuci">Perlu Cuci</option>
                    <option value="perlu_persiapan">Perlu Persiapan</option>
                    <option value="rusak">Rusak</option>
                    <option value="tidak_lengkap">Tidak Lengkap</option>
                    <option value="hilang">Hilang</option>
                  </select>
                </div>
                <div>
                  <select
                    className="tx-input"
                    value={kondisiSetelah}
                    onChange={(e) => setKondisiSetelah(e.target.value as KondisiSetelahDb)}
                  >
                    <option value="tersedia">Status Unit: Tersedia</option>
                    <option value="dicuci">Status Unit: Dicuci</option>
                    <option value="persiapan">Status Unit: Persiapan</option>
                    <option value="perawatan">Status Unit: Perawatan</option>
                    <option value="rusak">Status Unit: Rusak</option>
                  </select>
                </div>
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
                <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginTop: "6px" }}>
                  <input
                    type="text"
                    className="tx-input"
                    value={dendaKet}
                    onChange={(e) => setDendaKet(e.target.value)}
                    placeholder="Alasan biaya tambahan (keterlambatan / kerusakan / kehilangan)..."
                  />
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "10px",
                      flexWrap: "wrap",
                      padding: "8px 10px",
                      borderRadius: "8px",
                      background: "#F8FAFC",
                      border: "1px solid #E2E8F0",
                    }}
                  >
                    <label
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "8px",
                        fontSize: "12.5px",
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={biayaDibayarSekarang}
                        onChange={(e) => setBiayaDibayarSekarang(e.target.checked)}
                      />
                      <span>Sudah dibayar pelanggan sekarang</span>
                    </label>
                    {biayaDibayarSekarang && (
                      <select
                        className="tx-select"
                        style={{ padding: "5px 10px", fontSize: "12.5px" }}
                        value={metodeBiaya}
                        onChange={(e) => setMetodeBiaya(e.target.value as MetodePembayaran)}
                      >
                        <option value="tunai">Tunai</option>
                        <option value="qris">QRIS</option>
                        <option value="transfer">Transfer Bank</option>
                      </select>
                    )}
                  </div>
                </div>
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

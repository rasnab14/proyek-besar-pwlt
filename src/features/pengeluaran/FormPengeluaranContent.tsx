// src/features/pengeluaran/FormPengeluaranContent.tsx
"use client";

import React, { useState, useMemo, useEffect, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  KategoriPengeluaran,
  MetodeBayarBiaya,
  PengeluaranRecord,
  StatusBayarBiaya,
} from "./types";
import {
  ensurePengeluaranHydrated,
  subscribePengeluaran,
  getPengeluaranSnapshot,
  getPengeluaranServerSnapshot,
  subscribeKategoriPengeluaran,
  getKategoriPengeluaranSnapshot,
  getKategoriPengeluaranServerSnapshot,
  saveOrUpdatePengeluaranAsync,
  deletePengeluaranAsync,
} from "./pengeluaranStore";
import { getPengeluaranLampiranSignedUrl } from "./pengeluaranSupabase";
import "./pengeluaran.css";

interface FormPengeluaranContentProps {
  role: "admin" | "owner";
}

interface InnerProps {
  role: "admin" | "owner";
  existingRecord: PengeluaranRecord | null;
  kategoriList: KategoriPengeluaran[];
  listPath: string;
}

function FormPengeluaranInner({
  role,
  existingRecord,
  kategoriList,
  listPath,
}: InnerProps) {
  const router = useRouter();
  const isEdit = Boolean(existingRecord);
  const todayIso = new Date().toISOString().split("T")[0];

  const availableCategories = useMemo(() => {
    const active = kategoriList.filter((k) => k.aktif);
    if (
      existingRecord &&
      !active.some((k) => k.id === existingRecord.kategoriId)
    ) {
      return [
        ...active,
        {
          id: existingRecord.kategoriId,
          nama: `${existingRecord.kategoriNama} (Nonaktif)`,
          aktif: false,
        },
      ];
    }
    return active;
  }, [kategoriList, existingRecord]);

  const [keterangan, setKeterangan] = useState(existingRecord?.keterangan || "");
  const [kategoriId, setKategoriId] = useState(
    existingRecord?.kategoriId || availableCategories[0]?.id || ""
  );
  const [tanggal, setTanggal] = useState(existingRecord?.tanggal || todayIso);
  const [nominalInput, setNominalInput] = useState(
    existingRecord ? String(existingRecord.nominal) : ""
  );
  // Default status saat catat baru adalah "sudah_dibayar" agar praktis di operasional toko
  const [statusBayar, setStatusBayar] = useState<StatusBayarBiaya>(
    existingRecord?.statusBayar || "sudah_dibayar"
  );
  const [metode, setMetode] = useState<MetodeBayarBiaya>(
    existingRecord?.metode || "Tunai"
  );
  const [tglBayar, setTglBayar] = useState(
    existingRecord?.tglBayar || existingRecord?.tanggal || todayIso
  );
  const [jatuhTempo, setJatuhTempo] = useState(existingRecord?.jatuhTempo || "");
  const [catatan, setCatatan] = useState(existingRecord?.catatan || "");
  const [lampiranNama, setLampiranNama] = useState(existingRecord?.lampiranNama || "");
  const [lampiranFile, setLampiranFile] = useState<File | null>(null);
  const [clearLampiran, setClearLampiran] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const effectiveKategoriId = availableCategories.some((k) => k.id === kategoriId)
    ? kategoriId
    : availableCategories[0]?.id || "";

  const numericNominal = Number(nominalInput.replace(/\D/g, "")) || 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setSavedMsg(null);

    if (!keterangan.trim()) {
      setErrorMsg("Nama / keterangan pengeluaran wajib diisi.");
      return;
    }
    if (!effectiveKategoriId) {
      setErrorMsg("Pilih kategori pengeluaran terlebih dahulu.");
      return;
    }
    if (!tanggal) {
      setErrorMsg("Tanggal pengeluaran wajib diisi.");
      return;
    }
    if (numericNominal <= 0) {
      setErrorMsg("Nominal pengeluaran harus lebih dari Rp 0.");
      return;
    }

    const selectedKat = kategoriList.find((k) => k.id === effectiveKategoriId);
    const kategoriNama = selectedKat?.nama || existingRecord?.kategoriNama || "Operasional";

    setErrorMsg(null);
    setIsSubmitting(true);
    try {
      const res = await saveOrUpdatePengeluaranAsync(
        {
          id: existingRecord?.id,
          keterangan: keterangan.trim(),
          kategoriId: effectiveKategoriId,
          kategoriNama,
          tanggal,
          nominal: numericNominal,
          statusBayar,
          metode: statusBayar === "sudah_dibayar" ? metode : undefined,
          tglBayar: statusBayar === "sudah_dibayar" ? tglBayar || tanggal : undefined,
          jatuhTempo: statusBayar === "belum_dibayar" && jatuhTempo ? jatuhTempo : undefined,
          catatan: catatan.trim() || undefined,
          lampiranNama: lampiranNama || undefined,
          lampiranFile,
          clearLampiran,
        },
        role
      );

      setLampiranFile(null);
      setClearLampiran(false);
      setSavedMsg(
        isEdit
          ? `Perubahan pada "${res.record.keterangan}" berhasil disimpan.`
          : `Pengeluaran "${res.record.keterangan}" berhasil dicatat.`
      );
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal menyimpan pengeluaran ke database.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!existingRecord || isSubmitting) return;
    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await deletePengeluaranAsync(existingRecord.id);
      if (!res.ok) {
        setErrorMsg(res.error || "Gagal menghapus pengeluaran.");
        setIsSubmitting(false);
        return;
      }
      router.push(listPath);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal menghapus pengeluaran.");
      setIsSubmitting(false);
    }
  };

  return (
    <div className="pgl-page">
      <div className="pgl-header">
        <div>
          <span className="pgl-badge">
            {isEdit ? "PENGELUARAN / UBAH" : "PENGELUARAN / CATAT"}
          </span>
          <h1 className="pgl-title">
            {isEdit ? "Catat / Ubah Pengeluaran" : "Catat Pengeluaran"}
          </h1>
          <p className="pgl-subtitle">
            Catat biaya operasional, status pembayaran, serta catatan pendukung.
          </p>
        </div>

        <div className="pgl-header-actions">
          <Link href={listPath} className="btn" style={{ textDecoration: "none" }}>
            ← Kembali ke daftar
          </Link>
        </div>
      </div>

      {savedMsg && (
        <div className="pgl-success-banner">
          <span>{savedMsg}</span>
          <Link href={listPath} className="btn pri sm" style={{ textDecoration: "none" }}>
            Lihat daftar pengeluaran
          </Link>
        </div>
      )}

      <div className="pgl-form-grid">
        <form onSubmit={handleSubmit} className="pgl-form-card">
          {errorMsg && <div className="pgl-error-inline">{errorMsg}</div>}

          <div className="pgl-field">
            <label className="pgl-label">Nama / keterangan</label>
            <input
              type="text"
              className="pgl-input"
              value={keterangan}
              onChange={(e) => setKeterangan(e.target.value)}
              placeholder="Contoh: Deterjen & jasa cuci, Listrik toko..."
            />
          </div>

          <div className="pgl-field-row2">
            <div className="pgl-field">
              <label className="pgl-label">Kategori</label>
              <select
                className="pgl-select"
                value={effectiveKategoriId}
                onChange={(e) => setKategoriId(e.target.value)}
              >
                {availableCategories.length === 0 ? (
                  <option value="">Tidak ada kategori aktif</option>
                ) : (
                  availableCategories.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.nama}
                    </option>
                  ))
                )}
              </select>
              <p className="pgl-helper">
                Pilih dari kategori aktif. Kategori dapat dikelola lewat tombol Kelola kategori di
                daftar pengeluaran.
              </p>
            </div>

            <div className="pgl-field">
              <label className="pgl-label">Tanggal pengeluaran</label>
              <input
                type="date"
                className="pgl-input"
                value={tanggal}
                onChange={(e) => setTanggal(e.target.value)}
              />
            </div>
          </div>

          <div className="pgl-field-row2">
            <div className="pgl-field">
              <label className="pgl-label">Nominal (Rp)</label>
              <input
                type="number"
                min="0"
                step="1000"
                className="pgl-input"
                value={nominalInput}
                onChange={(e) => setNominalInput(e.target.value)}
                placeholder="Contoh: 240000"
              />
              {numericNominal > 0 && (
                <p className="pgl-helper">
                  Terformat: <strong>Rp {numericNominal.toLocaleString("id-ID")}</strong>
                </p>
              )}
            </div>
          </div>

          <div className="pgl-field">
            <label className="pgl-label">Status pembayaran</label>
            <div className="pgl-segmented">
              <button
                type="button"
                className={`pgl-seg-btn ${statusBayar === "sudah_dibayar" ? "active-paid" : ""}`}
                onClick={() => setStatusBayar("sudah_dibayar")}
              >
                Sudah dibayar
              </button>
              <button
                type="button"
                className={`pgl-seg-btn ${
                  statusBayar === "belum_dibayar" ? "active-unpaid" : ""
                }`}
                onClick={() => setStatusBayar("belum_dibayar")}
              >
                Belum dibayar
              </button>
            </div>
          </div>

          {statusBayar === "sudah_dibayar" ? (
            <div className="pgl-payment-box">
              <p className="pgl-helper">
                Dibayar penuh. Isi metode dan tanggal bayar. Status ini bisa diubah lagi kapan saja.
              </p>
              <div className="pgl-field-row2">
                <div className="pgl-field">
                  <label className="pgl-label">Metode pembayaran</label>
                  <select
                    className="pgl-select"
                    value={metode}
                    onChange={(e) => setMetode(e.target.value as MetodeBayarBiaya)}
                  >
                    <option value="Tunai">Tunai</option>
                    <option value="Transfer">Transfer</option>
                    <option value="QRIS">QRIS</option>
                  </select>
                </div>
                <div className="pgl-field">
                  <label className="pgl-label">Tanggal bayar</label>
                  <input
                    type="date"
                    className="pgl-input"
                    value={tglBayar}
                    onChange={(e) => setTglBayar(e.target.value)}
                  />
                </div>
              </div>
              <div className="pgl-payment-summary">
                <span>
                  Nominal <strong>Rp {numericNominal.toLocaleString("id-ID")}</strong>
                </span>
                <span>
                  Status <strong>Sudah dibayar</strong>
                </span>
              </div>
            </div>
          ) : (
            <div className="pgl-payment-box">
              <p className="pgl-helper">
                Dicatat sebagai pengeluaran belum dibayar (tagihan/utang operasional). Anda dapat
                menandai sudah dibayar kapan saja dari daftar pengeluaran.
              </p>
              <div className="pgl-field-row2">
                <div className="pgl-field">
                  <label className="pgl-label">Jatuh tempo (opsional)</label>
                  <input
                    type="date"
                    className="pgl-input"
                    value={jatuhTempo}
                    onChange={(e) => setJatuhTempo(e.target.value)}
                  />
                </div>
              </div>
              <div className="pgl-payment-summary">
                <span>
                  Nominal <strong>Rp {numericNominal.toLocaleString("id-ID")}</strong>
                </span>
                <span>
                  Status <strong>Belum dibayar</strong>
                </span>
              </div>
            </div>
          )}

          <div className="pgl-field">
            <label className="pgl-label">Informasi pendukung</label>
            <textarea
              className="pgl-textarea"
              value={catatan}
              onChange={(e) => setCatatan(e.target.value)}
              placeholder="Catatan tambahan, nama supplier/teknisi, atau rincian penggunaan..."
            />
          </div>

          <div className="pgl-field">
            <label className="pgl-label">Bukti / lampiran (opsional)</label>
            <div className="pgl-file-row">
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf,.jpg,.jpeg,.png,.webp,.pdf"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    if (file.size > 5 * 1024 * 1024) {
                      setErrorMsg("Ukuran lampiran maksimal 5 MB.");
                      e.target.value = "";
                      return;
                    }
                    setErrorMsg(null);
                    setLampiranFile(file);
                    setLampiranNama(file.name);
                    setClearLampiran(false);
                  }
                }}
              />
              {lampiranNama && (
                <span className="pgl-file-pill">
                  <span>{lampiranNama}</span>
                  {!lampiranFile && !clearLampiran && existingRecord?.lampiranPath && (
                    <button
                      type="button"
                      onClick={async () => {
                        const url =
                          existingRecord.lampiranSignedUrl ||
                          (await getPengeluaranLampiranSignedUrl(existingRecord.lampiranPath));
                        if (url) {
                          window.open(url, "_blank", "noopener,noreferrer");
                        } else {
                          setErrorMsg("Gagal membuat tautan lampiran dari Storage.");
                        }
                      }}
                      style={{
                        background: "none",
                        border: "none",
                        cursor: "pointer",
                        color: "#0284C7",
                        textDecoration: "underline",
                        fontWeight: 600,
                        fontSize: "12px",
                        padding: "0 4px",
                      }}
                    >
                      Lihat nota
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setLampiranNama("");
                      setLampiranFile(null);
                      setClearLampiran(true);
                    }}
                    style={{
                      background: "none",
                      border: "none",
                      cursor: "pointer",
                      color: "inherit",
                      fontWeight: 700,
                    }}
                    aria-label="Hapus lampiran"
                  >
                    ✕
                  </button>
                </span>
              )}
            </div>
            <p className="pgl-helper">
              Foto nota atau PDF. Tidak wajib untuk status Belum dibayar.
            </p>
          </div>

          <div className="pgl-form-footer">
            {isEdit && (
              <div>
                {confirmDelete ? (
                  <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                    <span style={{ fontSize: "12.5px", color: "var(--st-er-t)" }}>
                      Yakin hapus?
                    </span>
                    <button
                      type="button"
                      className="btn sm dng"
                      onClick={handleDelete}
                    >
                      Ya, Hapus
                    </button>
                    <button
                      type="button"
                      className="btn sm"
                      onClick={() => setConfirmDelete(false)}
                    >
                      Batal
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="btn dng"
                    onClick={() => setConfirmDelete(true)}
                  >
                    Hapus pengeluaran
                  </button>
                )}
              </div>
            )}

            <div className="pgl-form-footer-right">
              <Link href={listPath} className="btn" style={{ textDecoration: "none" }}>
                Batal
              </Link>
              <button type="submit" className="btn pri">
                {isEdit ? "Simpan perubahan" : "Simpan pengeluaran"}
              </button>
            </div>
          </div>
        </form>

        {/* Panel Riwayat Perubahan */}
        <aside className="pgl-history-card">
          <div>
            <h2 className="pgl-history-title">Riwayat perubahan</h2>
            <p className="pgl-helper" style={{ marginTop: "4px" }}>
              Perubahan data dicatat bersama pengguna yang mengubah.
            </p>
          </div>

          {existingRecord && existingRecord.riwayat.length > 0 ? (
            <div className="pgl-timeline">
              {existingRecord.riwayat.map((log) => (
                <div key={log.id} className="pgl-timeline-item">
                  <span className="pgl-timeline-dot" />
                  <div>
                    <div className="pgl-timeline-aksi">{log.aksi}</div>
                    <div className="pgl-timeline-meta">
                      {log.waktu} · {log.oleh}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="pgl-helper">
              Riwayat akan otomatis tercatat setelah pengeluaran disimpan.
            </p>
          )}
        </aside>
      </div>
    </div>
  );
}

export function FormPengeluaranContent({ role }: FormPengeluaranContentProps) {
  const searchParams = useSearchParams();
  const editId = searchParams.get("id") || "";

  useEffect(() => {
    void ensurePengeluaranHydrated();
  }, []);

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

  const existingRecord = useMemo(() => {
    if (!editId) return null;
    return pengeluaranList.find((p) => p.id === editId) || null;
  }, [editId, pengeluaranList]);

  const listPath = role === "owner" ? "/owner/pengeluaran" : "/admin/pengeluaran";

  return (
    <div className="main">
      <FormPengeluaranInner
        key={existingRecord?.id ?? "new"}
        role={role}
        existingRecord={existingRecord}
        kategoriList={kategoriList}
        listPath={listPath}
      />
    </div>
  );
}

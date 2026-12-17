// src/features/pengeluaran/KelolaKategoriModal.tsx
"use client";

import React, { useState, useEffect, useMemo, useSyncExternalStore } from "react";
import { KategoriPengeluaran } from "./types";
import {
  ensurePengeluaranHydrated,
  subscribeKategoriPengeluaran,
  getKategoriPengeluaranSnapshot,
  getKategoriPengeluaranServerSnapshot,
  subscribePengeluaran,
  getPengeluaranSnapshot,
  getPengeluaranServerSnapshot,
  addKategoriPengeluaranAsync,
  renameKategoriPengeluaranAsync,
  toggleAktifKategoriPengeluaranAsync,
  deleteKategoriPengeluaranAsync,
  restoreKategoriPengeluaranAsync,
} from "./pengeluaranStore";

interface KelolaKategoriModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function KelolaKategoriModal({ isOpen, onClose }: KelolaKategoriModalProps) {
  const kategoriList = useSyncExternalStore(
    subscribeKategoriPengeluaran,
    getKategoriPengeluaranSnapshot,
    getKategoriPengeluaranServerSnapshot
  );
  const pengeluaranList = useSyncExternalStore(
    subscribePengeluaran,
    getPengeluaranSnapshot,
    getPengeluaranServerSnapshot
  );

  const [newNama, setNewNama] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [deletedKat, setDeletedKat] = useState<KategoriPengeluaran | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    void ensurePengeluaranHydrated();
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [isOpen, onClose]);

  const usageMap = useMemo(() => {
    const map: Record<string, number> = {};
    pengeluaranList.forEach((p) => {
      map[p.kategoriId] = (map[p.kategoriId] || 0) + 1;
    });
    return map;
  }, [pengeluaranList]);

  if (!isOpen) return null;

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await addKategoriPengeluaranAsync(newNama);
    if (!res.ok) {
      setErrorMsg(res.error || "Gagal menambah kategori.");
      return;
    }
    setErrorMsg(null);
    setNewNama("");
  };

  const handleStartEdit = (kat: KategoriPengeluaran) => {
    setErrorMsg(null);
    setEditingId(kat.id);
    setEditingName(kat.nama);
  };

  const handleSaveEdit = async (id: string) => {
    const res = await renameKategoriPengeluaranAsync(id, editingName);
    if (!res.ok) {
      setErrorMsg(res.error || "Gagal mengubah nama kategori.");
      return;
    }
    setErrorMsg(null);
    setEditingId(null);
    setEditingName("");
  };

  const handleDelete = async (kat: KategoriPengeluaran) => {
    const res = await deleteKategoriPengeluaranAsync(kat.id);
    if (!res.ok) {
      setErrorMsg(res.error || "Kategori tidak bisa dihapus.");
      return;
    }
    setErrorMsg(null);
    if (res.deleted) {
      setDeletedKat(res.deleted);
    }
  };

  const handleUndoDelete = async () => {
    if (!deletedKat) return;
    const res = await restoreKategoriPengeluaranAsync(deletedKat);
    if (!res.ok) {
      setErrorMsg(res.error || "Gagal memulihkan kategori.");
      return;
    }
    setDeletedKat(null);
  };

  const handleToggleAktif = async (id: string) => {
    setErrorMsg(null);
    const res = await toggleAktifKategoriPengeluaranAsync(id);
    if (!res.ok) {
      setErrorMsg(res.error || "Gagal mengubah status kategori.");
    }
  };

  return (
    <div className="pgl-modal-overlay" onClick={onClose}>
      <div className="pgl-modal" onClick={(e) => e.stopPropagation()}>
        <div className="pgl-modal-header">
          <div>
            <h2 className="pgl-modal-title">Kelola kategori pengeluaran</h2>
            <p className="pgl-modal-sub">
              Kategori dipakai di form Catat / Ubah Pengeluaran.
            </p>
          </div>
          <button type="button" className="btn sm" onClick={onClose}>
            Tutup
          </button>
        </div>

        <div className="pgl-modal-body">
          <form onSubmit={handleAdd} className="pgl-field">
            <label className="pgl-label">Tambah kategori baru</label>
            <div className="pgl-kat-add-row">
              <input
                type="text"
                className="pgl-input"
                value={newNama}
                onChange={(e) => {
                  setNewNama(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder="Contoh: Pemasaran"
              />
              <button type="submit" className="btn pri">
                Tambah
              </button>
            </div>
          </form>

          {errorMsg && <div className="pgl-error-inline">{errorMsg}</div>}

          {deletedKat && (
            <div className="pgl-success-banner">
              <span>Kategori &ldquo;{deletedKat.nama}&rdquo; dihapus.</span>
              <button
                type="button"
                className="btn sm"
                onClick={handleUndoDelete}
              >
                Urungkan
              </button>
            </div>
          )}

          <div className="pgl-kat-list">
            {kategoriList.map((kat) => {
              const usedCount = usageMap[kat.id] || 0;
              const isEditing = editingId === kat.id;

              return (
                <div key={kat.id} className="pgl-kat-item">
                  <div className="pgl-kat-info">
                    {isEditing ? (
                      <div className="pgl-kat-add-row">
                        <input
                          type="text"
                          className="pgl-input"
                          style={{ height: "34px", fontSize: "13px" }}
                          value={editingName}
                          onChange={(e) => setEditingName(e.target.value)}
                          autoFocus
                        />
                        <button
                          type="button"
                          className="btn pri sm"
                          onClick={() => handleSaveEdit(kat.id)}
                        >
                          Simpan
                        </button>
                        <button
                          type="button"
                          className="btn sm"
                          onClick={() => {
                            setEditingId(null);
                            setEditingName("");
                          }}
                        >
                          Batal
                        </button>
                      </div>
                    ) : (
                      <>
                        <span style={{ fontWeight: 600, fontSize: "13.5px" }}>{kat.nama}</span>
                        <span style={{ fontSize: "12px", color: "var(--n600)" }}>
                          {usedCount > 0 ? `Dipakai ${usedCount} pengeluaran` : "Belum dipakai"}
                        </span>
                      </>
                    )}
                  </div>

                  {!isEditing && (
                    <div className="pgl-kat-controls">
                      <button
                        type="button"
                        className="pgl-switch-btn"
                        onClick={() => handleToggleAktif(kat.id)}
                        aria-pressed={kat.aktif}
                      >
                        <span className={`pgl-switch-track ${kat.aktif ? "on" : ""}`}>
                          <span className="pgl-switch-thumb" />
                        </span>
                        <span>{kat.aktif ? "Aktif" : "Nonaktif"}</span>
                      </button>

                      <button
                        type="button"
                        className="btn sm"
                        onClick={() => handleStartEdit(kat)}
                      >
                        Ubah
                      </button>

                      <button
                        type="button"
                        className="btn sm dng"
                        onClick={() => handleDelete(kat)}
                        title={
                          usedCount > 0
                            ? "Kategori yang sudah dipakai tidak bisa dihapus"
                            : "Hapus kategori"
                        }
                      >
                        Hapus
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="pgl-info-banner">
            Kategori yang sudah dipakai pengeluaran tidak bisa dihapus, tetapi bisa
            dinonaktifkan agar tidak muncul di pilihan form. Pengeluaran lama tetap menyimpan
            nama kategorinya.
          </div>
        </div>

        <div className="pgl-modal-footer">
          <button type="button" className="btn pri" onClick={onClose}>
            Selesai
          </button>
        </div>
      </div>
    </div>
  );
}

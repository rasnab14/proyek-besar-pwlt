"use client";

import { useEffect, useState } from "react";
import { upsertKategoriSafeAsync } from "./barangStore";
import { KategoriRecord } from "./types";

interface FormKategoriModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingKategori: KategoriRecord | null;
  role?: "admin" | "owner";
  onSuccess: (message?: string) => void;
}

function FormKategoriInner({
  editingKategori,
  role = "admin",
  onClose,
  onSuccess,
}: {
  editingKategori: KategoriRecord | null;
  role: "admin" | "owner";
  onClose: () => void;
  onSuccess: (message?: string) => void;
}) {
  const isEdit = Boolean(editingKategori);
  const [nama, setNama] = useState(editingKategori?.nama ?? "");
  const [deskripsi, setDeskripsi] = useState(
    editingKategori && editingKategori.deskripsi !== "—" ? editingKategori.deskripsi : ""
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    setErrorMsg(null);
    setIsSaving(true);

    try {
      const res = await upsertKategoriSafeAsync(
        {
          id: editingKategori ? editingKategori.id : `kat-${Date.now()}`,
          nama,
          deskripsi,
          jumlahBarang: editingKategori ? editingKategori.jumlahBarang : 0,
        },
        {
          previousNama: editingKategori?.nama,
          actorRole: role,
        }
      );

      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }

      onSuccess(
        isEdit
          ? `Kategori "${res.record.nama}" berhasil diperbarui.`
          : `Kategori baru "${res.record.nama}" berhasil ditambahkan.`
      );
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="kat-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="kat-form-modal-title"
      onClick={onClose}
    >
      <div className="kat-modal" onClick={(e) => e.stopPropagation()}>
        <div className="kat-modal-head">
          <div>
            <h2 id="kat-form-modal-title" className="kat-modal-title">
              {isEdit ? "Ubah Kategori Barang" : "Tambah Kategori Barang"}
            </h2>
            <p className="kat-modal-sub">
              Pengelompokan barang sewa dan barang jual toko.
            </p>
          </div>
          <button type="button" className="btn sm" onClick={onClose}>
            Tutup
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="kat-modal-body">
            {errorMsg && <div className="kat-alert-er">{errorMsg}</div>}

            <div className="kat-field">
              <label htmlFor="kat-nama-input" className="kat-label">
                Nama Kategori <span className="kat-req">*</span>
              </label>
              <input
                id="kat-nama-input"
                type="text"
                className="kat-input"
                value={nama}
                onChange={(e) => setNama(e.target.value)}
                placeholder="Contoh: Tenda, Tas, Alat masak..."
                required
              />
            </div>

            <div className="kat-field">
              <label htmlFor="kat-desc-input" className="kat-label">
                Deskripsi
              </label>
              <textarea
                id="kat-desc-input"
                className="kat-textarea"
                rows={3}
                value={deskripsi}
                onChange={(e) => setDeskripsi(e.target.value)}
                placeholder="Contoh: Tenda dome dan tenda keluarga..."
              />
            </div>
          </div>

          <div className="kat-modal-foot">
            <button type="button" className="btn" onClick={onClose}>
              Batal
            </button>
            <button type="submit" disabled={isSaving} className="btn pri">
              {isSaving ? "Menyimpan..." : "Simpan Kategori"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function FormKategoriModal({
  isOpen,
  onClose,
  editingKategori,
  role = "admin",
  onSuccess,
}: FormKategoriModalProps) {
  if (!isOpen) return null;
  return (
    <FormKategoriInner
      key={editingKategori ? editingKategori.id : "new-kategori"}
      editingKategori={editingKategori}
      role={role}
      onClose={onClose}
      onSuccess={onSuccess}
    />
  );
}

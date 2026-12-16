"use client";

import { useEffect, useState } from "react";
import { DAFTAR_IZIN_KHUSUS } from "./mockData";
import { updateIzinKhususPenggunaAsync } from "./penggunaStore";
import { IzinKhususKode, PenggunaRecord } from "./types";

interface HakAksesKhususModalProps {
  record: PenggunaRecord | null;
  isOpen?: boolean;
  availableAdmins?: PenggunaRecord[];
  onClose: () => void;
  onSuccess: (message: string) => void;
}

interface HakAksesKhususInnerProps {
  initialRecord: PenggunaRecord | null;
  availableAdmins: PenggunaRecord[];
  onClose: () => void;
  onSuccess: (message: string) => void;
}

function HakAksesKhususInner({
  initialRecord,
  availableAdmins,
  onClose,
  onSuccess,
}: HakAksesKhususInnerProps) {
  const isPickerMode = !initialRecord;
  const [selectedAdminId, setSelectedAdminId] = useState<string>(
    initialRecord?.id ?? availableAdmins[0]?.id ?? ""
  );

  const activeRecord =
    initialRecord ?? availableAdmins.find((admin) => admin.id === selectedAdminId) ?? null;

  const [selected, setSelected] = useState<IzinKhususKode[]>(
    activeRecord?.izinKhusus ?? []
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose]);

  const handleAdminChange = (nextId: string) => {
    setSelectedAdminId(nextId);
    const matched = availableAdmins.find((admin) => admin.id === nextId);
    setSelected(matched?.izinKhusus ?? []);
    setError(null);
  };

  const toggleKode = (kode: IzinKhususKode) => {
    setSelected((prev) =>
      prev.includes(kode) ? prev.filter((item) => item !== kode) : [...prev, kode]
    );
  };

  const selectAllLaporan = () => {
    const laporanCodes = DAFTAR_IZIN_KHUSUS.filter((d) => d.kategori === "Laporan").map(
      (d) => d.kode
    );
    setSelected((prev) => Array.from(new Set([...prev, ...laporanCodes])));
  };

  const handleSave = async () => {
    if (!activeRecord) return;
    setError(null);
    const res = await updateIzinKhususPenggunaAsync(activeRecord.id, selected);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    const jumlah = res.record.izinKhusus.length;
    onSuccess(
      jumlah > 0
        ? `Hak akses khusus "${res.record.namaLengkap}" diperbarui (${jumlah} izin aktif).`
        : `Hak akses khusus "${res.record.namaLengkap}" dikembalikan ke standar Admin.`
    );
    onClose();
  };

  return (
    <div
      className="pg-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pg-akses-modal-title"
      onClick={onClose}
    >
      <div className="pg-modal pg-modal-akses" onClick={(e) => e.stopPropagation()}>
        <div className="pg-modal-head">
          <div>
            <h2 id="pg-akses-modal-title" className="pg-modal-title">
              {isPickerMode ? "Tambah / Atur Akses Khusus Pengguna" : "Hak Akses Khusus"}
            </h2>
            <p className="pg-modal-sub">
              Tambahkan kewenangan tertentu untuk akun Admin aktif di luar fitur kasir standar.
            </p>
          </div>
          <button type="button" className="btn sm" onClick={onClose}>
            Tutup
          </button>
        </div>

        <div className="pg-modal-body">
          {error && <div className="pg-alert-er">{error}</div>}

          {isPickerMode ? (
            availableAdmins.length === 0 ? (
              <div className="pg-alert-er">
                Tidak ada akun Admin berstatus Aktif. Tambahkan atau aktifkan akun Admin terlebih
                dahulu di menu Daftar Pengguna.
              </div>
            ) : (
              <div className="pg-field">
                <label htmlFor="ha-pilih-admin" className="pg-label">
                  Pilih akun Admin aktif
                </label>
                <select
                  id="ha-pilih-admin"
                  className="pg-select ha-picker-select"
                  value={selectedAdminId}
                  onChange={(e) => handleAdminChange(e.target.value)}
                >
                  {availableAdmins.map((admin) => (
                    <option key={admin.id} value={admin.id}>
                      {admin.namaLengkap} (@{admin.username})
                      {admin.izinKhusus.length > 0
                        ? ` — ${admin.izinKhusus.length} akses khusus aktif`
                        : " — standar Admin"}
                    </option>
                  ))}
                </select>
              </div>
            )
          ) : (
            activeRecord && (
              <div className="pg-akses-user">
                <div>
                  <div className="pg-name">{activeRecord.namaLengkap}</div>
                  <div className="pg-username">@{activeRecord.username}</div>
                </div>
                <span className="pg-pill pg-pill-admin">
                  <span className="pg-pill-dot" />
                  Admin · Aktif
                </span>
              </div>
            )
          )}

          {activeRecord && (
            <>
              <div className="pg-alert-info">
                Opsi <strong>Kelola Pengguna dan Hak Akses</strong> bersifat eksklusif Owner dan
                tidak dapat diberikan sebagai akses khusus. Centang izin di bawah hanya jika Admin
                terpilih dipercaya membantu modul khusus Owner.
              </div>

              <div className="pg-akses-actions">
                <span className="pg-label">Daftar izin khusus ({selected.length} dipilih)</span>
                <div className="pg-akses-quick">
                  <button type="button" className="pg-link-btn" onClick={selectAllLaporan}>
                    Pilih semua laporan
                  </button>
                  <button type="button" className="pg-link-btn" onClick={() => setSelected([])}>
                    Kosongkan
                  </button>
                </div>
              </div>

              <div className="pg-izin-list">
                {DAFTAR_IZIN_KHUSUS.map((izin) => {
                  const checked = selected.includes(izin.kode);
                  return (
                    <label
                      key={izin.kode}
                      className={`pg-izin-card ${checked ? "is-checked" : ""}`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleKode(izin.kode)}
                      />
                      <div className="pg-izin-content">
                        <div className="pg-izin-top">
                          <span className="pg-izin-name">{izin.nama}</span>
                          <span className="pg-izin-kat">{izin.kategori}</span>
                        </div>
                        <span className="pg-izin-desc">{izin.deskripsi}</span>
                      </div>
                    </label>
                  );
                })}
              </div>
            </>
          )}
        </div>

        <div className="pg-modal-foot">
          <span className="pg-hint">
            {!activeRecord
              ? "Pilih akun Admin aktif untuk mengatur izin."
              : selected.length === 0
                ? "Tidak ada akses khusus tambahan."
                : `${selected.length} hak akses khusus akan diaktifkan.`}
          </span>
          <div className="pg-modal-foot-actions">
            <button type="button" className="btn" onClick={onClose}>
              Batal
            </button>
            <button
              type="button"
              className="btn pri"
              onClick={handleSave}
              disabled={!activeRecord}
            >
              Simpan akses
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function HakAksesKhususModal({
  record,
  isOpen,
  availableAdmins = [],
  onClose,
  onSuccess,
}: HakAksesKhususModalProps) {
  const open = isOpen ?? Boolean(record);
  if (!open) return null;
  return (
    <HakAksesKhususInner
      key={record ? record.id : `picker-${availableAdmins.map((a) => a.id).join("-")}`}
      initialRecord={record}
      availableAdmins={availableAdmins}
      onClose={onClose}
      onSuccess={onSuccess}
    />
  );
}

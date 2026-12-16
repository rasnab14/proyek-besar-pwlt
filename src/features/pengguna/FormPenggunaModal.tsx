"use client";

import { useEffect, useState } from "react";
import { DAFTAR_IZIN_KHUSUS } from "./mockData";
import {
  createAdminAccountAsync,
  resetPasswordPenggunaAsync,
  updatePenggunaAccountAsync,
} from "./penggunaStore";
import { IzinKhususKode, PenggunaRecord, StatusAkun } from "./types";

interface FormPenggunaModalProps {
  isOpen: boolean;
  record: PenggunaRecord | null;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

interface FormPenggunaInnerProps {
  record: PenggunaRecord | null;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

function FormPenggunaInner({ record, onClose, onSuccess }: FormPenggunaInnerProps) {
  const isEdit = Boolean(record);

  const [namaLengkap, setNamaLengkap] = useState(record?.namaLengkap ?? "");
  const [username, setUsername] = useState(record?.username ?? "");
  const [email, setEmail] = useState(record?.email ?? "");
  const [telepon, setTelepon] = useState(record?.telepon ?? "");
  const [status, setStatus] = useState<StatusAkun>(record?.status ?? "aktif");

  // Password awal (saat tambah akun baru)
  const [passwordAwal, setPasswordAwal] = useState("");
  const [showPassAwal, setShowPassAwal] = useState(false);
  const [wajibGantiCreate, setWajibGantiCreate] = useState(true);
  const [izinAwal, setIzinAwal] = useState<IzinKhususKode[]>([]);

  // Reset password (mode ubah)
  const [openResetPass, setOpenResetPass] = useState(false);
  const [tempPassword, setTempPassword] = useState("");
  const [confirmTempPassword, setConfirmTempPassword] = useState("");
  const [showResetPass, setShowResetPass] = useState(false);
  const [wajibGantiReset, setWajibGantiReset] = useState(true);
  const [resetMsg, setResetMsg] = useState<{ type: "ok" | "er"; text: string } | null>(null);

  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose]);

  const toggleIzinAwal = (kode: IzinKhususKode) => {
    setIzinAwal((prev) =>
      prev.includes(kode) ? prev.filter((item) => item !== kode) : [...prev, kode]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setFormError(null);
    setIsSubmitting(true);

    try {
      if (!isEdit) {
        const res = await createAdminAccountAsync({
          namaLengkap,
          username,
          email,
          telepon,
          password: passwordAwal,
          wajibGantiPassword: wajibGantiCreate,
          izinKhusus: izinAwal,
        });
        if (!res.ok) {
          setFormError(res.error);
          return;
        }
        onSuccess(
          `Akun Admin "${res.record.namaLengkap}" (@${res.record.username}) berhasil dibuat.`
        );
        onClose();
        return;
      }

      if (!record) return;
      const res = await updatePenggunaAccountAsync(record.id, {
        namaLengkap,
        username,
        email,
        telepon,
        status,
      });
      if (!res.ok) {
        setFormError(res.error);
        return;
      }
      onSuccess(`Perubahan akun "${res.record.namaLengkap}" berhasil disimpan.`);
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetPassword = async () => {
    if (!record || isSubmitting) return;
    setResetMsg(null);
    if (tempPassword.length < 8) {
      setResetMsg({ type: "er", text: "Password sementara minimal 8 karakter." });
      return;
    }
    if (tempPassword !== confirmTempPassword) {
      setResetMsg({ type: "er", text: "Konfirmasi password tidak cocok." });
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await resetPasswordPenggunaAsync(record.id, tempPassword, wajibGantiReset);
      if (!res.ok) {
        setResetMsg({ type: "er", text: res.error });
        return;
      }
      setTempPassword("");
      setConfirmTempPassword("");
      setResetMsg({
        type: "ok",
        text: wajibGantiReset
          ? "Password berhasil diatur ulang. Pengguna diminta mengganti password saat masuk berikutnya."
          : "Password berhasil diatur ulang.",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="pg-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pg-form-modal-title"
      onClick={onClose}
    >
      <div className="pg-modal" onClick={(e) => e.stopPropagation()}>
        <div className="pg-modal-head">
          <div>
            <h2 id="pg-form-modal-title" className="pg-modal-title">
              {isEdit ? `Ubah Akun · ${record?.namaLengkap}` : "Tambah Akun Admin"}
            </h2>
            <p className="pg-modal-sub">
              {isEdit
                ? "Perbarui identitas akun, status aktif, atau atur ulang password sementara."
                : "Owner dapat membuat akun Admin operasional beserta hak akses khusus awal jika diperlukan."}
            </p>
          </div>
          <button type="button" className="btn sm" onClick={onClose}>
            Tutup
          </button>
        </div>

        <form onSubmit={handleSubmit} className="pg-modal-body">
          {formError && <div className="pg-alert-er">{formError}</div>}

          <div className="pg-form-grid">
            <div className="pg-field">
              <label htmlFor="pg-nama" className="pg-label">
                Nama lengkap
              </label>
              <input
                id="pg-nama"
                type="text"
                className="pg-input"
                placeholder="Mis. Budi Santoso"
                value={namaLengkap}
                onChange={(e) => setNamaLengkap(e.target.value)}
                required
              />
            </div>

            <div className="pg-field">
              <label htmlFor="pg-username" className="pg-label">
                Nama pengguna
              </label>
              <input
                id="pg-username"
                type="text"
                className="pg-input"
                placeholder="Mis. budi01"
                value={username}
                onChange={(e) => setUsername(e.target.value.replace(/\s+/g, "").toLowerCase())}
                required
              />
              <span className="pg-hint">Huruf kecil, angka, titik, atau underscore tanpa spasi.</span>
            </div>

            <div className="pg-field">
              <label htmlFor="pg-email" className="pg-label">
                Email (opsional)
              </label>
              <input
                id="pg-email"
                type="email"
                className="pg-input"
                placeholder="nama@summitoutdoor.id"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div className="pg-field">
              <label htmlFor="pg-telepon" className="pg-label">
                No. WhatsApp (opsional)
              </label>
              <input
                id="pg-telepon"
                type="text"
                className="pg-input"
                placeholder="0812-xxxx-xxxx"
                value={telepon}
                onChange={(e) => setTelepon(e.target.value)}
              />
            </div>

            <div className="pg-field">
              <label htmlFor="pg-peran-readonly" className="pg-label">
                Peran
              </label>
              <input
                id="pg-peran-readonly"
                type="text"
                className="pg-input"
                value={record?.peran === "owner" ? "Owner (Pemilik Toko)" : "Admin Operasional"}
                readOnly
              />
            </div>

            {isEdit && (
              <div className="pg-field">
                <span className="pg-label">Status akun</span>
                <div className="pg-status-toggle">
                  <button
                    type="button"
                    className={`pg-status-btn ${status === "aktif" ? "is-active-ok" : ""}`}
                    onClick={() => setStatus("aktif")}
                  >
                    Aktif
                  </button>
                  <button
                    type="button"
                    className={`pg-status-btn ${status === "nonaktif" ? "is-active-er" : ""}`}
                    onClick={() => setStatus("nonaktif")}
                    disabled={Boolean(record?.isPrimaryOwner)}
                    title={
                      record?.isPrimaryOwner
                        ? "Akun Owner utama tidak dapat dinonaktifkan"
                        : "Nonaktifkan akun"
                    }
                  >
                    Nonaktif
                  </button>
                </div>
                {record?.isPrimaryOwner && (
                  <span className="pg-hint">
                    Akun Owner utama dilindungi agar akses pengelolaan toko tidak terkunci.
                  </span>
                )}
              </div>
            )}
          </div>

          {!isEdit && (
            <>
              <div className="pg-field">
                <label htmlFor="pg-pass-awal" className="pg-label">
                  Password awal
                </label>
                <div className="pg-pass-wrap">
                  <input
                    id="pg-pass-awal"
                    type={showPassAwal ? "text" : "password"}
                    className="pg-input"
                    placeholder="Minimal 8 karakter"
                    value={passwordAwal}
                    onChange={(e) => setPasswordAwal(e.target.value)}
                    required
                  />
                  <button
                    type="button"
                    className="pg-pass-toggle"
                    onClick={() => setShowPassAwal((v) => !v)}
                  >
                    {showPassAwal ? "Sembunyi" : "Lihat"}
                  </button>
                </div>
                <label className="pg-check-row">
                  <input
                    type="checkbox"
                    checked={wajibGantiCreate}
                    onChange={(e) => setWajibGantiCreate(e.target.checked)}
                  />
                  <span>Wajibkan pengguna mengganti password saat login pertama</span>
                </label>
              </div>

              <div className="pg-section-box">
                <div className="pg-section-head">
                  <h3 className="pg-section-title">Hak akses khusus awal (opsional)</h3>
                  <span className="pg-hint">{izinAwal.length} dipilih</span>
                </div>
                <div className="pg-form-grid">
                  {DAFTAR_IZIN_KHUSUS.map((izin) => (
                    <label key={izin.kode} className="pg-check-row">
                      <input
                        type="checkbox"
                        checked={izinAwal.includes(izin.kode)}
                        onChange={() => toggleIzinAwal(izin.kode)}
                      />
                      <span>{izin.nama}</span>
                    </label>
                  ))}
                </div>
              </div>
            </>
          )}

          {isEdit && record && (
            <>
              <div className="pg-section-box">
                <div className="pg-section-head">
                  <div>
                    <h3 className="pg-section-title">Atur ulang password akun</h3>
                    <span className="pg-hint">
                      Gunakan jika pengguna lupa kata sandi. Tidak memengaruhi data lain sebelum disimpan.
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn sm"
                    onClick={() => {
                      setOpenResetPass((v) => !v);
                      setResetMsg(null);
                    }}
                  >
                    {openResetPass ? "Batal reset" : "Reset password"}
                  </button>
                </div>

                {openResetPass && (
                  <>
                    {resetMsg && (
                      <div className={resetMsg.type === "ok" ? "pg-alert-ok" : "pg-alert-er"}>
                        {resetMsg.text}
                      </div>
                    )}
                    <div className="pg-form-grid">
                      <div className="pg-field">
                        <label htmlFor="pg-temp-pass" className="pg-label">
                          Password sementara
                        </label>
                        <div className="pg-pass-wrap">
                          <input
                            id="pg-temp-pass"
                            type={showResetPass ? "text" : "password"}
                            className="pg-input"
                            placeholder="Minimal 8 karakter"
                            value={tempPassword}
                            onChange={(e) => setTempPassword(e.target.value)}
                          />
                          <button
                            type="button"
                            className="pg-pass-toggle"
                            onClick={() => setShowResetPass((v) => !v)}
                          >
                            {showResetPass ? "Sembunyi" : "Lihat"}
                          </button>
                        </div>
                      </div>

                      <div className="pg-field">
                        <label htmlFor="pg-confirm-pass" className="pg-label">
                          Konfirmasi password
                        </label>
                        <input
                          id="pg-confirm-pass"
                          type={showResetPass ? "text" : "password"}
                          className="pg-input"
                          placeholder="Ulangi password sementara"
                          value={confirmTempPassword}
                          onChange={(e) => setConfirmTempPassword(e.target.value)}
                        />
                      </div>
                    </div>

                    <div className="pg-section-head">
                      <label className="pg-check-row">
                        <input
                          type="checkbox"
                          checked={wajibGantiReset}
                          onChange={(e) => setWajibGantiReset(e.target.checked)}
                        />
                        <span>Wajib ganti password saat login berikutnya</span>
                      </label>
                      <button
                        type="button"
                        className="btn sm pri"
                        onClick={handleResetPassword}
                      >
                        Simpan password baru
                      </button>
                    </div>
                  </>
                )}
              </div>

              <div className="pg-section-box">
                <div className="pg-section-head">
                  <h3 className="pg-section-title">Riwayat perubahan akun</h3>
                  <span className="pg-hint">Login terakhir: {record.terakhirLogin}</span>
                </div>
                <ul className="pg-riwayat-list">
                  {record.riwayat.slice(0, 5).map((item) => (
                    <li key={item.id} className="pg-riwayat-item">
                      <span className="pg-riwayat-aksi">{item.aksi}</span>
                      <span className="pg-riwayat-meta">
                        {item.waktu} · Oleh {item.oleh}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </>
          )}

          <div className="pg-modal-foot">
            <span className="pg-hint">
              Semua perubahan tercatat otomatis di Riwayat Aktivitas.
            </span>
            <div className="pg-modal-foot-actions">
              <button type="button" className="btn" onClick={onClose}>
                Batal
              </button>
              <button type="submit" className="btn pri">
                {isEdit ? "Simpan perubahan" : "Simpan akun"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function FormPenggunaModal({
  isOpen,
  record,
  onClose,
  onSuccess,
}: FormPenggunaModalProps) {
  if (!isOpen) return null;
  return (
    <FormPenggunaInner
      key={record ? record.id : "new-admin"}
      record={record}
      onClose={onClose}
      onSuccess={onSuccess}
    />
  );
}

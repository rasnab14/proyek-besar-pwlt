"use client";

import Link from "next/link";
import { useMemo, useState, useSyncExternalStore } from "react";
import HakAksesKhususModal from "./HakAksesKhususModal";
import {
  getMatriksAksesServerSnapshot,
  getMatriksAksesSnapshot,
  resetMatriksAksesDefaultAsync,
  saveMatriksAksesAdminAsync,
  subscribeMatriksAkses,
} from "./hakAksesStore";
import {
  DEFAULT_MATRIKS_ADMIN,
  IZIN_KHUSUS_MAP,
  MATRIKS_AKSES_ROWS,
} from "./mockData";
import {
  getPenggunaServerSnapshot,
  getPenggunaSnapshot,
  subscribePengguna,
  updateIzinKhususPenggunaAsync,
} from "./penggunaStore";
import { MatriksAksesAdminMap, MatriksAksesKode, PenggunaRecord } from "./types";
import "./pengguna.css";

function getInitials(nama: string): string {
  const parts = nama.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "AD";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export default function HakAksesContent() {
  const storedMatriks = useSyncExternalStore(
    subscribeMatriksAkses,
    getMatriksAksesSnapshot,
    getMatriksAksesServerSnapshot
  );

  const penggunaList = useSyncExternalStore(
    subscribePengguna,
    getPenggunaSnapshot,
    getPenggunaServerSnapshot
  );

  // Null berarti mengikuti data tersimpan di store; non-null berarti ada perubahan draft
  const [draftOverride, setDraftOverride] = useState<MatriksAksesAdminMap | null>(null);
  const activeMatriks = draftOverride ?? storedMatriks;

  const [editingAksesRecord, setEditingAksesRecord] = useState<PenggunaRecord | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const hasUnsavedChanges = useMemo(() => {
    if (!draftOverride) return false;
    return MATRIKS_AKSES_ROWS.some(
      (row) => !row.adminTerkunci && draftOverride[row.kode] !== storedMatriks[row.kode]
    );
  }, [draftOverride, storedMatriks]);

  const isDiffersFromDefault = useMemo(() => {
    return MATRIKS_AKSES_ROWS.some(
      (row) => !row.adminTerkunci && activeMatriks[row.kode] !== DEFAULT_MATRIKS_ADMIN[row.kode]
    );
  }, [activeMatriks]);

  const activeAdmins = useMemo(
    () => penggunaList.filter((u) => u.peran === "admin" && u.status === "aktif"),
    [penggunaList]
  );

  const usersWithSpecialAccess = useMemo(
    () => penggunaList.filter((u) => u.peran === "admin" && u.izinKhusus.length > 0),
    [penggunaList]
  );

  const toggleMatrixPermission = (kode: MatriksAksesKode) => {
    const base = draftOverride ?? storedMatriks;
    setDraftOverride({
      ...base,
      [kode]: !base[kode],
    });
  };

  const handleSaveMatrix = async () => {
    if (!draftOverride) return;
    try {
      const res = await saveMatriksAksesAdminAsync(draftOverride);
      setDraftOverride(null);
      if (res.changedCount > 0) {
        setFeedback(
          `Perubahan matriks hak akses (${res.changedCount} fitur) berhasil disimpan dan dicatat ke Riwayat Aktivitas.`
        );
      }
    } catch (err: unknown) {
      setFeedback(
        err instanceof Error ? err.message : "Gagal menyimpan perubahan hak akses ke database."
      );
    }
  };

  const handleResetDefault = async () => {
    try {
      const res = await resetMatriksAksesDefaultAsync();
      setDraftOverride(null);
      if (res.changedCount > 0) {
        setFeedback("Matriks hak akses Admin dikembalikan ke pengaturan bawaan sistem.");
      } else {
        setFeedback("Matriks hak akses sudah sesuai pengaturan bawaan sistem.");
      }
    } catch (err: unknown) {
      setFeedback(
        err instanceof Error ? err.message : "Gagal mereset matriks hak akses ke database."
      );
    }
  };

  const handleRevokeSpecialAccess = async (user: PenggunaRecord) => {
    const res = await updateIzinKhususPenggunaAsync(user.id, []);
    if (res.ok) {
      setFeedback(
        `Seluruh akses khusus untuk "${user.namaLengkap}" (@${user.username}) telah dicabut.`
      );
    } else {
      setFeedback(res.error);
    }
  };

  return (
    <div className="main">
      <div className="pg-head">
        <div className="pg-head-left">
          <span className="pg-breadcrumb">OWNER / KELOLA PENGGUNA / HAK AKSES</span>
          <h1 className="pg-title">Hak Akses</h1>
          <p className="pg-sub">
            Atur akses menu dan fitur berdasarkan peran, serta pengecualian untuk pengguna
            tertentu.
          </p>
        </div>

        <div className="ha-head-actions">
          <button
            type="button"
            className="btn"
            onClick={() => {
              setEditingAksesRecord(null);
              setPickerOpen(true);
            }}
          >
            + Akses khusus pengguna
          </button>
          <button
            type="button"
            className="btn pri"
            onClick={handleSaveMatrix}
            disabled={!hasUnsavedChanges}
          >
            Simpan perubahan
          </button>
        </div>
      </div>

      {feedback && (
        <div className="pg-banner" role="status">
          <span>{feedback}</span>
          <button
            type="button"
            className="pg-banner-close"
            onClick={() => setFeedback(null)}
            aria-label="Tutup notifikasi"
          >
            Tutup
          </button>
        </div>
      )}

      <div className="ha-stack">
        {/* Card 1: Matriks akses per peran */}
        <section className="pg-card" aria-labelledby="ha-matriks-heading">
          <div className="ha-card-head">
            <h2 id="ha-matriks-heading" className="ha-dot-title">
              <span className="ha-dot" />
              Matriks akses per peran
            </h2>

            <div className="ha-card-head-right">
              {hasUnsavedChanges && (
                <span className="pg-pill pg-pill-warn">
                  <span className="pg-pill-dot" />
                  Belum disimpan
                </span>
              )}
              {isDiffersFromDefault && (
                <button type="button" className="btn sm" onClick={handleResetDefault}>
                  Reset bawaan
                </button>
              )}
            </div>
          </div>

          <div className="pg-table-wrap">
            <table className="pg-table ha-matrix-table">
              <thead>
                <tr>
                  <th>MENU / FITUR</th>
                  <th className="ha-col-role">ADMIN</th>
                  <th className="ha-col-role">OWNER</th>
                </tr>
              </thead>
              <tbody>
                {MATRIKS_AKSES_ROWS.map((row) => {
                  const adminChecked = activeMatriks[row.kode];
                  return (
                    <tr key={row.kode}>
                      <td>
                        <div className="ha-feature-cell">
                          <div className="ha-feature-title-row">
                            <span className="ha-feature-title">{row.label}</span>
                            {row.alasanKunci && (
                              <span className="ha-lock-tag">{row.alasanKunci}</span>
                            )}
                          </div>
                          <span className="ha-feature-desc">{row.deskripsi}</span>
                        </div>
                      </td>
                      <td className="ha-check-cell">
                        <input
                          type="checkbox"
                          className="ha-checkbox"
                          checked={adminChecked}
                          disabled={Boolean(row.adminTerkunci)}
                          onChange={() => toggleMatrixPermission(row.kode)}
                          aria-label={`Akses Admin untuk ${row.label}`}
                          title={
                            row.adminTerkunci
                              ? row.kode === "laporan"
                                ? "Akses laporan diberikan per pengguna lewat Akses khusus pengguna."
                                : "Menu Kelola Pengguna dan Hak Akses khusus untuk Owner."
                              : `Ubah izin Admin untuk ${row.label}`
                          }
                        />
                      </td>
                      <td className="ha-check-cell">
                        <input
                          type="checkbox"
                          className="ha-checkbox"
                          checked
                          disabled
                          aria-label={`Akses Owner untuk ${row.label}`}
                          title="Owner memiliki akses penuh bawaan"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Card 2: Akses khusus pengguna */}
        <section className="pg-card" aria-labelledby="ha-khusus-heading">
          <div className="ha-card-head">
            <h2 id="ha-khusus-heading" className="ha-dot-title">
              <span className="ha-dot" />
              Akses khusus pengguna
            </h2>
            <span className="pg-meta">{usersWithSpecialAccess.length} pengguna</span>
          </div>

          {usersWithSpecialAccess.length === 0 ? (
            <div className="pg-empty">
              <h3 className="pg-empty-title">Belum ada pengguna dengan akses khusus</h3>
              <p className="pg-empty-sub">
                Tambahkan pengecualian akses bagi Admin tepercaya tanpa membuka fitur untuk semua
                Admin.
              </p>
              <button
                type="button"
                className="btn sm"
                onClick={() => {
                  setEditingAksesRecord(null);
                  setPickerOpen(true);
                }}
              >
                + Akses khusus pengguna
              </button>
            </div>
          ) : (
            <div className="ha-special-list">
              {usersWithSpecialAccess.map((user) => {
                const isInactive = user.status === "nonaktif";
                const izinLabels = user.izinKhusus
                  .map((kode) => IZIN_KHUSUS_MAP[kode]?.nama || kode)
                  .join(", ");

                return (
                  <div key={user.id} className="ha-special-row">
                    <div className="ha-special-left">
                      <div className="ha-avatar" aria-hidden="true">
                        {getInitials(user.namaLengkap)}
                      </div>
                      <div className="ha-special-info">
                        <div className="ha-special-name-row">
                          <span className="ha-special-name">{user.namaLengkap} (Admin)</span>
                          {isInactive && (
                            <span className="pg-pill pg-pill-er">
                              <span className="pg-pill-dot" />
                              Nonaktif
                            </span>
                          )}
                        </div>
                        <span className="ha-special-sub">Tambahan: {izinLabels}</span>
                      </div>
                    </div>

                    <div className="pg-actions-group">
                      <button
                        type="button"
                        className="btn sm"
                        disabled={isInactive}
                        onClick={() => {
                          setPickerOpen(false);
                          setEditingAksesRecord(user);
                        }}
                        title={
                          isInactive
                            ? "Aktifkan akun di Daftar Pengguna untuk mengubah akses"
                            : `Ubah akses khusus ${user.namaLengkap}`
                        }
                      >
                        Ubah
                      </button>
                      {!isInactive && (
                        <button
                          type="button"
                          className="btn sm dng"
                          onClick={() => handleRevokeSpecialAccess(user)}
                        >
                          Cabut
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Footer Info Callout */}
        <div className="ha-callout">
          <span>
            Perubahan akun dan hak akses dicatat di Riwayat Aktivitas beserta pengguna dan
            waktunya.
          </span>
          <Link href="/owner/riwayat" className="ha-callout-link">
            Lihat Riwayat Aktivitas
          </Link>
        </div>
      </div>

      <HakAksesKhususModal
        isOpen={pickerOpen || Boolean(editingAksesRecord)}
        record={editingAksesRecord}
        availableAdmins={activeAdmins}
        onClose={() => {
          setPickerOpen(false);
          setEditingAksesRecord(null);
        }}
        onSuccess={(msg) => setFeedback(msg)}
      />
    </div>
  );
}

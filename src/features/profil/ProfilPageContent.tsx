// src/features/profil/ProfilPageContent.tsx
"use client";

import React, {
  useState,
  useEffect,
  useRef,
  useMemo,
  useSyncExternalStore,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/browser";
import { resolveAuthAccount } from "@/lib/supabase/auth-profile";
import { AvatarColor, ProfilAkunRecord, ProfilRole } from "./types";
import {
  AVATAR_COLOR_MAP,
  getInitials,
  getProfilServerSnapshot,
  getProfilSnapshot,
  recordPasswordChanged,
  subscribeProfil,
  updateProfilAkunAsync,
} from "./profilStore";
import "./profil.css";

interface ProfilPageContentProps {
  role: ProfilRole;
}

interface InnerProps {
  role: ProfilRole;
  profil: ProfilAkunRecord;
}

const subscribeNoop = () => () => {};
const getClientSearch = () => window.location.search;
const getServerSearch = () => "";

function evaluatePasswordStrength(pw: string): {
  score: number;
  label: string;
  color: string;
  width: string;
  hasMinLen: boolean;
  hasLetter: boolean;
  hasNumOrSymbol: boolean;
} {
  const hasMinLen = pw.length >= 8;
  const hasLetter = /[a-zA-Z]/.test(pw);
  const hasNumOrSymbol = /[\d\W_]/.test(pw);
  const checks = [hasMinLen, hasLetter, hasNumOrSymbol].filter(Boolean).length;

  if (!pw) {
    return {
      score: 0,
      label: "Belum diisi",
      color: "#CBD5E1",
      width: "0%",
      hasMinLen,
      hasLetter,
      hasNumOrSymbol,
    };
  }
  if (checks <= 1 || !hasMinLen) {
    return {
      score: 1,
      label: "Lemah",
      color: "#DC2626",
      width: "33%",
      hasMinLen,
      hasLetter,
      hasNumOrSymbol,
    };
  }
  if (checks === 2) {
    return {
      score: 2,
      label: "Sedang",
      color: "#F59E0B",
      width: "66%",
      hasMinLen,
      hasLetter,
      hasNumOrSymbol,
    };
  }
  return {
    score: 3,
    label: "Kuat",
    color: "#16A34A",
    width: "100%",
    hasMinLen,
    hasLetter,
    hasNumOrSymbol,
  };
}

function ProfilPageInner({ role, profil }: InnerProps) {
  const router = useRouter();
  const pathname = usePathname();
  const locationSearch = useSyncExternalStore(
    subscribeNoop,
    getClientSearch,
    getServerSearch
  );
  const mustChangeFromUrl =
    new URLSearchParams(locationSearch).get("wajibGantiPassword") === "1";

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // State informasi profil
  const [namaLengkap, setNamaLengkap] = useState(profil.namaLengkap);
  const [username, setUsername] = useState(profil.username);
  const [email, setEmail] = useState(profil.email);
  const [telepon, setTelepon] = useState(profil.telepon);
  const [bio, setBio] = useState(profil.bio);
  const [cabang, setCabang] = useState(profil.cabang);
  const [fotoDataUrl, setFotoDataUrl] = useState<string | undefined>(profil.fotoDataUrl);
  const [avatarColor, setAvatarColor] = useState<AvatarColor>(profil.avatarColor || "night");

  // State ubah password
  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showOldPw, setShowOldPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [dbMustChangePassword, setDbMustChangePassword] = useState(false);
  const [passwordResetDone, setPasswordResetDone] = useState(false);
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);

  // State notifikasi
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isMustChangePassword =
    !passwordResetDone && (mustChangeFromUrl || dbMustChangePassword);

  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    const supabase = createClient();
    if (!supabase) return;

    let cancelled = false;
    (async () => {
      try {
        const { data } = await supabase.auth.getUser();
        if (!data?.user || cancelled) return;
        const account = await resolveAuthAccount(supabase, data.user);
        if (!cancelled && account.perluGantiPassword) {
          setDbMustChangePassword(true);
        }
      } catch {
        // Abaikan jika pengecekan status password gagal
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const initials = useMemo(() => getInitials(namaLengkap, role), [namaLengkap, role]);
  const pwStrength = useMemo(() => evaluatePasswordStrength(newPassword), [newPassword]);
  const roleLabel = role === "owner" ? "Owner" : "Admin";

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setErrorMsg("Format berkas harus berupa gambar (JPG, PNG, atau WEBP).");
      setSuccessMsg(null);
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      setErrorMsg("Ukuran foto maksimal 2 MB agar penyimpanan tetap ringan.");
      setSuccessMsg(null);
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setFotoDataUrl(reader.result);
        setErrorMsg(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleRemovePhoto = () => {
    setFotoDataUrl(undefined);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleResetProfil = () => {
    setNamaLengkap(profil.namaLengkap);
    setUsername(profil.username);
    setEmail(profil.email);
    setTelepon(profil.telepon);
    setBio(profil.bio);
    setCabang(profil.cabang);
    setFotoDataUrl(profil.fotoDataUrl);
    setAvatarColor(profil.avatarColor || "night");
    setErrorMsg(null);
  };

  const handleSaveProfil = async (e: React.FormEvent) => {
    e.preventDefault();
    setSuccessMsg(null);

    if (!namaLengkap.trim()) {
      setErrorMsg("Nama lengkap wajib diisi.");
      return;
    }
    const trimmedUser = username.trim();
    if (!trimmedUser || /\s/.test(trimmedUser)) {
      setErrorMsg("Nama pengguna wajib diisi dan tidak boleh mengandung spasi.");
      return;
    }
    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setErrorMsg("Format email tidak valid.");
      return;
    }

    setErrorMsg(null);
    try {
      await updateProfilAkunAsync(role, {
        namaLengkap: namaLengkap.trim(),
        username: trimmedUser,
        email: email.trim(),
        telepon: telepon.trim(),
        bio: bio.trim(),
        cabang: cabang.trim() || "19 Summit Adventure — Pusat",
        fotoDataUrl,
        avatarColor,
      });
      setSuccessMsg("Profil berhasil disimpan.");
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal menyimpan profil ke database.");
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setSuccessMsg(null);

    if (!oldPassword) {
      setErrorMsg("Password lama wajib diisi sebelum membuat password baru.");
      return;
    }
    if (newPassword.length < 8) {
      setErrorMsg("Password baru minimal 8 karakter.");
      return;
    }
    if (newPassword === oldPassword) {
      setErrorMsg("Password baru tidak boleh sama dengan password lama.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg("Konfirmasi password baru tidak cocok.");
      return;
    }

    setErrorMsg(null);

    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        setIsUpdatingPassword(true);
        try {
          const { data: userData, error: userErr } = await supabase.auth.getUser();
          if (userErr || !userData?.user) {
            setErrorMsg(
              "Sesi login tidak ditemukan atau sudah kedaluwarsa. Silakan masuk ulang."
            );
            return;
          }

          if (userData.user.email) {
            const { error: verifyErr } = await supabase.auth.signInWithPassword({
              email: userData.user.email,
              password: oldPassword,
            });
            if (verifyErr) {
              setErrorMsg("Password lama yang Anda masukkan tidak sesuai.");
              return;
            }
          }

          const now = new Date();
          const bulan = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
          const pwTimestamp = `${now.getDate()} ${bulan[now.getMonth()]} ${now.getFullYear()}, ${String(
            now.getHours()
          ).padStart(2, "0")}.${String(now.getMinutes()).padStart(2, "0")} WIB`;

          const { error: updateErr } = await supabase.auth.updateUser({
            password: newPassword,
            data: {
              terakhir_ubah_password: pwTimestamp,
            },
          });
          if (updateErr) {
            setErrorMsg(updateErr.message || "Gagal memperbarui password akun.");
            return;
          }

          const account = await resolveAuthAccount(supabase, userData.user);
          let dbErr: { message: string } | null = null;
          try {
            const query = supabase
              .from("pengguna")
              .update({
                perlu_ganti_password: false,
                diubah_pada: new Date().toISOString(),
              });
            const { error } = account.penggunaId
              ? await query.eq("id", account.penggunaId)
              : await query.eq("auth_user_id", userData.user.id);
            dbErr = error;
          } catch (err) {
            dbErr = {
              message: err instanceof Error ? err.message : "Gagal memperbarui database.",
            };
          }

          if (dbErr && isMustChangePassword) {
            setErrorMsg(
              "Password berhasil diubah di Auth, namun status wajib ganti password gagal diperbarui di database. Silakan coba lagi atau hubungi Owner."
            );
            return;
          }

          recordPasswordChanged(role);
          setOldPassword("");
          setNewPassword("");
          setConfirmPassword("");
          setShowOldPw(false);
          setShowNewPw(false);
          setShowConfirmPw(false);
          setPasswordResetDone(true);
          setDbMustChangePassword(false);
          if (mustChangeFromUrl) {
            router.replace(pathname);
          }
          router.refresh();
          setSuccessMsg(
            "Password akun berhasil diperbarui. Anda kini dapat mengakses seluruh menu aplikasi."
          );
          return;
        } catch (err) {
          setErrorMsg(
            err instanceof Error ? err.message : "Terjadi kesalahan saat memperbarui password."
          );
          return;
        } finally {
          setIsUpdatingPassword(false);
        }
      }
    }

    recordPasswordChanged(role);
    setOldPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setShowOldPw(false);
    setShowNewPw(false);
    setShowConfirmPw(false);
    setPasswordResetDone(true);
    setDbMustChangePassword(false);
    if (mustChangeFromUrl) {
      router.replace(pathname);
    }
    setSuccessMsg("Password akun berhasil diperbarui.");
  };

  return (
    <div className="prf-page">
      {/* Header */}
      <div className="prf-header">
        <div>
          <span className="prf-badge">PROFIL AKUN</span>
          <h1 className="prf-title">Profil Akun</h1>
          <p className="prf-subtitle">Anda hanya dapat mengelola profil akun Anda sendiri.</p>
        </div>
      </div>

      {/* Banners */}
      {isMustChangePassword && (
        <div className="prf-banner warn" role="alert">
          <span>
            <strong>Wajib Ganti Password:</strong> Password akun Anda telah diatur ulang oleh Owner.
            Silakan buat password baru pada formulir Ubah Password sebelum mengakses menu lainnya.
          </span>
        </div>
      )}

      {successMsg && (
        <div className="prf-banner ok" role="status">
          <span>{successMsg}</span>
          <button
            type="button"
            className="prf-banner-close"
            onClick={() => setSuccessMsg(null)}
            aria-label="Tutup notifikasi"
          >
            ✕
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="prf-banner err" role="alert">
          <span>{errorMsg}</span>
          <button
            type="button"
            className="prf-banner-close"
            onClick={() => setErrorMsg(null)}
            aria-label="Tutup pesan galat"
          >
            ✕
          </button>
        </div>
      )}

      {/* Two-Column Content */}
      <div className="prf-grid">
        {/* Kiri: Profil & Foto */}
        <form onSubmit={handleSaveProfil} className="prf-card">
          <div className="prf-card-head">
            <h2 className="prf-card-title">Informasi Profil &amp; Foto</h2>
            <p className="prf-card-sub">
              Perubahan foto dan nama lengkap langsung diperbarui pada bilah samping akun.
            </p>
          </div>

          {/* Foto / Avatar Box */}
          <div className="prf-avatar-box">
            <div
              className="prf-avatar-circle"
              style={{
                backgroundColor: fotoDataUrl
                  ? "#F8FAFC"
                  : AVATAR_COLOR_MAP[avatarColor].bg,
              }}
            >
              {fotoDataUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={fotoDataUrl} alt={namaLengkap || roleLabel} className="prf-avatar-img" />
              ) : (
                <span>{initials}</span>
              )}
            </div>

            <div className="prf-avatar-meta">
              <div className="prf-avatar-name-row">
                <span className="prf-avatar-name">{namaLengkap || profil.namaLengkap}</span>
                <span className="prf-role-pill">
                  <span className="prf-role-dot" />
                  {roleLabel}
                </span>
              </div>

              <div className="prf-avatar-actions">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handlePhotoChange}
                  style={{ display: "none" }}
                />
                <button
                  type="button"
                  className="btn sm"
                  onClick={() => fileInputRef.current?.click()}
                >
                  {fotoDataUrl ? "Ganti foto" : "Unggah foto"}
                </button>
                {fotoDataUrl && (
                  <button
                    type="button"
                    className="btn sm dng"
                    onClick={handleRemovePhoto}
                  >
                    Hapus foto
                  </button>
                )}
              </div>

              {!fotoDataUrl && (
                <div className="prf-color-picker">
                  <span className="prf-color-label">Warna avatar:</span>
                  {(Object.keys(AVATAR_COLOR_MAP) as AvatarColor[]).map((key) => (
                    <button
                      key={key}
                      type="button"
                      className={`prf-color-swatch ${avatarColor === key ? "active" : ""}`}
                      style={{ backgroundColor: AVATAR_COLOR_MAP[key].bg }}
                      title={AVATAR_COLOR_MAP[key].label}
                      aria-label={`Pilih warna avatar ${AVATAR_COLOR_MAP[key].label}`}
                      onClick={() => setAvatarColor(key)}
                    />
                  ))}
                </div>
              )}

              <p className="prf-helper">JPG, PNG, atau WEBP maksimal 2 MB (opsional).</p>
            </div>
          </div>

          <div className="prf-field-row2">
            <div className="prf-field">
              <label className="prf-label">Nama lengkap</label>
              <input
                type="text"
                className="prf-input"
                value={namaLengkap}
                onChange={(e) => setNamaLengkap(e.target.value)}
                placeholder="Masukkan nama lengkap"
              />
            </div>

            <div className="prf-field">
              <label className="prf-label">Nama pengguna</label>
              <input
                type="text"
                className="prf-input"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Misal: admin01"
              />
            </div>
          </div>

          <div className="prf-field-row2">
            <div className="prf-field">
              <label className="prf-label">Email (opsional)</label>
              <input
                type="email"
                className="prf-input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nama@summit.local"
              />
            </div>

            <div className="prf-field">
              <label className="prf-label">Nomor WhatsApp / Telepon</label>
              <input
                type="text"
                className="prf-input"
                value={telepon}
                onChange={(e) => setTelepon(e.target.value)}
                placeholder="08xx-xxxx-xxxx"
              />
            </div>
          </div>

          <div className="prf-field-row2">
            <div className="prf-field">
              <label className="prf-label">Peran</label>
              <input type="text" className="prf-input" value={roleLabel} readOnly />
              <p className="prf-helper">Peran hanya dapat diubah oleh Owner.</p>
            </div>

            <div className="prf-field">
              <label className="prf-label">Cabang / Lokasi</label>
              <input
                type="text"
                className="prf-input"
                value={cabang}
                onChange={(e) => setCabang(e.target.value)}
                placeholder="19 Summit Adventure — Pusat"
              />
            </div>
          </div>

          <div className="prf-field">
            <label className="prf-label">Catatan / Bio singkat (opsional)</label>
            <textarea
              className="prf-textarea"
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Tugas harian, jam operasional, atau catatan akun..."
            />
          </div>

          <div className="prf-card-footer">
            <button type="button" className="btn" onClick={handleResetProfil}>
              Reset
            </button>
            <button type="submit" className="btn pri">
              Simpan profil
            </button>
          </div>
        </form>

        {/* Kanan: Ubah Password + Info Akun & Sesi */}
        <div className="prf-right-col">
          <form onSubmit={handleChangePassword} className="prf-card">
            <div className="prf-card-head">
              <h2 className="prf-card-title">Ubah password</h2>
              <p className="prf-card-sub">
                Masukkan password lama sebelum membuat password baru.
              </p>
            </div>

            <div className="prf-field">
              <label className="prf-label">Password lama</label>
              <div className="prf-pw-wrap">
                <input
                  type={showOldPw ? "text" : "password"}
                  className="prf-input"
                  value={oldPassword}
                  onChange={(e) => setOldPassword(e.target.value)}
                  placeholder="••••••••"
                />
                <button
                  type="button"
                  className="prf-pw-toggle"
                  onClick={() => setShowOldPw((v) => !v)}
                >
                  {showOldPw ? "Sembunyi" : "Lihat"}
                </button>
              </div>
            </div>

            <div className="prf-field">
              <label className="prf-label">Password baru</label>
              <div className="prf-pw-wrap">
                <input
                  type={showNewPw ? "text" : "password"}
                  className="prf-input"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimal 8 karakter"
                />
                <button
                  type="button"
                  className="prf-pw-toggle"
                  onClick={() => setShowNewPw((v) => !v)}
                >
                  {showNewPw ? "Sembunyi" : "Lihat"}
                </button>
              </div>
              <p className="prf-helper">Minimal 8 karakter.</p>

              {newPassword.length > 0 && (
                <div className="prf-strength-box">
                  <div className="prf-strength-head">
                    <span>Kekuatan password</span>
                    <strong style={{ color: pwStrength.color }}>{pwStrength.label}</strong>
                  </div>
                  <div className="prf-strength-track">
                    <div
                      className="prf-strength-fill"
                      style={{
                        width: pwStrength.width,
                        backgroundColor: pwStrength.color,
                      }}
                    />
                  </div>
                  <div className="prf-strength-checks">
                    <span className={pwStrength.hasMinLen ? "prf-check-ok" : ""}>
                      {pwStrength.hasMinLen ? "✓" : "•"} Min. 8 karakter
                    </span>
                    <span className={pwStrength.hasLetter ? "prf-check-ok" : ""}>
                      {pwStrength.hasLetter ? "✓" : "•"} Mengandung huruf
                    </span>
                    <span className={pwStrength.hasNumOrSymbol ? "prf-check-ok" : ""}>
                      {pwStrength.hasNumOrSymbol ? "✓" : "•"} Angka / simbol
                    </span>
                  </div>
                </div>
              )}
            </div>

            <div className="prf-field">
              <label className="prf-label">Konfirmasi password baru</label>
              <div className="prf-pw-wrap">
                <input
                  type={showConfirmPw ? "text" : "password"}
                  className="prf-input"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Ulangi password baru"
                />
                <button
                  type="button"
                  className="prf-pw-toggle"
                  onClick={() => setShowConfirmPw((v) => !v)}
                >
                  {showConfirmPw ? "Sembunyi" : "Lihat"}
                </button>
              </div>
              {confirmPassword.length > 0 && (
                <p
                  className="prf-helper"
                  style={{
                    color:
                      confirmPassword === newPassword
                        ? "var(--st-ok-t, #166534)"
                        : "var(--st-er-t, #991B1B)",
                  }}
                >
                  {confirmPassword === newPassword
                    ? "✓ Konfirmasi password cocok."
                    : "Konfirmasi password belum cocok."}
                </p>
              )}
            </div>

            <div className="prf-card-footer">
              <button
                type="submit"
                className="btn pri"
                disabled={isUpdatingPassword}
              >
                {isUpdatingPassword ? "Menyimpan..." : "Ubah password"}
              </button>
            </div>
          </form>

          {/* Ringkasan Akun & Sesi */}
          <div className="prf-card">
            <div className="prf-card-head">
              <h2 className="prf-card-title">Status Akun &amp; Aktivitas Keamanan</h2>
              <p className="prf-card-sub">
                Ringkasan sesi akun yang sedang aktif saat ini.
              </p>
            </div>

            <div className="prf-session-list">
              <div className="prf-session-row">
                <span className="prf-session-key">Status Akun</span>
                <span className="b ok">Aktif</span>
              </div>
              <div className="prf-session-row">
                <span className="prf-session-key">Terakhir Masuk</span>
                <span className="prf-session-val">{profil.terakhirLogin}</span>
              </div>
              <div className="prf-session-row">
                <span className="prf-session-key">Terakhir Ubah Profil</span>
                <span className="prf-session-val">{profil.terakhirDiubah}</span>
              </div>
              <div className="prf-session-row">
                <span className="prf-session-key">Terakhir Ubah Password</span>
                <span className="prf-session-val">{profil.terakhirUbahPassword}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ProfilPageContent({ role }: ProfilPageContentProps) {
  const profilMap = useSyncExternalStore(
    subscribeProfil,
    getProfilSnapshot,
    getProfilServerSnapshot
  );

  const profil = profilMap[role];

  return (
    <div className="main">
      <ProfilPageInner
        key={`${role}-${profil.username}-${profil.namaLengkap}-${profil.terakhirDiubah}-${profil.fotoDataUrl ? "img" : "init"}`}
        role={role}
        profil={profil}
      />
    </div>
  );
}

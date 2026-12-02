// src/features/profil/profilStore.ts
import { AvatarColor, ProfilAkunRecord, ProfilMap, ProfilRole } from "./types";

const KEY_PROFIL = "summit_profil_akun";
const EVENT_PROFIL = "summit_profil_updated";

export const AVATAR_COLOR_MAP: Record<AvatarColor, { label: string; bg: string }> = {
  night: { label: "Hitam Arang", bg: "#0D1117" },
  sky: { label: "Biru Langit", bg: "#0284C7" },
  forest: { label: "Hijau Hutan", bg: "#166534" },
  slate: { label: "Abu Gelap", bg: "#334155" },
};

export const INITIAL_PROFIL_MAP: ProfilMap = {
  admin: {
    role: "admin",
    namaLengkap: "Admin Toko",
    username: "admin01",
    email: "admin@summit.local",
    telepon: "0812-3400-5501",
    bio: "Petugas operasional kasir & pemeriksaan unit sewa (08.00 – 21.00 WIB).",
    cabang: "19 Summit Adventure — Pusat",
    avatarColor: "night",
    terakhirDiubah: "Belum ada perubahan",
    terakhirUbahPassword: "1 Nov 2026, 08.00 WIB",
    terakhirLogin: "Hari ini, 08.01 WIB",
  },
  owner: {
    role: "owner",
    namaLengkap: "Pemilik Toko",
    username: "owner01",
    email: "owner@summit.local",
    telepon: "0811-2200-9900",
    bio: "Pemilik dan penanggung jawab operasional 19 Summit Rental & Store.",
    cabang: "19 Summit Adventure — Pusat",
    avatarColor: "night",
    terakhirDiubah: "Belum ada perubahan",
    terakhirUbahPassword: "15 Okt 2026, 10.20 WIB",
    terakhirLogin: "Hari ini, 09.12 WIB",
  },
};

let cachedRaw: string | null | undefined = undefined;
let cachedMap: ProfilMap = INITIAL_PROFIL_MAP;

function formatWaktuSekarang(): string {
  const now = new Date();
  const bulan = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  const d = now.getDate();
  const m = bulan[now.getMonth()];
  const y = now.getFullYear();
  const jam = String(now.getHours()).padStart(2, "0");
  const mnt = String(now.getMinutes()).padStart(2, "0");
  return `${d} ${m} ${y}, ${jam}.${mnt} WIB`;
}

export function getInitials(nama: string, fallbackRole: ProfilRole = "admin"): string {
  const clean = (nama || "").trim();
  if (!clean) return fallbackRole === "owner" ? "OW" : "AD";
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

export function getStoredProfilMap(): ProfilMap {
  if (typeof window === "undefined") return INITIAL_PROFIL_MAP;
  try {
    const raw = localStorage.getItem(KEY_PROFIL);
    if (!raw) {
      localStorage.setItem(KEY_PROFIL, JSON.stringify(INITIAL_PROFIL_MAP));
      return INITIAL_PROFIL_MAP;
    }
    const parsed = JSON.parse(raw) as Partial<ProfilMap>;
    return {
      admin: { ...INITIAL_PROFIL_MAP.admin, ...(parsed.admin || {}) },
      owner: { ...INITIAL_PROFIL_MAP.owner, ...(parsed.owner || {}) },
    };
  } catch {
    return INITIAL_PROFIL_MAP;
  }
}

export function subscribeProfil(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(EVENT_PROFIL, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(EVENT_PROFIL, callback);
    window.removeEventListener("storage", callback);
  };
}

export function getProfilSnapshot(): ProfilMap {
  if (typeof window === "undefined") return INITIAL_PROFIL_MAP;
  try {
    const raw = localStorage.getItem(KEY_PROFIL);
    if (cachedRaw !== undefined && raw === cachedRaw) {
      return cachedMap;
    }
    const resolved = getStoredProfilMap();
    cachedRaw = localStorage.getItem(KEY_PROFIL);
    cachedMap = resolved;
    return cachedMap;
  } catch {
    return cachedMap;
  }
}

export function getProfilServerSnapshot(): ProfilMap {
  return INITIAL_PROFIL_MAP;
}

function commitProfilMap(next: ProfilMap): ProfilMap {
  localStorage.setItem(KEY_PROFIL, JSON.stringify(next));
  cachedRaw = localStorage.getItem(KEY_PROFIL);
  cachedMap = next;
  window.dispatchEvent(new Event(EVENT_PROFIL));
  return next;
}

export function updateProfilAkun(
  role: ProfilRole,
  patch: Partial<Omit<ProfilAkunRecord, "role">>
): ProfilMap {
  const current = getStoredProfilMap();
  const prev = current[role];
  const next: ProfilMap = {
    ...current,
    [role]: {
      ...prev,
      ...patch,
      role,
      terakhirDiubah: formatWaktuSekarang(),
    },
  };
  return commitProfilMap(next);
}

export function recordPasswordChanged(role: ProfilRole): ProfilMap {
  const current = getStoredProfilMap();
  const prev = current[role];
  const next: ProfilMap = {
    ...current,
    [role]: {
      ...prev,
      terakhirUbahPassword: formatWaktuSekarang(),
    },
  };
  return commitProfilMap(next);
}

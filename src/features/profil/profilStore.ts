// src/features/profil/profilStore.ts
import { isSupabaseConfigured } from "@/lib/supabase/browser";
import { registerCacheResetter } from "@/lib/cache-reset";
import { AvatarColor, ProfilAkunRecord, ProfilMap, ProfilRole } from "./types";
import {
  fetchCurrentProfilFromSupabase,
  syncSaveProfilToSupabase,
} from "./profilSupabase";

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

const PROFIL_TTL_MS = 60_000;

let profilHydrated = false;
let lastHydratedAt = 0;
let profilHydrationPromise: Promise<boolean> | null = null;
let cacheWarmed = false;
let cachedMap: ProfilMap = INITIAL_PROFIL_MAP;

function warmProfilFromLocalStorage(): void {
  if (cacheWarmed || typeof window === "undefined") return;
  cacheWarmed = true;
  try {
    const raw = localStorage.getItem(KEY_PROFIL);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ProfilMap>;
      cachedMap = {
        admin: { ...INITIAL_PROFIL_MAP.admin, ...(parsed.admin || {}) },
        owner: { ...INITIAL_PROFIL_MAP.owner, ...(parsed.owner || {}) },
      };
    } else if (!isSupabaseConfigured()) {
      localStorage.setItem(KEY_PROFIL, JSON.stringify(INITIAL_PROFIL_MAP));
    }
  } catch {
    // Gunakan cache memori
  }
}

registerCacheResetter(() => {
  profilHydrated = false;
  lastHydratedAt = 0;
  profilHydrationPromise = null;
  cacheWarmed = false;
  cachedMap = INITIAL_PROFIL_MAP;
  if (typeof window !== "undefined") {
    try {
      localStorage.removeItem(KEY_PROFIL);
    } catch {
      // ignore
    }
  }
});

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

function commitProfilMap(next: ProfilMap): ProfilMap {
  cachedMap = next;
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(KEY_PROFIL, JSON.stringify(next));
    } catch {
      // Abaikan quota storage error
    }
    window.dispatchEvent(new Event(EVENT_PROFIL));
  }
  return next;
}

export async function ensureProfilHydrated(force = false): Promise<boolean> {
  if (typeof window === "undefined") return false;
  if (!isSupabaseConfigured()) {
    profilHydrated = true;
    return false;
  }
  if (!force && profilHydrated && Date.now() - lastHydratedAt < PROFIL_TTL_MS) {
    return true;
  }
  if (!force && profilHydrationPromise) return profilHydrationPromise;

  profilHydrationPromise = (async () => {
    try {
      const res = await fetchCurrentProfilFromSupabase();
      profilHydrated = true;
      lastHydratedAt = Date.now();
      if (res) {
        commitProfilMap({
          ...cachedMap,
          [res.role]: res.record,
        });
      }
      return true;
    } catch (err) {
      console.error("[profilStore] Gagal memuat profil dari Supabase:", err);
      return false;
    } finally {
      profilHydrationPromise = null;
    }
  })();

  return profilHydrationPromise;
}

export function getStoredProfilMap(): ProfilMap {
  if (typeof window === "undefined") return INITIAL_PROFIL_MAP;
  warmProfilFromLocalStorage();
  if (isSupabaseConfigured()) {
    if (!profilHydrated || Date.now() - lastHydratedAt >= PROFIL_TTL_MS) {
      void ensureProfilHydrated();
    }
  }
  return cachedMap;
}

export function subscribeProfil(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  if (!profilHydrated) {
    void ensureProfilHydrated();
  }
  window.addEventListener(EVENT_PROFIL, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(EVENT_PROFIL, callback);
    window.removeEventListener("storage", callback);
  };
}

export function getProfilSnapshot(): ProfilMap {
  return cachedMap;
}

export function getProfilServerSnapshot(): ProfilMap {
  return INITIAL_PROFIL_MAP;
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
  const committed = commitProfilMap(next);

  if (isSupabaseConfigured()) {
    void syncSaveProfilToSupabase(patch)
      .then(() => ensureProfilHydrated(true))
      .catch((err) => {
        console.error("[profilStore] Gagal menyimpan profil ke Supabase:", err);
      });
  }

  return committed;
}

export async function updateProfilAkunAsync(
  role: ProfilRole,
  patch: Partial<Omit<ProfilAkunRecord, "role">>
): Promise<ProfilMap> {
  if (!isSupabaseConfigured()) {
    return updateProfilAkun(role, patch);
  }
  await syncSaveProfilToSupabase(patch);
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
  const committed = commitProfilMap(next);
  void ensureProfilHydrated(true);
  return committed;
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

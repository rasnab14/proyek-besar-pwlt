// src/features/pengguna/hakAksesStore.ts
import { isSupabaseConfigured } from "@/lib/supabase/browser";
import { registerCacheResetter } from "@/lib/cache-reset";
import { appendRiwayatAktivitas } from "@/features/riwayat/riwayatStore";
import { PerubahanField } from "@/features/riwayat/types";
import { DEFAULT_MATRIKS_ADMIN, MATRIKS_AKSES_ROWS } from "./mockData";
import { MatriksAksesAdminMap } from "./types";
import {
  fetchMatriksAksesFromSupabase,
  syncMatriksAksesToSupabase,
} from "./penggunaSupabase";

const KEY_MATRIKS = "summit_matriks_hak_akses";
const EVENT_MATRIKS = "summit_matriks_updated";

const MATRIKS_TTL_MS = 60_000;

let matriksHydrated = false;
let lastHydratedAt = 0;
let matriksHydrationPromise: Promise<boolean> | null = null;
let cacheWarmed = false;
let cachedMap: MatriksAksesAdminMap = DEFAULT_MATRIKS_ADMIN;

function warmMatriksFromLocalStorage(): void {
  if (cacheWarmed || typeof window === "undefined") return;
  cacheWarmed = true;
  try {
    const raw = localStorage.getItem(KEY_MATRIKS);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<MatriksAksesAdminMap>;
      cachedMap = sanitizeMatriks(parsed);
    } else if (!isSupabaseConfigured()) {
      localStorage.setItem(KEY_MATRIKS, JSON.stringify(DEFAULT_MATRIKS_ADMIN));
    }
  } catch {
    // Gunakan cache memori
  }
}

registerCacheResetter(() => {
  matriksHydrated = false;
  lastHydratedAt = 0;
  matriksHydrationPromise = null;
  cacheWarmed = false;
  cachedMap = DEFAULT_MATRIKS_ADMIN;
  if (typeof window !== "undefined") {
    try {
      localStorage.removeItem(KEY_MATRIKS);
    } catch {
      // ignore
    }
  }
});

function sanitizeMatriks(input: Partial<MatriksAksesAdminMap> | null | undefined): MatriksAksesAdminMap {
  const result: MatriksAksesAdminMap = { ...DEFAULT_MATRIKS_ADMIN };
  for (const row of MATRIKS_AKSES_ROWS) {
    if (row.adminTerkunci) {
      result[row.kode] = false;
    } else if (input && typeof input[row.kode] === "boolean") {
      result[row.kode] = Boolean(input[row.kode]);
    }
  }
  return result;
}

function commitMatriks(sanitized: MatriksAksesAdminMap): void {
  cachedMap = sanitized;
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(KEY_MATRIKS, JSON.stringify(sanitized));
    } catch {
      // Abaikan quota storage error
    }
    window.dispatchEvent(new Event(EVENT_MATRIKS));
  }
}

export async function ensureMatriksAksesHydrated(force = false): Promise<boolean> {
  if (typeof window === "undefined") return false;
  if (!isSupabaseConfigured()) {
    matriksHydrated = true;
    return false;
  }

  if (!force && matriksHydrated && Date.now() - lastHydratedAt < MATRIKS_TTL_MS) {
    return true;
  }
  if (!force && matriksHydrationPromise) return matriksHydrationPromise;

  matriksHydrationPromise = (async () => {
    try {
      const remote = await fetchMatriksAksesFromSupabase();
      if (!remote) return false;
      matriksHydrated = true;
      lastHydratedAt = Date.now();
      commitMatriks(sanitizeMatriks(remote));
      return true;
    } catch (err) {
      console.error("[hakAksesStore] Gagal memuat matriks hak akses dari Supabase:", err);
      return false;
    } finally {
      matriksHydrationPromise = null;
    }
  })();

  return matriksHydrationPromise;
}

export function getStoredMatriksAkses(): MatriksAksesAdminMap {
  if (typeof window === "undefined") return DEFAULT_MATRIKS_ADMIN;
  warmMatriksFromLocalStorage();
  if (isSupabaseConfigured()) {
    if (!matriksHydrated || Date.now() - lastHydratedAt >= MATRIKS_TTL_MS) {
      void ensureMatriksAksesHydrated();
    }
  }
  return cachedMap;
}

export function subscribeMatriksAkses(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  if (!matriksHydrated) {
    void ensureMatriksAksesHydrated();
  }
  window.addEventListener(EVENT_MATRIKS, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(EVENT_MATRIKS, callback);
    window.removeEventListener("storage", callback);
  };
}

export function getMatriksAksesSnapshot(): MatriksAksesAdminMap {
  return cachedMap;
}

export function getMatriksAksesServerSnapshot(): MatriksAksesAdminMap {
  return DEFAULT_MATRIKS_ADMIN;
}

export function saveMatriksAksesAdmin(
  nextMap: MatriksAksesAdminMap
): { ok: true; changedCount: number } {
  const current = getStoredMatriksAkses();
  const sanitized = sanitizeMatriks(nextMap);

  const changes: PerubahanField[] = [];
  for (const row of MATRIKS_AKSES_ROWS) {
    if (row.adminTerkunci) continue;
    if (current[row.kode] !== sanitized[row.kode]) {
      changes.push({
        field: `Admin · ${row.label}`,
        sebelum: current[row.kode] ? "Diizinkan" : "Tidak diizinkan",
        sesudah: sanitized[row.kode] ? "Diizinkan" : "Tidak diizinkan",
      });
    }
  }

  if (changes.length === 0) {
    return { ok: true, changedCount: 0 };
  }

  commitMatriks(sanitized);

  if (isSupabaseConfigured()) {
    void syncMatriksAksesToSupabase(sanitized).catch((err) => {
      console.error("[hakAksesStore] Gagal menyimpan matriks ke Supabase:", err);
    });
  }

  appendRiwayatAktivitas({
    penggunaNama: "Pemilik Toko",
    penggunaPeran: "owner",
    jenis: "ubah",
    entitas: "pengguna",
    entitasLabel: "Hak Akses",
    dataTerkaitKode: "Peran Admin",
    keterangan: `Memperbarui ${changes.length} pengaturan matriks hak akses untuk peran Admin.`,
    perubahan: changes,
  });

  return { ok: true, changedCount: changes.length };
}

export async function saveMatriksAksesAdminAsync(
  nextMap: MatriksAksesAdminMap
): Promise<{ ok: true; changedCount: number }> {
  const current = getStoredMatriksAkses();
  const sanitized = sanitizeMatriks(nextMap);

  const changes: PerubahanField[] = [];
  for (const row of MATRIKS_AKSES_ROWS) {
    if (row.adminTerkunci) continue;
    if (current[row.kode] !== sanitized[row.kode]) {
      changes.push({
        field: `Admin · ${row.label}`,
        sebelum: current[row.kode] ? "Diizinkan" : "Tidak diizinkan",
        sesudah: sanitized[row.kode] ? "Diizinkan" : "Tidak diizinkan",
      });
    }
  }

  if (changes.length === 0) {
    return { ok: true, changedCount: 0 };
  }

  if (isSupabaseConfigured()) {
    await syncMatriksAksesToSupabase(sanitized);
  }
  commitMatriks(sanitized);

  appendRiwayatAktivitas({
    penggunaNama: "Pemilik Toko",
    penggunaPeran: "owner",
    jenis: "ubah",
    entitas: "pengguna",
    entitasLabel: "Hak Akses",
    dataTerkaitKode: "Peran Admin",
    keterangan: `Memperbarui ${changes.length} pengaturan matriks hak akses untuk peran Admin.`,
    perubahan: changes,
  });

  return { ok: true, changedCount: changes.length };
}

export function resetMatriksAksesDefault(): { ok: true; changedCount: number } {
  return saveMatriksAksesAdmin(DEFAULT_MATRIKS_ADMIN);
}

export async function resetMatriksAksesDefaultAsync(): Promise<{
  ok: true;
  changedCount: number;
}> {
  return saveMatriksAksesAdminAsync(DEFAULT_MATRIKS_ADMIN);
}

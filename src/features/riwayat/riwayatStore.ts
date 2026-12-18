// src/features/riwayat/riwayatStore.ts
// Audit log append-only: catatan riwayat aktivitas tidak boleh diubah atau dihapus (KF M.14)
import { isSupabaseConfigured } from "@/lib/supabase/browser";
import { registerCacheResetter } from "@/lib/cache-reset";
import { RiwayatAktivitasRecord } from "./types";
import { INITIAL_RIWAYAT_AKTIVITAS } from "./mockData";
import {
  fetchAllRiwayatFromSupabase,
  syncAppendRiwayatToSupabase,
} from "./riwayatSupabase";

const KEY_RIWAYAT = "summit_riwayat_aktivitas";
const EVENT_RIWAYAT = "summit_riwayat_updated";

const EMPTY_RIWAYAT: RiwayatAktivitasRecord[] = [];

const RIWAYAT_TTL_MS = 30_000;

let riwayatHydrated = false;
let lastHydratedAt = 0;
let riwayatHydrationPromise: Promise<boolean> | null = null;
let cacheWarmed = false;
let cachedList: RiwayatAktivitasRecord[] = isSupabaseConfigured()
  ? EMPTY_RIWAYAT
  : INITIAL_RIWAYAT_AKTIVITAS;

function warmRiwayatFromLocalStorage(): void {
  if (cacheWarmed || typeof window === "undefined") return;
  cacheWarmed = true;
  try {
    const raw = localStorage.getItem(KEY_RIWAYAT);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        cachedList = parsed;
        return;
      }
    }
    if (!isSupabaseConfigured()) {
      localStorage.setItem(KEY_RIWAYAT, JSON.stringify(INITIAL_RIWAYAT_AKTIVITAS));
      cachedList = INITIAL_RIWAYAT_AKTIVITAS;
    }
  } catch {
    // Gunakan cache memori
  }
}

registerCacheResetter(() => {
  riwayatHydrated = false;
  lastHydratedAt = 0;
  riwayatHydrationPromise = null;
  cacheWarmed = false;
  cachedList = isSupabaseConfigured() ? EMPTY_RIWAYAT : INITIAL_RIWAYAT_AKTIVITAS;
  if (typeof window !== "undefined") {
    try {
      localStorage.removeItem(KEY_RIWAYAT);
    } catch {
      // ignore
    }
  }
});

function commitRiwayat(updated: RiwayatAktivitasRecord[]): RiwayatAktivitasRecord[] {
  cacheWarmed = true;
  cachedList = updated;
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(KEY_RIWAYAT, JSON.stringify(updated));
    } catch {
      // Abaikan quota storage error
    }
    window.dispatchEvent(new Event(EVENT_RIWAYAT));
  }
  return updated;
}

export function hasRiwayatHydrated(): boolean {
  return riwayatHydrated;
}

export async function ensureRiwayatHydrated(force = false): Promise<boolean> {
  if (typeof window === "undefined") return false;

  if (!isSupabaseConfigured()) {
    warmRiwayatFromLocalStorage();
    riwayatHydrated = true;
    return false;
  }

  if (!force && riwayatHydrated && Date.now() - lastHydratedAt < RIWAYAT_TTL_MS) {
    return true;
  }
  if (!force && riwayatHydrationPromise) return riwayatHydrationPromise;

  riwayatHydrationPromise = (async () => {
    try {
      const rows = await fetchAllRiwayatFromSupabase();
      if (!rows) return false;
      riwayatHydrated = true;
      lastHydratedAt = Date.now();
      commitRiwayat(rows);
      return true;
    } catch (err) {
      console.error("[riwayatStore] Gagal menyinkronkan riwayat dari Supabase:", err);
      return false;
    } finally {
      riwayatHydrationPromise = null;
    }
  })();

  return riwayatHydrationPromise;
}

export function getStoredRiwayat(): RiwayatAktivitasRecord[] {
  if (typeof window === "undefined") {
    return isSupabaseConfigured() ? EMPTY_RIWAYAT : INITIAL_RIWAYAT_AKTIVITAS;
  }

  warmRiwayatFromLocalStorage();

  if (isSupabaseConfigured()) {
    if (!riwayatHydrated || Date.now() - lastHydratedAt >= RIWAYAT_TTL_MS) {
      void ensureRiwayatHydrated();
    }
    return cachedList;
  }

  return cachedList;
}

export function subscribeRiwayat(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  if (!riwayatHydrated) {
    void ensureRiwayatHydrated();
  }
  window.addEventListener(EVENT_RIWAYAT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(EVENT_RIWAYAT, callback);
    window.removeEventListener("storage", callback);
  };
}

export function getRiwayatSnapshot(): RiwayatAktivitasRecord[] {
  return cachedList;
}

export function getRiwayatServerSnapshot(): RiwayatAktivitasRecord[] {
  return isSupabaseConfigured() ? EMPTY_RIWAYAT : INITIAL_RIWAYAT_AKTIVITAS;
}

/** Menambahkan catatan aktivitas baru secara append-only (tanpa ubah/hapus log lama) */
export function appendRiwayatAktivitas(
  entry: Omit<RiwayatAktivitasRecord, "id" | "waktuDisplay" | "tanggalIso" | "waktuLengkap">
): RiwayatAktivitasRecord[] {
  const now = new Date();
  const bulanPendek = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  const bulanPanjang = [
    "Januari",
    "Februari",
    "Maret",
    "April",
    "Mei",
    "Juni",
    "Juli",
    "Agustus",
    "September",
    "Oktober",
    "November",
    "Desember",
  ];
  const d = now.getDate();
  const mIdx = now.getMonth();
  const y = now.getFullYear();
  const jam = String(now.getHours()).padStart(2, "0");
  const mnt = String(now.getMinutes()).padStart(2, "0");

  const next: RiwayatAktivitasRecord = {
    ...entry,
    id: `rwy-${Date.now()}`,
    waktuDisplay: `${d} ${bulanPendek[mIdx]}, ${jam}.${mnt}`,
    tanggalIso: `${y}-${String(mIdx + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
    waktuLengkap: `${d} ${bulanPanjang[mIdx]} ${y} · ${jam}.${mnt} WIB`,
  };

  const current = getStoredRiwayat();
  const updated = commitRiwayat([next, ...current]);

  if (isSupabaseConfigured()) {
    void syncAppendRiwayatToSupabase(entry).then(() => ensureRiwayatHydrated(true));
  }

  return updated;
}

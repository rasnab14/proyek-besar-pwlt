// components/pelanggan/pelangganStore.ts
import { isSupabaseConfigured } from "@/lib/supabase/browser";
import { registerCacheResetter } from "@/lib/cache-reset";
import { PelangganRecord } from "./types";
import { INITIAL_PELANGGAN } from "./mockData";
import {
  fetchAllPelangganFromSupabase,
  syncDeletePelangganInSupabase,
  syncUpsertPelangganToSupabase,
} from "./pelangganSupabase";
import { isNumericDbId } from "@/features/barang/barangSupabase";

const KEY_PELANGGAN = "summit_data_pelanggan";
const KEY_PELANGGAN_HYDRATED = "summit_pelanggan_supabase_hydrated";
const EMPTY_PELANGGAN: PelangganRecord[] = [];
const isRemoteMode = () => isSupabaseConfigured();

const PELANGGAN_TTL_MS = 60_000;

let cachedRaw: string | null | undefined = undefined;
let cachedList: PelangganRecord[] = isRemoteMode() ? EMPTY_PELANGGAN : INITIAL_PELANGGAN;

let cacheWarmed = false;
let memoryHydrated = false;
let inFlightHydration: Promise<boolean> | null = null;
let lastHydratedAt = 0;

function warmPelangganFromLocalStorage(): void {
  if (cacheWarmed || typeof window === "undefined") return;
  cacheWarmed = true;
  try {
    const raw = localStorage.getItem(KEY_PELANGGAN);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        cachedRaw = raw;
        cachedList = parsed;
      }
    }
  } catch {
    // Gunakan cache memori
  }
}

registerCacheResetter(() => {
  cacheWarmed = false;
  memoryHydrated = false;
  inFlightHydration = null;
  lastHydratedAt = 0;
  cachedRaw = undefined;
  cachedList = isRemoteMode() ? EMPTY_PELANGGAN : INITIAL_PELANGGAN;
  if (typeof window !== "undefined") {
    try {
      localStorage.removeItem(KEY_PELANGGAN);
      sessionStorage.removeItem(KEY_PELANGGAN_HYDRATED);
    } catch {
      // ignore
    }
  }
});

export function hasPelangganHydrated(): boolean {
  if (memoryHydrated) return true;
  if (typeof window === "undefined") return false;
  try {
    return sessionStorage.getItem(KEY_PELANGGAN_HYDRATED) === "1";
  } catch {
    return false;
  }
}

function notifyPelangganUpdated() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("summit_pelanggan_updated"));
  }
}

export function ensurePelangganHydrated(force = false): Promise<boolean> {
  if (typeof window === "undefined" || !isSupabaseConfigured()) {
    return Promise.resolve(false);
  }
  if (!force && memoryHydrated && Date.now() - lastHydratedAt < PELANGGAN_TTL_MS) {
    return Promise.resolve(true);
  }
  if (!force && inFlightHydration) {
    return inFlightHydration;
  }

  const run = (async () => {
    try {
      const list = await fetchAllPelangganFromSupabase();
      if (!list) return false;

      const json = JSON.stringify(list);
      localStorage.setItem(KEY_PELANGGAN, json);
      try {
        sessionStorage.setItem(KEY_PELANGGAN_HYDRATED, "1");
      } catch {
        // ignore
      }
      cacheWarmed = true;
      cachedRaw = json;
      cachedList = list;
      memoryHydrated = true;
      lastHydratedAt = Date.now();
      notifyPelangganUpdated();
      return true;
    } catch (err) {
      console.warn("ensurePelangganHydrated gagal:", err);
      return false;
    } finally {
      inFlightHydration = null;
    }
  })();

  inFlightHydration = run;
  return run;
}

export function subscribePelanggan(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("summit_pelanggan_updated", callback);
  window.addEventListener("storage", callback);
  void ensurePelangganHydrated();
  return () => {
    window.removeEventListener("summit_pelanggan_updated", callback);
    window.removeEventListener("storage", callback);
  };
}

export function getPelangganSnapshot(): PelangganRecord[] {
  if (typeof window === "undefined") {
    return isRemoteMode() ? EMPTY_PELANGGAN : INITIAL_PELANGGAN;
  }
  try {
    const raw = localStorage.getItem(KEY_PELANGGAN);
    if (cachedRaw !== undefined && raw === cachedRaw) {
      return cachedList;
    }
    const resolved = getStoredPelanggan();
    cachedRaw = localStorage.getItem(KEY_PELANGGAN);
    cachedList = resolved;
    return cachedList;
  } catch {
    return cachedList;
  }
}

export function getPelangganServerSnapshot(): PelangganRecord[] {
  return isRemoteMode() ? EMPTY_PELANGGAN : INITIAL_PELANGGAN;
}

export function getStoredPelanggan(): PelangganRecord[] {
  if (typeof window === "undefined") {
    return isRemoteMode() ? EMPTY_PELANGGAN : INITIAL_PELANGGAN;
  }
  warmPelangganFromLocalStorage();
  if ((!memoryHydrated || Date.now() - lastHydratedAt >= PELANGGAN_TTL_MS) && isSupabaseConfigured()) {
    void ensurePelangganHydrated();
  }
  if (isSupabaseConfigured() || hasPelangganHydrated()) {
    return cachedList;
  }
  try {
    const raw = localStorage.getItem(KEY_PELANGGAN);
    if (!raw) {
      localStorage.setItem(KEY_PELANGGAN, JSON.stringify(INITIAL_PELANGGAN));
      cachedList = INITIAL_PELANGGAN;
      return INITIAL_PELANGGAN;
    }
    const parsed: PelangganRecord[] = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return INITIAL_PELANGGAN;
    }

    let hasUpdated = false;
    INITIAL_PELANGGAN.forEach((initP) => {
      const existingIdx = parsed.findIndex(
        (p) => p.id === initP.id || p.kode === initP.kode
      );
      if (existingIdx < 0) {
        parsed.push(initP);
        hasUpdated = true;
        return;
      }

      const existing = parsed[existingIdx];
      if (!existing.riwayatTransaksi || existing.riwayatTransaksi.length === 0) {
        if (initP.riwayatTransaksi && initP.riwayatTransaksi.length > 0) {
          parsed[existingIdx] = {
            ...existing,
            riwayatTransaksi: initP.riwayatTransaksi,
          };
          hasUpdated = true;
        }
        return;
      }

      if (initP.riwayatTransaksi && initP.riwayatTransaksi.length > 0) {
        const mergedRiwayat = existing.riwayatTransaksi.map((trx) => {
          const initTrx = initP.riwayatTransaksi?.find(
            (it) => it.id === trx.id || it.kode === trx.kode
          );
          if (!initTrx) return trx;

          let changed = false;
          const nextTrx = { ...trx };
          if (nextTrx.rincianItems === undefined && initTrx.rincianItems !== undefined) {
            nextTrx.rincianItems = initTrx.rincianItems;
            changed = true;
          }
          if (nextTrx.durasi === undefined && initTrx.durasi !== undefined) {
            nextTrx.durasi = initTrx.durasi;
            changed = true;
          }
          if (nextTrx.metodePembayaran === undefined && initTrx.metodePembayaran !== undefined) {
            nextTrx.metodePembayaran = initTrx.metodePembayaran;
            changed = true;
          }
          if (nextTrx.jaminan === undefined && initTrx.jaminan !== undefined) {
            nextTrx.jaminan = initTrx.jaminan;
            changed = true;
          }
          if (nextTrx.dp === undefined && initTrx.dp !== undefined) {
            nextTrx.dp = initTrx.dp;
            changed = true;
          }
          if (nextTrx.petugas === undefined && initTrx.petugas !== undefined) {
            nextTrx.petugas = initTrx.petugas;
            changed = true;
          }
          if (nextTrx.catatan === undefined && initTrx.catatan !== undefined) {
            nextTrx.catatan = initTrx.catatan;
            changed = true;
          }
          if (changed) hasUpdated = true;
          return nextTrx;
        });

        parsed[existingIdx] = {
          ...existing,
          riwayatTransaksi: mergedRiwayat,
        };
      }
    });
    if (hasUpdated) {
      localStorage.setItem(KEY_PELANGGAN, JSON.stringify(parsed));
    }
    return parsed;
  } catch {
    return isSupabaseConfigured() ? EMPTY_PELANGGAN : INITIAL_PELANGGAN;
  }
}

export function saveOrUpdatePelanggan(item: PelangganRecord): PelangganRecord[] {
  const current = getStoredPelanggan();
  const idx = current.findIndex((p) => p.id === item.id || p.kode === item.kode);
  let updated: PelangganRecord[];
  let recordToSync: PelangganRecord;

  if (idx >= 0) {
    recordToSync = { ...current[idx], ...item };
    updated = [...current];
    updated[idx] = recordToSync;
  } else {
    const maxNum = current.reduce((max, p) => {
      const m = p.kode?.match(/PLG?-(\d+)/i);
      const n = m ? parseInt(m[1], 10) : 0;
      return n > max ? n : max;
    }, current.length);
    const nextNum = maxNum + 1;
    const autoKode = item.kode || `PL-${String(nextNum).padStart(4, "0")}`;
    recordToSync = {
      ...item,
      id: item.id || `plg-${Date.now()}`,
      kode: autoKode,
      transaksiSewa: item.transaksiSewa ?? 0,
      transaksiJual: item.transaksiJual ?? 0,
      dibuatPada: item.dibuatPada || new Date().toISOString().split("T")[0],
    };
    updated = [recordToSync, ...current];
  }
  localStorage.setItem(KEY_PELANGGAN, JSON.stringify(updated));
  cachedRaw = localStorage.getItem(KEY_PELANGGAN);
  cachedList = updated;
  notifyPelangganUpdated();

  if (isSupabaseConfigured()) {
    void syncUpsertPelangganToSupabase(recordToSync).then((res) => {
      if (res.ok) {
        void ensurePelangganHydrated(true);
      } else {
        console.warn("Gagal sinkronisasi pelanggan ke Supabase:", res.error);
      }
    });
  }

  return updated;
}

/**
 * Menyimpan pelanggan baru dari modal "+ Tambah Pelanggan Baru" ke pelangganStore
 * sekaligus menyinkronkan ke Supabase agar persisten lintas perangkat & halaman.
 */
export function upsertPelangganFromQuickAdd(input: {
  nama: string;
  telepon: string;
  alamat?: string;
}): PelangganRecord {
  const namaClean = input.nama.trim();
  const teleponClean = input.telepon.trim();
  const alamatClean = input.alamat?.trim();
  const normalizePhone = (v: string) => v.replace(/\D/g, "");
  const phoneKey = normalizePhone(teleponClean);

  const current = getStoredPelanggan();
  const existing = current.find(
    (p) =>
      (phoneKey && normalizePhone(p.telepon) === phoneKey) ||
      (p.nama.trim().toLowerCase() === namaClean.toLowerCase() &&
        p.telepon.trim() === teleponClean)
  );

  if (existing) {
    const nextAlamat =
      alamatClean && (!existing.alamat || existing.alamat === "-" || existing.alamat === "—")
        ? alamatClean
        : existing.alamat;
    if (nextAlamat !== existing.alamat) {
      const updatedRecord: PelangganRecord = { ...existing, alamat: nextAlamat };
      saveOrUpdatePelanggan(updatedRecord);
      return updatedRecord;
    }
    return existing;
  }

  const maxNum = current.reduce((max, p) => {
    const m = p.kode?.match(/PLG?-(\d+)/i);
    const n = m ? parseInt(m[1], 10) : 0;
    return n > max ? n : max;
  }, current.length);
  const autoKode = `PL-${String(maxNum + 1).padStart(4, "0")}`;
  const newRecord: PelangganRecord = {
    id: `plg-${Date.now()}`,
    kode: autoKode,
    nama: namaClean,
    telepon: teleponClean,
    alamat: alamatClean || "—",
    transaksiSewa: 0,
    transaksiJual: 0,
    dibuatPada: new Date().toISOString().split("T")[0],
    riwayatTransaksi: [],
  };

  const updated = [newRecord, ...current];
  localStorage.setItem(KEY_PELANGGAN, JSON.stringify(updated));
  cachedRaw = localStorage.getItem(KEY_PELANGGAN);
  cachedList = updated;
  notifyPelangganUpdated();

  if (isSupabaseConfigured()) {
    void syncUpsertPelangganToSupabase(newRecord).then((res) => {
      if (res.ok) {
        void ensurePelangganHydrated(true);
      } else {
        console.warn("Gagal menyimpan quick-add pelanggan ke Supabase:", res.error);
      }
    });
  }

  return newRecord;
}

export async function saveOrUpdatePelangganAsync(
  item: PelangganRecord
): Promise<{ ok: true; record: PelangganRecord } | { ok: false; error: string }> {
  const current = getStoredPelanggan();
  const idx = current.findIndex((p) => p.id === item.id || p.kode === item.kode);
  let recordToSync: PelangganRecord;

  if (idx >= 0) {
    recordToSync = { ...current[idx], ...item };
  } else {
    const maxNum = current.reduce((max, p) => {
      const m = p.kode?.match(/PLG?-(\d+)/i);
      const n = m ? parseInt(m[1], 10) : 0;
      return n > max ? n : max;
    }, current.length);
    const nextNum = maxNum + 1;
    recordToSync = {
      ...item,
      id: item.id || `plg-${Date.now()}`,
      kode: item.kode || `PL-${String(nextNum).padStart(4, "0")}`,
      transaksiSewa: item.transaksiSewa ?? 0,
      transaksiJual: item.transaksiJual ?? 0,
      dibuatPada: item.dibuatPada || new Date().toISOString().split("T")[0],
    };
  }

  if (isSupabaseConfigured()) {
    const res = await syncUpsertPelangganToSupabase(recordToSync);
    if (!res.ok) {
      return { ok: false, error: res.error };
    }
    recordToSync = { ...recordToSync, id: res.id, kode: res.kode };
    const updated =
      idx >= 0
        ? current.map((p, i) => (i === idx ? recordToSync : p))
        : [recordToSync, ...current];
    const json = JSON.stringify(updated);
    localStorage.setItem(KEY_PELANGGAN, json);
    cachedRaw = json;
    cachedList = updated;
    notifyPelangganUpdated();
    void ensurePelangganHydrated(true);
    return { ok: true, record: recordToSync };
  }

  const updated =
    idx >= 0
      ? current.map((p, i) => (i === idx ? recordToSync : p))
      : [recordToSync, ...current];
  localStorage.setItem(KEY_PELANGGAN, JSON.stringify(updated));
  cachedRaw = localStorage.getItem(KEY_PELANGGAN);
  cachedList = updated;
  notifyPelangganUpdated();
  return { ok: true, record: recordToSync };
}

export async function upsertPelangganFromQuickAddAsync(input: {
  nama: string;
  telepon: string;
  alamat?: string;
}): Promise<{ ok: true; record: PelangganRecord } | { ok: false; error: string }> {
  const namaClean = input.nama.trim();
  const teleponClean = input.telepon.trim();
  const alamatClean = input.alamat?.trim();
  const normalizePhone = (v: string) => v.replace(/\D/g, "");
  const phoneKey = normalizePhone(teleponClean);

  const current = getStoredPelanggan();
  const existing = current.find(
    (p) =>
      (phoneKey && normalizePhone(p.telepon) === phoneKey) ||
      (p.nama.trim().toLowerCase() === namaClean.toLowerCase() &&
        p.telepon.trim() === teleponClean)
  );

  if (existing) {
    const nextAlamat =
      alamatClean && (!existing.alamat || existing.alamat === "-" || existing.alamat === "—")
        ? alamatClean
        : existing.alamat;
    if (nextAlamat !== existing.alamat) {
      return saveOrUpdatePelangganAsync({ ...existing, alamat: nextAlamat });
    }
    return { ok: true, record: existing };
  }

  return saveOrUpdatePelangganAsync({
    id: `plg-${Date.now()}`,
    kode: "",
    nama: namaClean,
    telepon: teleponClean,
    alamat: alamatClean || "—",
    transaksiSewa: 0,
    transaksiJual: 0,
    dibuatPada: new Date().toISOString().split("T")[0],
    riwayatTransaksi: [],
  });
}

export function deletePelanggan(id: string): PelangganRecord[] {
  const current = getStoredPelanggan();
  const updated = current.filter((p) => p.id !== id && p.kode !== id);
  localStorage.setItem(KEY_PELANGGAN, JSON.stringify(updated));
  cachedRaw = localStorage.getItem(KEY_PELANGGAN);
  cachedList = updated;
  notifyPelangganUpdated();
  if (isSupabaseConfigured() && isNumericDbId(id)) {
    void syncDeletePelangganInSupabase(id).then((res) => {
      if (res.ok) void ensurePelangganHydrated(true);
      else console.warn("Gagal menghapus pelanggan di Supabase:", res.error);
    });
  }
  return updated;
}

export async function deletePelangganAsync(
  id: string
): Promise<{ ok: boolean; error?: string }> {
  if (isSupabaseConfigured() && isNumericDbId(id)) {
    const res = await syncDeletePelangganInSupabase(id);
    if (!res.ok) {
      return { ok: false, error: res.error };
    }
    const current = getStoredPelanggan();
    const updated = current.filter((p) => p.id !== id && p.kode !== id);
    const json = JSON.stringify(updated);
    localStorage.setItem(KEY_PELANGGAN, json);
    cachedRaw = json;
    cachedList = updated;
    notifyPelangganUpdated();
    void ensurePelangganHydrated(true);
    return { ok: true };
  }

  const current = getStoredPelanggan();
  const updated = current.filter((p) => p.id !== id && p.kode !== id);
  localStorage.setItem(KEY_PELANGGAN, JSON.stringify(updated));
  cachedRaw = localStorage.getItem(KEY_PELANGGAN);
  cachedList = updated;
  notifyPelangganUpdated();
  return { ok: true };
}

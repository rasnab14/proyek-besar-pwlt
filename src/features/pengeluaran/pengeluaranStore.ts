// src/features/pengeluaran/pengeluaranStore.ts
import { isSupabaseConfigured } from "@/lib/supabase/browser";
import { registerCacheResetter } from "@/lib/cache-reset";
import {
  KategoriPengeluaran,
  MetodeBayarBiaya,
  PengeluaranRecord,
  RiwayatPerubahanPengeluaran,
  StatusBayarBiaya,
} from "./types";
import {
  INITIAL_KATEGORI_PENGELUARAN,
  INITIAL_PENGELUARAN,
} from "./mockData";
import {
  fetchAllPengeluaranFromSupabase,
  syncAddKategoriPengeluaranToSupabase,
  syncRenameKategoriPengeluaranInSupabase,
  syncRestoreKategoriPengeluaranInSupabase,
  syncRestorePengeluaranInSupabase,
  syncSavePengeluaranToSupabase,
  syncSoftDeleteKategoriPengeluaranInSupabase,
  syncSoftDeletePengeluaranInSupabase,
  syncToggleAktifKategoriPengeluaranInSupabase,
  syncToggleStatusBayarPengeluaranInSupabase,
} from "./pengeluaranSupabase";

const KEY_PENGELUARAN = "summit_data_pengeluaran";
const KEY_KATEGORI_PENGELUARAN = "summit_kategori_pengeluaran";

const EVENT_PENGELUARAN = "summit_pengeluaran_updated";
const EVENT_KATEGORI = "summit_kategori_pengeluaran_updated";

const EMPTY_PENGELUARAN: PengeluaranRecord[] = [];
const EMPTY_KATEGORI: KategoriPengeluaran[] = [];

const PENGELUARAN_TTL_MS = 30_000;

let pengeluaranHydrated = false;
let lastHydratedAt = 0;
let pengeluaranHydrationPromise: Promise<boolean> | null = null;
let cacheWarmed = false;

let cachedPengeluaranList: PengeluaranRecord[] = isSupabaseConfigured()
  ? EMPTY_PENGELUARAN
  : INITIAL_PENGELUARAN;

let cachedKategoriList: KategoriPengeluaran[] = isSupabaseConfigured()
  ? EMPTY_KATEGORI
  : INITIAL_KATEGORI_PENGELUARAN;

function warmPengeluaranFromLocalStorage(): void {
  if (cacheWarmed || typeof window === "undefined") return;
  cacheWarmed = true;
  try {
    const rawP = localStorage.getItem(KEY_PENGELUARAN);
    if (rawP) {
      const parsedP = JSON.parse(rawP);
      if (Array.isArray(parsedP)) cachedPengeluaranList = parsedP;
    } else if (!isSupabaseConfigured()) {
      localStorage.setItem(KEY_PENGELUARAN, JSON.stringify(INITIAL_PENGELUARAN));
    }
    const rawK = localStorage.getItem(KEY_KATEGORI_PENGELUARAN);
    if (rawK) {
      const parsedK = JSON.parse(rawK);
      if (Array.isArray(parsedK)) cachedKategoriList = parsedK;
    } else if (!isSupabaseConfigured()) {
      localStorage.setItem(
        KEY_KATEGORI_PENGELUARAN,
        JSON.stringify(INITIAL_KATEGORI_PENGELUARAN)
      );
    }
  } catch {
    // Gunakan cache memori
  }
}

registerCacheResetter(() => {
  pengeluaranHydrated = false;
  lastHydratedAt = 0;
  pengeluaranHydrationPromise = null;
  cacheWarmed = false;
  cachedPengeluaranList = isSupabaseConfigured() ? EMPTY_PENGELUARAN : INITIAL_PENGELUARAN;
  cachedKategoriList = isSupabaseConfigured()
    ? EMPTY_KATEGORI
    : INITIAL_KATEGORI_PENGELUARAN;
  if (typeof window !== "undefined") {
    try {
      localStorage.removeItem(KEY_PENGELUARAN);
      localStorage.removeItem(KEY_KATEGORI_PENGELUARAN);
    } catch {
      // ignore
    }
  }
});

function formatWaktuSekarang(): string {
  const now = new Date();
  const bulan = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  const tgl = now.getDate();
  const bln = bulan[now.getMonth()];
  const jam = String(now.getHours()).padStart(2, "0");
  const mnt = String(now.getMinutes()).padStart(2, "0");
  return `${tgl} ${bln}, ${jam}.${mnt}`;
}

function actorLabel(role: "admin" | "owner"): string {
  return role === "owner" ? "Owner Toko" : "Admin Toko";
}

function commitPengeluaran(updated: PengeluaranRecord[]): PengeluaranRecord[] {
  cachedPengeluaranList = updated;
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(KEY_PENGELUARAN, JSON.stringify(updated));
    } catch {
      // Abaikan quota storage error
    }
    window.dispatchEvent(new Event(EVENT_PENGELUARAN));
  }
  return updated;
}

function commitKategori(updated: KategoriPengeluaran[]): KategoriPengeluaran[] {
  cachedKategoriList = updated;
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(KEY_KATEGORI_PENGELUARAN, JSON.stringify(updated));
    } catch {
      // Abaikan quota storage error
    }
    window.dispatchEvent(new Event(EVENT_KATEGORI));
  }
  return updated;
}

export function hasPengeluaranHydrated(): boolean {
  return pengeluaranHydrated;
}

export async function ensurePengeluaranHydrated(force = false): Promise<boolean> {
  if (typeof window === "undefined") return false;

  if (!isSupabaseConfigured()) {
    if (!pengeluaranHydrated) {
      try {
        const rawP = localStorage.getItem(KEY_PENGELUARAN);
        if (rawP) {
          const parsedP = JSON.parse(rawP);
          if (Array.isArray(parsedP)) cachedPengeluaranList = parsedP;
        }
        const rawK = localStorage.getItem(KEY_KATEGORI_PENGELUARAN);
        if (rawK) {
          const parsedK = JSON.parse(rawK);
          if (Array.isArray(parsedK)) cachedKategoriList = parsedK;
        }
      } catch {
        // Gunakan fallback awal
      }
      pengeluaranHydrated = true;
      window.dispatchEvent(new Event(EVENT_PENGELUARAN));
      window.dispatchEvent(new Event(EVENT_KATEGORI));
    }
    return false;
  }

  if (!force && pengeluaranHydrated && Date.now() - lastHydratedAt < PENGELUARAN_TTL_MS) {
    return true;
  }
  if (!force && pengeluaranHydrationPromise) return pengeluaranHydrationPromise;

  pengeluaranHydrationPromise = (async () => {
    try {
      const payload = await fetchAllPengeluaranFromSupabase();
      if (!payload) return false;
      pengeluaranHydrated = true;
      lastHydratedAt = Date.now();
      commitKategori(payload.kategori);
      commitPengeluaran(payload.pengeluaran);
      return true;
    } catch (err) {
      console.error("[pengeluaranStore] Gagal menyinkronkan pengeluaran dari Supabase:", err);
      return false;
    } finally {
      pengeluaranHydrationPromise = null;
    }
  })();

  return pengeluaranHydrationPromise;
}

// ─── Store Pengeluaran ───

export function getStoredPengeluaran(): PengeluaranRecord[] {
  if (typeof window === "undefined") {
    return isSupabaseConfigured() ? EMPTY_PENGELUARAN : INITIAL_PENGELUARAN;
  }
  warmPengeluaranFromLocalStorage();
  if (isSupabaseConfigured()) {
    if (!pengeluaranHydrated || Date.now() - lastHydratedAt >= PENGELUARAN_TTL_MS) {
      void ensurePengeluaranHydrated();
    }
    return cachedPengeluaranList;
  }
  return cachedPengeluaranList;
}

export function subscribePengeluaran(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  if (!pengeluaranHydrated) {
    void ensurePengeluaranHydrated();
  }
  window.addEventListener(EVENT_PENGELUARAN, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(EVENT_PENGELUARAN, callback);
    window.removeEventListener("storage", callback);
  };
}

export function getPengeluaranSnapshot(): PengeluaranRecord[] {
  return cachedPengeluaranList;
}

export function getPengeluaranServerSnapshot(): PengeluaranRecord[] {
  return isSupabaseConfigured() ? EMPTY_PENGELUARAN : INITIAL_PENGELUARAN;
}

export type SavePengeluaranPayload = Omit<PengeluaranRecord, "id" | "riwayat"> & {
  id?: string;
  lampiranFile?: File | null;
  clearLampiran?: boolean;
};

export function saveOrUpdatePengeluaran(
  payload: SavePengeluaranPayload,
  role: "admin" | "owner"
): { record: PengeluaranRecord; list: PengeluaranRecord[] } {
  const { lampiranFile, clearLampiran, ...recordFields } = payload;
  const current = getStoredPengeluaran();
  const oleh = actorLabel(role);
  const waktu = formatWaktuSekarang();
  const idx = recordFields.id ? current.findIndex((p) => p.id === recordFields.id) : -1;

  let record: PengeluaranRecord;
  let updatedList: PengeluaranRecord[];

  if (idx >= 0) {
    const prev = current[idx];
    const perubahan: string[] = [];
    if (prev.keterangan !== recordFields.keterangan) {
      perubahan.push(`Keterangan "${prev.keterangan}" → "${recordFields.keterangan}"`);
    }
    if (prev.kategoriNama !== recordFields.kategoriNama) {
      perubahan.push(`Kategori ${prev.kategoriNama} → ${recordFields.kategoriNama}`);
    }
    if (prev.nominal !== recordFields.nominal) {
      perubahan.push(
        `Nominal Rp ${prev.nominal.toLocaleString("id-ID")} → Rp ${recordFields.nominal.toLocaleString("id-ID")}`
      );
    }
    if (prev.statusBayar !== recordFields.statusBayar) {
      perubahan.push(
        recordFields.statusBayar === "sudah_dibayar"
          ? "Status diubah menjadi Dibayar"
          : "Status diubah menjadi Belum dibayar"
      );
    }
    if (prev.tanggal !== recordFields.tanggal) {
      perubahan.push(`Tanggal ${prev.tanggal} → ${recordFields.tanggal}`);
    }

    const log: RiwayatPerubahanPengeluaran = {
      id: `rwy-${Date.now()}`,
      waktu,
      aksi: perubahan.length > 0 ? perubahan.join("; ") : "Data diperbarui",
      oleh,
    };

    record = {
      ...prev,
      ...recordFields,
      id: prev.id,
      riwayat: [log, ...(prev.riwayat || [])],
    };

    const next = [...current];
    next[idx] = record;
    updatedList = commitPengeluaran(next);
  } else {
    record = {
      ...recordFields,
      id: recordFields.id || `pgl-${Date.now()}`,
      riwayat: [
        {
          id: `rwy-${Date.now()}`,
          waktu,
          aksi: `Dicatat (${recordFields.statusBayar === "sudah_dibayar" ? "Sudah dibayar" : "Belum dibayar"})`,
          oleh,
        },
      ],
    };

    const next = [record, ...current].sort((a, b) => b.tanggal.localeCompare(a.tanggal));
    updatedList = commitPengeluaran(next);
  }

  if (isSupabaseConfigured()) {
    void syncSavePengeluaranToSupabase({
      ...recordFields,
      lampiranFile,
      clearLampiran,
    })
      .then(() => ensurePengeluaranHydrated(true))
      .catch((err) => {
        console.error("[pengeluaranStore] Gagal menyimpan ke Supabase:", err);
      });
  }

  return { record, list: updatedList };
}

export async function saveOrUpdatePengeluaranAsync(
  payload: SavePengeluaranPayload,
  role: "admin" | "owner"
): Promise<{ record: PengeluaranRecord; list: PengeluaranRecord[] }> {
  if (!isSupabaseConfigured()) {
    return saveOrUpdatePengeluaran(payload, role);
  }

  const saved = await syncSavePengeluaranToSupabase(payload);
  const current = getStoredPengeluaran();
  const idx = current.findIndex((p) => p.id === saved.id);
  const nextList =
    idx >= 0
      ? current.map((p, i) => (i === idx ? saved : p))
      : [saved, ...current].sort((a, b) => b.tanggal.localeCompare(a.tanggal));
  const committed = commitPengeluaran(nextList);
  void ensurePengeluaranHydrated(true);
  return { record: saved, list: committed };
}

export function toggleStatusBayarPengeluaran(
  id: string,
  role: "admin" | "owner",
  defaultMetode: MetodeBayarBiaya = "Tunai"
): PengeluaranRecord[] {
  const current = getStoredPengeluaran();
  const idx = current.findIndex((p) => p.id === id);
  if (idx < 0) return current;

  const prev = current[idx];
  const nextStatus: StatusBayarBiaya =
    prev.statusBayar === "sudah_dibayar" ? "belum_dibayar" : "sudah_dibayar";
  const today = new Date().toISOString().split("T")[0];
  const resolvedMetode =
    nextStatus === "sudah_dibayar" ? prev.metode || defaultMetode : prev.metode;
  const resolvedTglBayar =
    nextStatus === "sudah_dibayar" ? prev.tglBayar || today : undefined;

  const log: RiwayatPerubahanPengeluaran = {
    id: `rwy-${Date.now()}`,
    waktu: formatWaktuSekarang(),
    aksi:
      nextStatus === "sudah_dibayar"
        ? "Ditandai Sudah dibayar"
        : "Pembayaran dibatalkan (Belum dibayar)",
    oleh: actorLabel(role),
  };

  const updated = [...current];
  updated[idx] = {
    ...prev,
    statusBayar: nextStatus,
    metode: resolvedMetode,
    tglBayar: resolvedTglBayar,
    riwayat: [log, ...(prev.riwayat || [])],
  };

  const committed = commitPengeluaran(updated);

  if (isSupabaseConfigured()) {
    void syncToggleStatusBayarPengeluaranInSupabase(
      id,
      nextStatus,
      resolvedMetode || defaultMetode,
      resolvedTglBayar
    )
      .then(() => ensurePengeluaranHydrated(true))
      .catch((err) => {
        console.error("[pengeluaranStore] Gagal ubah status bayar di Supabase:", err);
      });
  }

  return committed;
}

export async function toggleStatusBayarPengeluaranAsync(
  id: string,
  role: "admin" | "owner",
  defaultMetode: MetodeBayarBiaya = "Tunai"
): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured()) {
    toggleStatusBayarPengeluaran(id, role, defaultMetode);
    return { ok: true };
  }

  const current = getStoredPengeluaran();
  const prev = current.find((p) => p.id === id);
  if (!prev) return { ok: false, error: "Data pengeluaran tidak ditemukan." };

  const nextStatus: StatusBayarBiaya =
    prev.statusBayar === "sudah_dibayar" ? "belum_dibayar" : "sudah_dibayar";
  const today = new Date().toISOString().split("T")[0];
  const resolvedMetode =
    nextStatus === "sudah_dibayar" ? prev.metode || defaultMetode : prev.metode;
  const resolvedTglBayar =
    nextStatus === "sudah_dibayar" ? prev.tglBayar || today : undefined;

  try {
    await syncToggleStatusBayarPengeluaranInSupabase(
      id,
      nextStatus,
      resolvedMetode || defaultMetode,
      resolvedTglBayar
    );
    commitPengeluaran(
      current.map((p) =>
        p.id === id
          ? {
              ...p,
              statusBayar: nextStatus,
              metode: nextStatus === "sudah_dibayar" ? resolvedMetode || defaultMetode : p.metode,
              tglBayar: resolvedTglBayar,
            }
          : p
      )
    );
    void ensurePengeluaranHydrated(true);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Gagal mengubah status pembayaran.",
    };
  }
}

export function deletePengeluaran(id: string): {
  deleted: PengeluaranRecord | null;
  list: PengeluaranRecord[];
} {
  const current = getStoredPengeluaran();
  const target = current.find((p) => p.id === id) || null;
  if (!target) return { deleted: null, list: current };
  const updated = current.filter((p) => p.id !== id);
  const committed = commitPengeluaran(updated);

  if (isSupabaseConfigured()) {
    void syncSoftDeletePengeluaranInSupabase(id)
      .then(() => ensurePengeluaranHydrated(true))
      .catch((err) => {
        console.error("[pengeluaranStore] Gagal menghapus di Supabase:", err);
      });
  }

  return { deleted: target, list: committed };
}

export async function deletePengeluaranAsync(id: string): Promise<{
  ok: boolean;
  deleted?: PengeluaranRecord | null;
  error?: string;
}> {
  const current = getStoredPengeluaran();
  const target = current.find((p) => p.id === id) || null;
  if (!isSupabaseConfigured()) {
    const res = deletePengeluaran(id);
    return { ok: Boolean(res.deleted), deleted: res.deleted };
  }
  try {
    await syncSoftDeletePengeluaranInSupabase(id);
    commitPengeluaran(current.filter((p) => p.id !== id));
    void ensurePengeluaranHydrated(true);
    return { ok: true, deleted: target };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Gagal menghapus pengeluaran di database.",
    };
  }
}

export function restorePengeluaran(record: PengeluaranRecord): PengeluaranRecord[] {
  const current = getStoredPengeluaran();
  const updated = current.some((p) => p.id === record.id)
    ? current
    : [record, ...current].sort((a, b) => b.tanggal.localeCompare(a.tanggal));
  const committed = commitPengeluaran(updated);

  if (isSupabaseConfigured()) {
    void syncRestorePengeluaranInSupabase(record.id)
      .then(() => ensurePengeluaranHydrated(true))
      .catch((err) => {
        console.error("[pengeluaranStore] Gagal mengembalikan data di Supabase:", err);
      });
  }

  return committed;
}

export async function restorePengeluaranAsync(
  record: PengeluaranRecord
): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured()) {
    restorePengeluaran(record);
    return { ok: true };
  }
  try {
    await syncRestorePengeluaranInSupabase(record.id);
    const current = getStoredPengeluaran();
    if (!current.some((p) => p.id === record.id)) {
      commitPengeluaran([record, ...current].sort((a, b) => b.tanggal.localeCompare(a.tanggal)));
    }
    void ensurePengeluaranHydrated(true);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Gagal memulihkan data pengeluaran.",
    };
  }
}

// ─── Store Kategori Pengeluaran ───

export function getStoredKategoriPengeluaran(): KategoriPengeluaran[] {
  if (typeof window === "undefined") {
    return isSupabaseConfigured() ? EMPTY_KATEGORI : INITIAL_KATEGORI_PENGELUARAN;
  }
  warmPengeluaranFromLocalStorage();
  if (isSupabaseConfigured()) {
    if (!pengeluaranHydrated || Date.now() - lastHydratedAt >= PENGELUARAN_TTL_MS) {
      void ensurePengeluaranHydrated();
    }
    return cachedKategoriList;
  }
  return cachedKategoriList;
}

export function subscribeKategoriPengeluaran(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  if (!pengeluaranHydrated) {
    void ensurePengeluaranHydrated();
  }
  window.addEventListener(EVENT_KATEGORI, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(EVENT_KATEGORI, callback);
    window.removeEventListener("storage", callback);
  };
}

export function getKategoriPengeluaranSnapshot(): KategoriPengeluaran[] {
  return cachedKategoriList;
}

export function getKategoriPengeluaranServerSnapshot(): KategoriPengeluaran[] {
  return isSupabaseConfigured() ? EMPTY_KATEGORI : INITIAL_KATEGORI_PENGELUARAN;
}

export function addKategoriPengeluaran(nama: string): {
  ok: boolean;
  error?: string;
  list: KategoriPengeluaran[];
} {
  const trimmed = nama.trim();
  const current = getStoredKategoriPengeluaran();
  if (!trimmed) {
    return { ok: false, error: "Nama kategori wajib diisi.", list: current };
  }
  if (current.some((k) => k.nama.toLowerCase() === trimmed.toLowerCase())) {
    return { ok: false, error: `Kategori "${trimmed}" sudah ada.`, list: current };
  }
  const next: KategoriPengeluaran = {
    id: `kat-biaya-${Date.now()}`,
    nama: trimmed,
    aktif: true,
  };
  const committed = commitKategori([...current, next]);

  if (isSupabaseConfigured()) {
    void syncAddKategoriPengeluaranToSupabase(trimmed)
      .then(() => ensurePengeluaranHydrated(true))
      .catch((err) => {
        console.error("[pengeluaranStore] Gagal tambah kategori ke Supabase:", err);
      });
  }

  return { ok: true, list: committed };
}

export async function addKategoriPengeluaranAsync(nama: string): Promise<{
  ok: boolean;
  error?: string;
  list: KategoriPengeluaran[];
}> {
  if (!isSupabaseConfigured()) {
    return addKategoriPengeluaran(nama);
  }
  const res = await syncAddKategoriPengeluaranToSupabase(nama);
  if (!res.ok) {
    return { ok: false, error: res.error, list: getStoredKategoriPengeluaran() };
  }
  const current = getStoredKategoriPengeluaran();
  const nextList = res.record && !current.some((k) => k.id === res.record!.id)
    ? commitKategori([...current, res.record])
    : current;
  void ensurePengeluaranHydrated(true);
  return { ok: true, list: nextList };
}

export function renameKategoriPengeluaran(
  id: string,
  newName: string
): { ok: boolean; error?: string } {
  const trimmed = newName.trim();
  const current = getStoredKategoriPengeluaran();
  if (!trimmed) return { ok: false, error: "Nama kategori tidak boleh kosong." };
  if (current.some((k) => k.id !== id && k.nama.toLowerCase() === trimmed.toLowerCase())) {
    return { ok: false, error: `Kategori "${trimmed}" sudah digunakan.` };
  }
  const updatedKat = current.map((k) => (k.id === id ? { ...k, nama: trimmed } : k));
  commitKategori(updatedKat);

  const pengeluaran = getStoredPengeluaran();
  const hasRef = pengeluaran.some((p) => p.kategoriId === id);
  if (hasRef) {
    commitPengeluaran(
      pengeluaran.map((p) => (p.kategoriId === id ? { ...p, kategoriNama: trimmed } : p))
    );
  }

  if (isSupabaseConfigured()) {
    void syncRenameKategoriPengeluaranInSupabase(id, trimmed)
      .then(() => ensurePengeluaranHydrated(true))
      .catch((err) => {
        console.error("[pengeluaranStore] Gagal ubah nama kategori di Supabase:", err);
      });
  }

  return { ok: true };
}

export async function renameKategoriPengeluaranAsync(
  id: string,
  newName: string
): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured()) {
    return renameKategoriPengeluaran(id, newName);
  }
  const res = await syncRenameKategoriPengeluaranInSupabase(id, newName);
  if (res.ok) {
    const trimmed = newName.trim();
    commitKategori(getStoredKategoriPengeluaran().map((k) => (k.id === id ? { ...k, nama: trimmed } : k)));
    commitPengeluaran(
      getStoredPengeluaran().map((p) => (p.kategoriId === id ? { ...p, kategoriNama: trimmed } : p))
    );
    void ensurePengeluaranHydrated(true);
  }
  return res;
}

export function toggleAktifKategoriPengeluaran(id: string): KategoriPengeluaran[] {
  const current = getStoredKategoriPengeluaran();
  const target = current.find((k) => k.id === id);
  const nextAktif = target ? !target.aktif : true;
  const updated = current.map((k) => (k.id === id ? { ...k, aktif: nextAktif } : k));
  const committed = commitKategori(updated);

  if (isSupabaseConfigured() && target) {
    void syncToggleAktifKategoriPengeluaranInSupabase(id, nextAktif)
      .then(() => ensurePengeluaranHydrated(true))
      .catch((err) => {
        console.error("[pengeluaranStore] Gagal ubah status aktif kategori di Supabase:", err);
      });
  }

  return committed;
}

export async function toggleAktifKategoriPengeluaranAsync(
  id: string
): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured()) {
    toggleAktifKategoriPengeluaran(id);
    return { ok: true };
  }
  const current = getStoredKategoriPengeluaran();
  const target = current.find((k) => k.id === id);
  if (!target) return { ok: false, error: "Kategori tidak ditemukan." };
  const nextAktif = !target.aktif;

  try {
    await syncToggleAktifKategoriPengeluaranInSupabase(id, nextAktif);
    commitKategori(current.map((k) => (k.id === id ? { ...k, aktif: nextAktif } : k)));
    void ensurePengeluaranHydrated(true);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Gagal mengubah status kategori.",
    };
  }
}

export function deleteKategoriPengeluaran(id: string): {
  ok: boolean;
  error?: string;
  deleted: KategoriPengeluaran | null;
} {
  const pengeluaran = getStoredPengeluaran();
  const usedCount = pengeluaran.filter((p) => p.kategoriId === id).length;
  if (usedCount > 0) {
    return {
      ok: false,
      error: `Kategori sudah dipakai oleh ${usedCount} pengeluaran. Nonaktifkan saja bila tidak ingin dipakai lagi.`,
      deleted: null,
    };
  }
  const current = getStoredKategoriPengeluaran();
  const target = current.find((k) => k.id === id) || null;
  if (!target) return { ok: false, error: "Kategori tidak ditemukan.", deleted: null };
  commitKategori(current.filter((k) => k.id !== id));

  if (isSupabaseConfigured()) {
    void syncSoftDeleteKategoriPengeluaranInSupabase(id)
      .then(() => ensurePengeluaranHydrated(true))
      .catch((err) => {
        console.error("[pengeluaranStore] Gagal hapus kategori di Supabase:", err);
      });
  }

  return { ok: true, deleted: target };
}

export async function deleteKategoriPengeluaranAsync(id: string): Promise<{
  ok: boolean;
  error?: string;
  deleted: KategoriPengeluaran | null;
}> {
  if (!isSupabaseConfigured()) {
    return deleteKategoriPengeluaran(id);
  }
  const current = getStoredKategoriPengeluaran();
  const target = current.find((k) => k.id === id) || null;
  const res = await syncSoftDeleteKategoriPengeluaranInSupabase(id);
  if (!res.ok) {
    return { ok: false, error: res.error, deleted: null };
  }
  commitKategori(current.filter((k) => k.id !== id));
  void ensurePengeluaranHydrated(true);
  return { ok: true, deleted: target };
}

export function restoreKategoriPengeluaran(item: KategoriPengeluaran): KategoriPengeluaran[] {
  const current = getStoredKategoriPengeluaran();
  const updated = current.some((k) => k.id === item.id) ? current : [...current, item];
  const committed = commitKategori(updated);

  if (isSupabaseConfigured()) {
    void syncRestoreKategoriPengeluaranInSupabase(item.id)
      .then(() => ensurePengeluaranHydrated(true))
      .catch((err) => {
        console.error("[pengeluaranStore] Gagal mengembalikan kategori di Supabase:", err);
      });
  }

  return committed;
}

export async function restoreKategoriPengeluaranAsync(
  item: KategoriPengeluaran
): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured()) {
    restoreKategoriPengeluaran(item);
    return { ok: true };
  }
  try {
    await syncRestoreKategoriPengeluaranInSupabase(item.id);
    const current = getStoredKategoriPengeluaran();
    if (!current.some((k) => k.id === item.id)) {
      commitKategori([...current, item]);
    }
    void ensurePengeluaranHydrated(true);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Gagal memulihkan kategori.",
    };
  }
}

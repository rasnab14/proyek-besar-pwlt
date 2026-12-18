// components/barang/barangStore.ts
import { isSupabaseConfigured } from "@/lib/supabase/browser";
import { registerCacheResetter } from "@/lib/cache-reset";
import { appendRiwayatAktivitas } from "@/features/riwayat/riwayatStore";
import {
  INITIAL_BARANG,
  INITIAL_KATEGORI,
  INITIAL_MEREK,
  INITIAL_PAKET,
} from "./mockData";
import {
  fetchAllMasterFromSupabase,
  isNumericDbId,
  KondisiUnitLabel,
  RiwayatKondisiDBItem,
  RiwayatStokDBItem,
  syncAddMerekToSupabase,
  syncAddUnitsToVariasiInSupabase,
  syncAdjustJualStockInSupabase,
  syncAdjustSewaStockInSupabase,
  syncRestoreKategoriInSupabase,
  syncSaveBarangToSupabase,
  syncSavePaketToSupabase,
  syncSoftDeleteBarangInSupabase,
  syncSoftDeleteKategoriInSupabase,
  syncToggleStatusPaketInSupabase,
  syncUpdateUnitConditionInSupabase,
  syncUpsertKategoriToSupabase,
  UnitBarangDBRecord,
} from "./barangSupabase";
import {
  BarangRecord,
  KategoriRecord,
  MerekRecord,
  PaketRecord,
} from "./types";

const KEY_BARANG = "summit_data_barang";
const KEY_KATEGORI = "summit_data_kategori";
const KEY_MEREK = "summit_data_merek";
const KEY_PAKET = "summit_data_paket";
const KEY_UNITS = "summit_data_units_map";
const KEY_STOCK_HISTORY = "summit_data_stock_history";
const KEY_UNIT_HISTORY = "summit_data_unit_history";
const KEY_HYDRATED_MARKER = "summit_master_supabase_hydrated";

const EMPTY_KATEGORI: KategoriRecord[] = [];
const EMPTY_BARANG: BarangRecord[] = [];
const EMPTY_MEREK: MerekRecord[] = [];
const EMPTY_PAKET: PaketRecord[] = [];

const isRemoteMode = () => isSupabaseConfigured();

const BARANG_TTL_MS = 60_000;

let cachedKategoriRaw: string | null | undefined = undefined;
let cachedKategoriList: KategoriRecord[] = isRemoteMode() ? EMPTY_KATEGORI : INITIAL_KATEGORI;

let cachedBarangRaw: string | null | undefined = undefined;
let cachedBarangList: BarangRecord[] = isRemoteMode() ? EMPTY_BARANG : INITIAL_BARANG;

let cachedMerekList: MerekRecord[] = isRemoteMode() ? EMPTY_MEREK : INITIAL_MEREK;
let cachedPaketList: PaketRecord[] = isRemoteMode() ? EMPTY_PAKET : INITIAL_PAKET;
let cachedUnitsMap: Record<string, UnitBarangDBRecord[]> = {};
let cachedStockHistory: RiwayatStokDBItem[] = [];
let cachedUnitHistory: RiwayatKondisiDBItem[] = [];

let memoryWarmed = false;
let memoryHydrated = false;
let inFlightHydration: Promise<boolean> | null = null;
let inFlightIsForce = false;
let lastHydratedAt = 0;

function warmMasterFromLocalStorage(): void {
  if (memoryWarmed || typeof window === "undefined") return;
  memoryWarmed = true;
  try {
    const rawKat = localStorage.getItem(KEY_KATEGORI);
    if (rawKat) {
      const parsed = JSON.parse(rawKat);
      if (Array.isArray(parsed)) {
        cachedKategoriRaw = rawKat;
        cachedKategoriList = parsed;
      }
    }
    const rawMrk = localStorage.getItem(KEY_MEREK);
    if (rawMrk) {
      const parsed = JSON.parse(rawMrk);
      if (Array.isArray(parsed)) cachedMerekList = parsed;
    }
    const rawBrg = localStorage.getItem(KEY_BARANG);
    if (rawBrg) {
      const parsed = JSON.parse(rawBrg);
      if (Array.isArray(parsed)) {
        cachedBarangRaw = rawBrg;
        cachedBarangList = parsed;
      }
    }
    const rawPkt = localStorage.getItem(KEY_PAKET);
    if (rawPkt) {
      const parsed = JSON.parse(rawPkt);
      if (Array.isArray(parsed)) cachedPaketList = parsed;
    }
    const rawUnits = localStorage.getItem(KEY_UNITS);
    if (rawUnits) {
      const parsed = JSON.parse(rawUnits);
      if (parsed && typeof parsed === "object") cachedUnitsMap = parsed;
    }
    const rawStk = localStorage.getItem(KEY_STOCK_HISTORY);
    if (rawStk) {
      const parsed = JSON.parse(rawStk);
      if (Array.isArray(parsed)) cachedStockHistory = parsed;
    }
    const rawUnitHist = localStorage.getItem(KEY_UNIT_HISTORY);
    if (rawUnitHist) {
      const parsed = JSON.parse(rawUnitHist);
      if (Array.isArray(parsed)) cachedUnitHistory = parsed;
    }
  } catch {
    // Gunakan cache memori
  }
}

registerCacheResetter(() => {
  memoryWarmed = false;
  memoryHydrated = false;
  inFlightHydration = null;
  inFlightIsForce = false;
  lastHydratedAt = 0;
  cachedKategoriRaw = undefined;
  cachedKategoriList = isRemoteMode() ? EMPTY_KATEGORI : INITIAL_KATEGORI;
  cachedBarangRaw = undefined;
  cachedBarangList = isRemoteMode() ? EMPTY_BARANG : INITIAL_BARANG;
  cachedMerekList = isRemoteMode() ? EMPTY_MEREK : INITIAL_MEREK;
  cachedPaketList = isRemoteMode() ? EMPTY_PAKET : INITIAL_PAKET;
  cachedUnitsMap = {};
  cachedStockHistory = [];
  cachedUnitHistory = [];
  if (typeof window !== "undefined") {
    try {
      localStorage.removeItem(KEY_KATEGORI);
      localStorage.removeItem(KEY_MEREK);
      localStorage.removeItem(KEY_BARANG);
      localStorage.removeItem(KEY_PAKET);
      localStorage.removeItem(KEY_UNITS);
      localStorage.removeItem(KEY_STOCK_HISTORY);
      localStorage.removeItem(KEY_UNIT_HISTORY);
      sessionStorage.removeItem(KEY_HYDRATED_MARKER);
    } catch {
      // ignore
    }
  }
});

export function hasBarangHydrated(): boolean {
  if (memoryHydrated) return true;
  if (typeof window === "undefined") return false;
  try {
    return sessionStorage.getItem(KEY_HYDRATED_MARKER) === "1";
  } catch {
    return false;
  }
}

function notifyBarangUpdated() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("summit_barang_updated"));
    window.dispatchEvent(new Event("summit_produkjual_updated"));
  }
}

export function ensureBarangHydrated(force = false): Promise<boolean> {
  if (typeof window === "undefined" || !isSupabaseConfigured()) {
    return Promise.resolve(false);
  }
  if (!force && memoryHydrated && Date.now() - lastHydratedAt < BARANG_TTL_MS) {
    return Promise.resolve(true);
  }
  if (inFlightHydration && (!force || inFlightIsForce)) {
    return inFlightHydration;
  }

  inFlightIsForce = force;
  const run = (async () => {
    try {
      const payload = await fetchAllMasterFromSupabase();
      if (!payload) return false;

      const katJson = JSON.stringify(payload.kategori);
      const brgJson = JSON.stringify(payload.barang);

      localStorage.setItem(KEY_KATEGORI, katJson);
      localStorage.setItem(KEY_MEREK, JSON.stringify(payload.merek));
      localStorage.setItem(KEY_BARANG, brgJson);
      localStorage.setItem(KEY_PAKET, JSON.stringify(payload.paket));
      localStorage.setItem(KEY_UNITS, JSON.stringify(payload.unitsByVariasi));
      localStorage.setItem(KEY_STOCK_HISTORY, JSON.stringify(payload.stockHistory));
      localStorage.setItem(
        KEY_UNIT_HISTORY,
        JSON.stringify(payload.unitConditionHistory)
      );
      try {
        sessionStorage.setItem(KEY_HYDRATED_MARKER, "1");
      } catch {
        // ignore sessionStorage error
      }

      cachedKategoriRaw = katJson;
      cachedKategoriList = payload.kategori;
      cachedMerekList = payload.merek;
      cachedBarangRaw = brgJson;
      cachedBarangList = payload.barang;
      cachedPaketList = payload.paket;
      cachedUnitsMap = payload.unitsByVariasi;
      cachedStockHistory = payload.stockHistory;
      cachedUnitHistory = payload.unitConditionHistory;

      memoryWarmed = true;
      memoryHydrated = true;
      lastHydratedAt = Date.now();
      notifyBarangUpdated();
      return true;
    } catch (err) {
      console.warn("ensureBarangHydrated gagal:", err);
      return false;
    } finally {
      inFlightHydration = null;
      inFlightIsForce = false;
    }
  })();

  inFlightHydration = run;
  return run;
}

export function subscribeBarang(callback: () => void): () => void {
  if (typeof window === "undefined") return () => { };
  window.addEventListener("summit_barang_updated", callback);
  window.addEventListener("storage", callback);
  void ensureBarangHydrated();
  return () => {
    window.removeEventListener("summit_barang_updated", callback);
    window.removeEventListener("storage", callback);
  };
}

// --- UNITS & HISTORIES FROM SUPABASE ---
export function getAllUnitsMap(): Record<string, UnitBarangDBRecord[]> {
  if (typeof window === "undefined") return {};
  warmMasterFromLocalStorage();
  if ((!memoryHydrated || Date.now() - lastHydratedAt >= BARANG_TTL_MS) && isSupabaseConfigured()) {
    void ensureBarangHydrated();
  }
  return cachedUnitsMap;
}

export function getUnitsForVariasi(variasiId: string): UnitBarangDBRecord[] {
  const map = getAllUnitsMap();
  return map[variasiId] ?? [];
}

export function getStoredStockHistory(): RiwayatStokDBItem[] {
  if (typeof window === "undefined") return [];
  warmMasterFromLocalStorage();
  if ((!memoryHydrated || Date.now() - lastHydratedAt >= BARANG_TTL_MS) && isSupabaseConfigured()) {
    void ensureBarangHydrated();
  }
  return cachedStockHistory;
}

export function getStoredUnitConditionHistory(): RiwayatKondisiDBItem[] {
  if (typeof window === "undefined") return [];
  warmMasterFromLocalStorage();
  if ((!memoryHydrated || Date.now() - lastHydratedAt >= BARANG_TTL_MS) && isSupabaseConfigured()) {
    void ensureBarangHydrated();
  }
  return cachedUnitHistory;
}

export async function addUnitsToVariasiAsync(
  variasiId: string,
  qty: number,
  kondisiLabel: KondisiUnitLabel,
  catatan: string
): Promise<{ ok: boolean; codes?: string[]; error?: string }> {
  const res = await syncAddUnitsToVariasiInSupabase(
    variasiId,
    qty,
    kondisiLabel,
    catatan
  );
  if (res.ok) {
    await ensureBarangHydrated(true);
  }
  return res;
}

export async function updateUnitConditionAsync(
  unitId: string,
  kondisiLama: KondisiUnitLabel,
  kondisiBaru: KondisiUnitLabel,
  catatan: string
): Promise<{ ok: boolean; error?: string }> {
  const res = await syncUpdateUnitConditionInSupabase(
    unitId,
    kondisiLama,
    kondisiBaru,
    catatan
  );
  if (res.ok) {
    await ensureBarangHydrated(true);
  }
  return res;
}

export async function adjustJualStockAsync(
  variasiId: string,
  oldStock: number,
  newStock: number,
  jenisMutasi: "tambah" | "kurang" | "penyesuaian",
  alasan: string
): Promise<{ ok: boolean; error?: string }> {
  const res = await syncAdjustJualStockInSupabase(
    variasiId,
    oldStock,
    newStock,
    jenisMutasi,
    alasan
  );
  if (res.ok) {
    await ensureBarangHydrated(true);
  }
  return res;
}

export async function adjustSewaStockAsync(
  variasiId: string,
  delta: number,
  jenisMutasi: "tambah" | "kurang" | "penyesuaian",
  alasan: string
): Promise<{ ok: boolean; error?: string }> {
  const res = await syncAdjustSewaStockInSupabase(
    variasiId,
    delta,
    jenisMutasi,
    alasan
  );
  if (res.ok) {
    await ensureBarangHydrated(true);
  }
  return res;
}

// --- KATEGORI STORE ---
export function getStoredKategori(): KategoriRecord[] {
  if (typeof window === "undefined") return isRemoteMode() ? EMPTY_KATEGORI : INITIAL_KATEGORI;
  warmMasterFromLocalStorage();
  if ((!memoryHydrated || Date.now() - lastHydratedAt >= BARANG_TTL_MS) && isSupabaseConfigured()) {
    void ensureBarangHydrated();
  }
  if (isSupabaseConfigured()) {
    return cachedKategoriList;
  }
  if (cachedKategoriList.length === 0) {
    cachedKategoriList = INITIAL_KATEGORI;
  }
  return cachedKategoriList;
}

export function getKategoriSnapshot(): KategoriRecord[] {
  if (typeof window === "undefined") return isRemoteMode() ? EMPTY_KATEGORI : INITIAL_KATEGORI;
  try {
    const raw = localStorage.getItem(KEY_KATEGORI);
    if (cachedKategoriRaw !== undefined && raw === cachedKategoriRaw) {
      return cachedKategoriList;
    }
    const resolved = getStoredKategori();
    cachedKategoriRaw = localStorage.getItem(KEY_KATEGORI);
    cachedKategoriList = resolved;
    return cachedKategoriList;
  } catch {
    return cachedKategoriList;
  }
}

export function getKategoriServerSnapshot(): KategoriRecord[] {
  return isRemoteMode() ? EMPTY_KATEGORI : INITIAL_KATEGORI;
}

export function saveOrUpdateKategori(item: KategoriRecord) {
  const current = getStoredKategori();
  const idx = current.findIndex((k) => k.id === item.id);
  let updated: KategoriRecord[];
  if (idx >= 0) {
    updated = [...current];
    updated[idx] = item;
  } else {
    updated = [item, ...current];
  }
  localStorage.setItem(KEY_KATEGORI, JSON.stringify(updated));
  cachedKategoriRaw = localStorage.getItem(KEY_KATEGORI);
  cachedKategoriList = updated;
  notifyBarangUpdated();
  return updated;
}

export function deleteKategori(id: string) {
  const current = getStoredKategori();
  const updated = current.filter((k) => k.id !== id);
  localStorage.setItem(KEY_KATEGORI, JSON.stringify(updated));
  cachedKategoriRaw = localStorage.getItem(KEY_KATEGORI);
  cachedKategoriList = updated;
  notifyBarangUpdated();
  return updated;
}

export function upsertKategoriSafe(
  item: KategoriRecord,
  options?: { previousNama?: string; actorRole?: "admin" | "owner" }
): { ok: true; record: KategoriRecord } | { ok: false; error: string } {
  const namaClean = item.nama.trim();
  if (!namaClean) {
    return { ok: false, error: "Nama kategori wajib diisi." };
  }

  const current = getStoredKategori();
  const duplicate = current.some(
    (k) => k.id !== item.id && k.nama.trim().toLowerCase() === namaClean.toLowerCase()
  );
  if (duplicate) {
    return { ok: false, error: `Kategori "${namaClean}" sudah ada.` };
  }

  const existing = current.find((k) => k.id === item.id);
  const nextRecord: KategoriRecord = {
    ...item,
    nama: namaClean,
    deskripsi: item.deskripsi.trim() || "—",
  };

  saveOrUpdateKategori(nextRecord);

  // Sinkronkan nama kategori pada data barang bila berubah
  const prevName = (options?.previousNama ?? existing?.nama ?? "").trim();
  if (existing && prevName && prevName.toLowerCase() !== namaClean.toLowerCase()) {
    const barangList = getStoredBarang();
    let changedBarang = false;
    const syncedBarang = barangList.map((b) => {
      if (b.kategori.trim().toLowerCase() === prevName.toLowerCase()) {
        changedBarang = true;
        return { ...b, kategori: namaClean };
      }
      return b;
    });
    if (changedBarang) {
      localStorage.setItem(KEY_BARANG, JSON.stringify(syncedBarang));
      cachedBarangRaw = localStorage.getItem(KEY_BARANG);
      cachedBarangList = syncedBarang;
      notifyBarangUpdated();
    }
  }

  if (isSupabaseConfigured()) {
    void syncUpsertKategoriToSupabase(nextRecord).then((res) => {
      if (res.ok) {
        void ensureBarangHydrated(true);
      } else {
        console.warn("Gagal sinkronisasi kategori ke Supabase:", res.error);
      }
    });
  }

  const role = options?.actorRole ?? "admin";
  appendRiwayatAktivitas({
    penggunaNama: role === "owner" ? "Pemilik Toko" : "Admin Toko",
    penggunaPeran: role,
    jenis: existing ? "ubah" : "tambah",
    entitas: "unit_barang",
    entitasLabel: "Kategori Barang",
    dataTerkaitKode: nextRecord.nama,
    keterangan: existing
      ? `Mengubah kategori barang "${prevName || nextRecord.nama}" -> "${nextRecord.nama}".`
      : `Menambahkan kategori barang baru "${nextRecord.nama}".`,
    perubahan: existing
      ? [
        { field: "Nama kategori", sebelum: prevName || existing.nama, sesudah: nextRecord.nama },
        { field: "Deskripsi", sebelum: existing.deskripsi, sesudah: nextRecord.deskripsi },
      ]
      : [{ field: "Kategori baru", sebelum: "—", sesudah: nextRecord.nama }],
  });

  return { ok: true, record: nextRecord };
}

export async function upsertKategoriSafeAsync(
  item: KategoriRecord,
  options?: { previousNama?: string; actorRole?: "admin" | "owner" }
): Promise<{ ok: true; record: KategoriRecord } | { ok: false; error: string }> {
  const namaClean = item.nama.trim();
  if (!namaClean) {
    return { ok: false, error: "Nama kategori wajib diisi." };
  }

  const current = getStoredKategori();
  const duplicate = current.some(
    (k) => k.id !== item.id && k.nama.trim().toLowerCase() === namaClean.toLowerCase()
  );
  if (duplicate) {
    return { ok: false, error: `Kategori "${namaClean}" sudah ada.` };
  }

  const existing = current.find((k) => k.id === item.id);
  const nextRecord: KategoriRecord = {
    ...item,
    nama: namaClean,
    deskripsi: item.deskripsi.trim() || "—",
  };

  if (isSupabaseConfigured()) {
    const res = await syncUpsertKategoriToSupabase(nextRecord);
    if (!res.ok) {
      return { ok: false, error: res.error };
    }
    nextRecord.id = res.id;
  }

  saveOrUpdateKategori(nextRecord);

  const prevName = (options?.previousNama ?? existing?.nama ?? "").trim();
  if (existing && prevName && prevName.toLowerCase() !== namaClean.toLowerCase()) {
    const barangList = getStoredBarang();
    let changedBarang = false;
    const syncedBarang = barangList.map((b) => {
      if (b.kategori.trim().toLowerCase() === prevName.toLowerCase()) {
        changedBarang = true;
        return { ...b, kategori: namaClean };
      }
      return b;
    });
    if (changedBarang) {
      localStorage.setItem(KEY_BARANG, JSON.stringify(syncedBarang));
      cachedBarangRaw = localStorage.getItem(KEY_BARANG);
      cachedBarangList = syncedBarang;
      notifyBarangUpdated();
    }
  }

  if (isSupabaseConfigured()) {
    await ensureBarangHydrated(true);
  }

  const role = options?.actorRole ?? "admin";
  appendRiwayatAktivitas({
    penggunaNama: role === "owner" ? "Pemilik Toko" : "Admin Toko",
    penggunaPeran: role,
    jenis: existing ? "ubah" : "tambah",
    entitas: "unit_barang",
    entitasLabel: "Kategori Barang",
    dataTerkaitKode: nextRecord.nama,
    keterangan: existing
      ? `Mengubah kategori barang "${prevName || nextRecord.nama}" -> "${nextRecord.nama}".`
      : `Menambahkan kategori barang baru "${nextRecord.nama}".`,
    perubahan: existing
      ? [
        { field: "Nama kategori", sebelum: prevName || existing.nama, sesudah: nextRecord.nama },
        { field: "Deskripsi", sebelum: existing.deskripsi, sesudah: nextRecord.deskripsi },
      ]
      : [{ field: "Kategori baru", sebelum: "—", sesudah: nextRecord.nama }],
  });

  return { ok: true, record: nextRecord };
}

export function deleteKategoriSafe(
  id: string,
  role: "admin" | "owner" = "admin"
): { ok: true; deleted: KategoriRecord } | { ok: false; error: string } {
  const current = getStoredKategori();
  const target = current.find((k) => k.id === id);
  if (!target) {
    return { ok: false, error: "Kategori tidak ditemukan." };
  }

  deleteKategori(id);

  if (isSupabaseConfigured() && isNumericDbId(id)) {
    void syncSoftDeleteKategoriInSupabase(id).then((res) => {
      if (res.ok) void ensureBarangHydrated(true);
    });
  }

  appendRiwayatAktivitas({
    penggunaNama: role === "owner" ? "Pemilik Toko" : "Admin Toko",
    penggunaPeran: role,
    jenis: "hapus",
    entitas: "unit_barang",
    entitasLabel: "Kategori Barang",
    dataTerkaitKode: target.nama,
    keterangan: `Menghapus kategori barang "${target.nama}".`,
    alasan: "Kategori tidak digunakan oleh barang mana pun.",
  });

  return { ok: true, deleted: target };
}

export async function deleteKategoriSafeAsync(
  id: string,
  role: "admin" | "owner" = "admin"
): Promise<{ ok: true; deleted: KategoriRecord } | { ok: false; error: string }> {
  const current = getStoredKategori();
  const target = current.find((k) => k.id === id);
  if (!target) {
    return { ok: false, error: "Kategori tidak ditemukan." };
  }

  if (isSupabaseConfigured() && isNumericDbId(id)) {
    const res = await syncSoftDeleteKategoriInSupabase(id);
    if (!res.ok) {
      return { ok: false, error: res.error || "Gagal menghapus kategori di database." };
    }
  }

  deleteKategori(id);
  if (isSupabaseConfigured()) {
    await ensureBarangHydrated(true);
  }

  appendRiwayatAktivitas({
    penggunaNama: role === "owner" ? "Pemilik Toko" : "Admin Toko",
    penggunaPeran: role,
    jenis: "hapus",
    entitas: "unit_barang",
    entitasLabel: "Kategori Barang",
    dataTerkaitKode: target.nama,
    keterangan: `Menghapus kategori barang "${target.nama}".`,
    alasan: "Kategori tidak digunakan oleh barang mana pun.",
  });

  return { ok: true, deleted: target };
}

export function restoreKategori(
  item: KategoriRecord,
  role: "admin" | "owner" = "admin"
): void {
  saveOrUpdateKategori(item);
  if (isSupabaseConfigured()) {
    const syncOp = isNumericDbId(item.id)
      ? syncRestoreKategoriInSupabase(item.id)
      : syncUpsertKategoriToSupabase(item);
    void syncOp.then(() => {
      void ensureBarangHydrated(true);
    });
  }
  appendRiwayatAktivitas({
    penggunaNama: role === "owner" ? "Pemilik Toko" : "Admin Toko",
    penggunaPeran: role,
    jenis: "tambah",
    entitas: "unit_barang",
    entitasLabel: "Kategori Barang",
    dataTerkaitKode: item.nama,
    keterangan: `Mengembalikan kategori barang "${item.nama}" (Urungkan hapus).`,
  });
}

export async function restoreKategoriAsync(
  item: KategoriRecord,
  role: "admin" | "owner" = "admin"
): Promise<{ ok: boolean; error?: string }> {
  if (isSupabaseConfigured()) {
    const res = isNumericDbId(item.id)
      ? await syncRestoreKategoriInSupabase(item.id)
      : await syncUpsertKategoriToSupabase(item);
    if (!res.ok) {
      return { ok: false, error: res.error || "Gagal memulihkan kategori." };
    }
  }
  saveOrUpdateKategori(item);
  if (isSupabaseConfigured()) {
    await ensureBarangHydrated(true);
  }
  appendRiwayatAktivitas({
    penggunaNama: role === "owner" ? "Pemilik Toko" : "Admin Toko",
    penggunaPeran: role,
    jenis: "tambah",
    entitas: "unit_barang",
    entitasLabel: "Kategori Barang",
    dataTerkaitKode: item.nama,
    keterangan: `Mengembalikan kategori barang "${item.nama}" (Urungkan hapus).`,
  });
  return { ok: true };
}

// --- MEREK STORE ---
export function getStoredMerek(): MerekRecord[] {
  if (typeof window === "undefined") return isRemoteMode() ? EMPTY_MEREK : INITIAL_MEREK;
  warmMasterFromLocalStorage();
  if ((!memoryHydrated || Date.now() - lastHydratedAt >= BARANG_TTL_MS) && isSupabaseConfigured()) {
    void ensureBarangHydrated();
  }
  if (isSupabaseConfigured()) {
    return cachedMerekList;
  }
  return cachedMerekList.length > 0 ? cachedMerekList : INITIAL_MEREK;
}

export function addMerekSafe(
  nama: string,
  kodeInput?: string
): { ok: true; record: MerekRecord } | { ok: false; error: string } {
  const namaClean = nama.trim();
  if (!namaClean) {
    return { ok: false, error: "Nama merek wajib diisi." };
  }

  const current = getStoredMerek();
  const duplicateName = current.find(
    (m) => m.nama.trim().toLowerCase() === namaClean.toLowerCase()
  );
  if (duplicateName) {
    return { ok: false, error: `Merek "${duplicateName.nama}" sudah terdaftar.` };
  }

  const rawCode = (kodeInput || namaClean.replace(/[^a-zA-Z0-9]/g, "").slice(0, 3))
    .toUpperCase()
    .trim();
  let kodeClean = rawCode || "MRK";
  let suffix = 2;
  while (current.some((m) => m.kode.toUpperCase() === kodeClean)) {
    kodeClean = `${(rawCode || "MRK").slice(0, 3)}${suffix}`;
    suffix++;
  }

  const newRecord: MerekRecord = {
    id: `mrk-${Date.now()}`,
    kode: kodeClean,
    nama: namaClean,
    aktif: true,
  };
  const updated = [...current, newRecord];
  cachedMerekList = updated;
  localStorage.setItem(KEY_MEREK, JSON.stringify(updated));
  notifyBarangUpdated();

  if (isSupabaseConfigured()) {
    void syncAddMerekToSupabase(namaClean, kodeClean).then((res) => {
      if (res.ok) {
        void ensureBarangHydrated(true);
      } else {
        console.warn("Gagal menyimpan merek ke Supabase:", res.error);
      }
    });
  }

  return { ok: true, record: newRecord };
}

export async function addMerekSafeAsync(
  nama: string,
  kodeInput?: string
): Promise<{ ok: true; record: MerekRecord } | { ok: false; error: string }> {
  const namaClean = nama.trim();
  if (!namaClean) {
    return { ok: false, error: "Nama merek wajib diisi." };
  }

  const current = getStoredMerek();
  const duplicateName = current.find(
    (m) => m.nama.trim().toLowerCase() === namaClean.toLowerCase()
  );
  if (duplicateName) {
    return { ok: false, error: `Merek "${duplicateName.nama}" sudah terdaftar.` };
  }

  const rawCode = (kodeInput || namaClean.replace(/[^a-zA-Z0-9]/g, "").slice(0, 3))
    .toUpperCase()
    .trim();
  let kodeClean = rawCode || "MRK";
  let suffix = 2;
  while (current.some((m) => m.kode.toUpperCase() === kodeClean)) {
    kodeClean = `${(rawCode || "MRK").slice(0, 3)}${suffix}`;
    suffix++;
  }

  let newRecord: MerekRecord = {
    id: `mrk-${Date.now()}`,
    kode: kodeClean,
    nama: namaClean,
    aktif: true,
  };

  if (isSupabaseConfigured()) {
    const res = await syncAddMerekToSupabase(namaClean, kodeClean);
    if (!res.ok) {
      return { ok: false, error: res.error };
    }
    newRecord = res.record;
  }

  const updated = [...current, newRecord];
  cachedMerekList = updated;
  localStorage.setItem(KEY_MEREK, JSON.stringify(updated));
  notifyBarangUpdated();

  if (isSupabaseConfigured()) {
    await ensureBarangHydrated(true);
  }

  return { ok: true, record: newRecord };
}

export function buildKodeVariasi(
  kodeProduk: string,
  merekNama: string | undefined,
  attr: string | undefined,
  idx: number,
  merekList?: MerekRecord[]
): string {
  const base =
    (kodeProduk || "BRG").replace(/[^a-zA-Z0-9]/g, "").toUpperCase() || "BRG";
  const brands = merekList ?? getStoredMerek();
  const brandClean = merekNama?.trim() || "";
  const matchedBrand = brands.find(
    (m) =>
      m.nama.toLowerCase() === brandClean.toLowerCase() ||
      m.kode.toLowerCase() === brandClean.toLowerCase()
  );
  const brandCode = matchedBrand
    ? matchedBrand.kode.toUpperCase()
    : brandClean
      ? brandClean.replace(/[^a-zA-Z0-9]/g, "").slice(0, 3).toUpperCase()
      : "";

  const attrClean = (attr || "").replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  const attrCode = attrClean.length > 5 ? attrClean.slice(0, 3) : attrClean;
  const parts = [base, brandCode, attrCode].filter(Boolean);
  if (parts.length <= 1) {
    return `${base}-V${String(idx + 1).padStart(2, "0")}`;
  }
  return parts.join("-");
}

// --- BARANG STORE ---
export function getStoredBarang(): BarangRecord[] {
  if (typeof window === "undefined") return isRemoteMode() ? EMPTY_BARANG : INITIAL_BARANG;
  warmMasterFromLocalStorage();
  if ((!memoryHydrated || Date.now() - lastHydratedAt >= BARANG_TTL_MS) && isSupabaseConfigured()) {
    void ensureBarangHydrated();
  }
  if (isSupabaseConfigured() || hasBarangHydrated()) {
    return cachedBarangList;
  }
  try {
    const raw = localStorage.getItem(KEY_BARANG);
    if (!raw) {
      localStorage.setItem(KEY_BARANG, JSON.stringify(INITIAL_BARANG));
      cachedBarangList = INITIAL_BARANG;
      return INITIAL_BARANG;
    }
    const parsed: BarangRecord[] = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return INITIAL_BARANG;
    }

    let hasNew = false;
    INITIAL_BARANG.forEach((initB) => {
      const existingIdx = parsed.findIndex(
        (p) => p.id === initB.id || p.kode === initB.kode
      );
      if (existingIdx === -1) {
        parsed.push(initB);
        hasNew = true;
      } else if (initB.variasi && parsed[existingIdx].variasi) {
        initB.variasi.forEach((iv) => {
          const pv = parsed[existingIdx].variasi?.find((v) => v.id === iv.id);
          if (!pv) {
            const matchedByName = parsed[existingIdx].variasi?.find(
              (v) =>
                v.namaVariasi === iv.namaVariasi ||
                (v.merek === iv.merek && v.ukuran === iv.ukuran)
            );
            if (matchedByName && matchedByName.id !== iv.id) {
              matchedByName.id = iv.id;
              if (!matchedByName.kodeVariasi && iv.kodeVariasi) {
                matchedByName.kodeVariasi = iv.kodeVariasi;
                matchedByName.merekId = matchedByName.merekId || iv.merekId;
              }
              hasNew = true;
            }
          } else if (!pv.kodeVariasi && iv.kodeVariasi) {
            pv.kodeVariasi = iv.kodeVariasi;
            pv.merekId = pv.merekId || iv.merekId;
            hasNew = true;
          }
        });
      }
    });
    if (hasNew) {
      localStorage.setItem(KEY_BARANG, JSON.stringify(parsed));
    }
    return parsed;
  } catch {
    return isSupabaseConfigured() ? EMPTY_BARANG : INITIAL_BARANG;
  }
}

export function getBarangSnapshot(): BarangRecord[] {
  if (typeof window === "undefined") return isRemoteMode() ? EMPTY_BARANG : INITIAL_BARANG;
  try {
    const raw = localStorage.getItem(KEY_BARANG);
    if (cachedBarangRaw !== undefined && raw === cachedBarangRaw) {
      return cachedBarangList;
    }
    const resolved = getStoredBarang();
    cachedBarangRaw = localStorage.getItem(KEY_BARANG);
    cachedBarangList = resolved;
    return cachedBarangList;
  } catch {
    return cachedBarangList;
  }
}

export function getBarangServerSnapshot(): BarangRecord[] {
  return isRemoteMode() ? EMPTY_BARANG : INITIAL_BARANG;
}

export function saveOrUpdateBarang(item: BarangRecord) {
  const current = getStoredBarang();
  const idx = current.findIndex((b) => b.id === item.id);
  let updated: BarangRecord[];
  if (idx >= 0) {
    updated = [...current];
    updated[idx] = item;
  } else {
    updated = [item, ...current];
  }
  localStorage.setItem(KEY_BARANG, JSON.stringify(updated));
  cachedBarangRaw = localStorage.getItem(KEY_BARANG);
  cachedBarangList = updated;
  notifyBarangUpdated();

  if (isSupabaseConfigured()) {
    void syncSaveBarangToSupabase(item).then((res) => {
      if (res.ok) {
        void ensureBarangHydrated(true);
      } else {
        console.warn("Gagal menyimpan barang ke Supabase:", res.error);
      }
    });
  }

  return updated;
}

export async function saveOrUpdateBarangAsync(
  item: BarangRecord
): Promise<{ ok: boolean; error?: string }> {
  if (isSupabaseConfigured()) {
    const res = await syncSaveBarangToSupabase(item);
    if (!res.ok) {
      return { ok: false, error: res.error };
    }
    const nextItem: BarangRecord = { ...item, id: res.id };
    const current = getStoredBarang();
    const idx = current.findIndex((b) => b.id === item.id || b.id === res.id);
    const updated =
      idx >= 0 ? current.map((b, i) => (i === idx ? nextItem : b)) : [nextItem, ...current];
    const json = JSON.stringify(updated);
    localStorage.setItem(KEY_BARANG, json);
    cachedBarangRaw = json;
    cachedBarangList = updated;
    notifyBarangUpdated();
    void ensureBarangHydrated(true);
    return { ok: true };
  }

  const current = getStoredBarang();
  const idx = current.findIndex((b) => b.id === item.id);
  const updated =
    idx >= 0
      ? current.map((b, i) => (i === idx ? item : b))
      : [item, ...current];
  localStorage.setItem(KEY_BARANG, JSON.stringify(updated));
  cachedBarangRaw = localStorage.getItem(KEY_BARANG);
  cachedBarangList = updated;
  notifyBarangUpdated();
  return { ok: true };
}

export function deleteBarang(id: string) {
  const current = getStoredBarang();
  const target = current.find((b) => b.id === id);
  if (target?.terkaitTransaksi) {
    throw new Error(
      `Produk '${target.nama}' sudah terkait dengan transaksi atau riwayat aktif dan tidak dapat dihapus.`
    );
  }
  const updated = current.filter((b) => b.id !== id);
  localStorage.setItem(KEY_BARANG, JSON.stringify(updated));
  cachedBarangRaw = localStorage.getItem(KEY_BARANG);
  cachedBarangList = updated;
  notifyBarangUpdated();

  if (isSupabaseConfigured() && isNumericDbId(id)) {
    void syncSoftDeleteBarangInSupabase(id).then((res) => {
      if (res.ok) void ensureBarangHydrated(true);
    });
  }

  return updated;
}

export async function deleteBarangAsync(
  id: string
): Promise<{ ok: boolean; error?: string }> {
  const current = getStoredBarang();
  const target = current.find((b) => b.id === id);
  if (!target) {
    return { ok: false, error: "Produk tidak ditemukan." };
  }
  if (target.terkaitTransaksi) {
    return {
      ok: false,
      error: `Produk '${target.nama}' sudah terkait dengan transaksi, booking, paket, atau riwayat aktif dan tidak dapat dihapus.`,
    };
  }

  if (isSupabaseConfigured() && isNumericDbId(id)) {
    const res = await syncSoftDeleteBarangInSupabase(id);
    if (!res.ok) {
      return {
        ok: false,
        error: res.error || `Gagal menghapus produk '${target.nama}' di database.`,
      };
    }
    const updated = current.filter((b) => b.id !== id);
    const json = JSON.stringify(updated);
    localStorage.setItem(KEY_BARANG, json);
    cachedBarangRaw = json;
    cachedBarangList = updated;
    notifyBarangUpdated();
    void ensureBarangHydrated(true);
    return { ok: true };
  }

  const updated = current.filter((b) => b.id !== id);
  localStorage.setItem(KEY_BARANG, JSON.stringify(updated));
  cachedBarangRaw = localStorage.getItem(KEY_BARANG);
  cachedBarangList = updated;
  notifyBarangUpdated();
  return { ok: true };
}

// --- PAKET STORE ---
export function getStoredPaket(): PaketRecord[] {
  if (typeof window === "undefined") return isRemoteMode() ? EMPTY_PAKET : INITIAL_PAKET;
  warmMasterFromLocalStorage();
  if ((!memoryHydrated || Date.now() - lastHydratedAt >= BARANG_TTL_MS) && isSupabaseConfigured()) {
    void ensureBarangHydrated();
  }
  if (isSupabaseConfigured()) {
    return cachedPaketList;
  }
  return cachedPaketList.length > 0 ? cachedPaketList : INITIAL_PAKET;
}

export function saveOrUpdatePaket(item: PaketRecord) {
  const current = getStoredPaket();
  const idx = current.findIndex((p) => p.id === item.id);
  let updated: PaketRecord[];
  if (idx >= 0) {
    updated = [...current];
    updated[idx] = item;
  } else {
    updated = [item, ...current];
  }
  cachedPaketList = updated;
  localStorage.setItem(KEY_PAKET, JSON.stringify(updated));
  notifyBarangUpdated();

  if (isSupabaseConfigured()) {
    void syncSavePaketToSupabase(item).then((res) => {
      if (res.ok) void ensureBarangHydrated(true);
    });
  }

  return updated;
}

export async function saveOrUpdatePaketAsync(
  item: PaketRecord,
  itemsInput?: Array<{
    variasiId?: string;
    barangId?: string;
    nama: string;
    qty: number;
  }>
): Promise<{ ok: boolean; error?: string }> {
  if (isSupabaseConfigured()) {
    const res = await syncSavePaketToSupabase(item, itemsInput);
    if (!res.ok) {
      return { ok: false, error: res.error };
    }
    const nextItem: PaketRecord = { ...item, id: res.id };
    const current = getStoredPaket();
    const idx = current.findIndex((p) => p.id === item.id || p.id === res.id);
    const updated =
      idx >= 0 ? current.map((p, i) => (i === idx ? nextItem : p)) : [nextItem, ...current];
    cachedPaketList = updated;
    localStorage.setItem(KEY_PAKET, JSON.stringify(updated));
    notifyBarangUpdated();
    void ensureBarangHydrated(true);
    return { ok: true };
  }

  const current = getStoredPaket();
  const idx = current.findIndex((p) => p.id === item.id);
  const updated =
    idx >= 0
      ? current.map((p, i) => (i === idx ? item : p))
      : [item, ...current];
  localStorage.setItem(KEY_PAKET, JSON.stringify(updated));
  notifyBarangUpdated();
  return { ok: true };
}

export function toggleStatusPaket(id: string) {
  const current = getStoredPaket();
  let nextAktif = true;
  const updated = current.map((p) => {
    if (p.id === id) {
      nextAktif = p.status !== "aktif";
      return {
        ...p,
        status: nextAktif ? ("aktif" as const) : ("nonaktif" as const),
      };
    }
    return p;
  });
  localStorage.setItem(KEY_PAKET, JSON.stringify(updated));
  notifyBarangUpdated();

  if (isSupabaseConfigured() && isNumericDbId(id)) {
    void syncToggleStatusPaketInSupabase(id, nextAktif).then((res) => {
      if (res.ok) void ensureBarangHydrated(true);
    });
  }

  return updated;
}

export async function toggleStatusPaketAsync(
  id: string
): Promise<{ ok: boolean; nextAktif?: boolean; error?: string }> {
  const current = getStoredPaket();
  const target = current.find((p) => p.id === id);
  if (!target) {
    return { ok: false, error: "Paket tidak ditemukan." };
  }
  const nextAktif = target.status !== "aktif";

  if (isSupabaseConfigured() && isNumericDbId(id)) {
    const res = await syncToggleStatusPaketInSupabase(id, nextAktif);
    if (!res.ok) {
      return {
        ok: false,
        error: res.error || "Gagal mengubah status paket di database.",
      };
    }
    const updated = current.map((p) =>
      p.id === id
        ? {
          ...p,
          status: nextAktif ? ("aktif" as const) : ("nonaktif" as const),
        }
        : p
    );
    cachedPaketList = updated;
    localStorage.setItem(KEY_PAKET, JSON.stringify(updated));
    notifyBarangUpdated();
    void ensureBarangHydrated(true);
    return { ok: true, nextAktif };
  }

  const updated = current.map((p) =>
    p.id === id
      ? {
        ...p,
        status: nextAktif ? ("aktif" as const) : ("nonaktif" as const),
      }
      : p
  );
  localStorage.setItem(KEY_PAKET, JSON.stringify(updated));
  notifyBarangUpdated();
  return { ok: true, nextAktif };
}

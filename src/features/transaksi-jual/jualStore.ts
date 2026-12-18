// components/transaksi-jual/jualStore.ts
import { isSupabaseConfigured } from "@/lib/supabase/browser";
import { registerCacheResetter } from "@/lib/cache-reset";
import { TransaksiJualRecord, ProdukJualItem } from "./types";
import { INITIAL_TRANSAKSI_JUAL, INITIAL_PRODUK_JUAL } from "./mockData";
import {
  ensureBarangHydrated,
  getStoredBarang,
  hasBarangHydrated,
  saveOrUpdateBarang,
} from "@/features/barang/barangStore";
import {
  CreateTransaksiJualPayload,
  fetchAllTransaksiJualFromSupabase,
  syncCreateTransaksiJualToSupabase,
  syncDeleteTransaksiJualFromSupabase,
  syncQuickEditTransaksiJualToSupabase,
  syncUpdateTransaksiJualToSupabase,
} from "./jualSupabase";

const STORAGE_KEY_JUAL = "summit_transaksi_jual_data";
const STORAGE_KEY_PRODUK = "summit_produk_jual_data";

const EVENT_JUAL_UPDATED = "summit_transaksijual_updated";
const EVENT_PRODUK_UPDATED = "summit_produkjual_updated";
const JUAL_TTL_MS = 30_000;

let jualHydrated = false;
let lastHydratedAt = 0;
let jualHydrationPromise: Promise<boolean> | null = null;
let cacheWarmed = false;
let cachedJualList: TransaksiJualRecord[] = isSupabaseConfigured()
  ? []
  : INITIAL_TRANSAKSI_JUAL;

function warmJualFromLocalStorage(): void {
  if (cacheWarmed || typeof window === "undefined") return;
  cacheWarmed = true;
  try {
    const raw = localStorage.getItem(STORAGE_KEY_JUAL);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        cachedJualList = parsed;
        return;
      }
    }
    if (!isSupabaseConfigured()) {
      localStorage.setItem(STORAGE_KEY_JUAL, JSON.stringify(INITIAL_TRANSAKSI_JUAL));
      cachedJualList = INITIAL_TRANSAKSI_JUAL;
    }
  } catch {
    // Gunakan cache memori
  }
}

registerCacheResetter(() => {
  jualHydrated = false;
  lastHydratedAt = 0;
  jualHydrationPromise = null;
  cacheWarmed = false;
  cachedJualList = isSupabaseConfigured() ? [] : INITIAL_TRANSAKSI_JUAL;
  if (typeof window !== "undefined") {
    try {
      localStorage.removeItem(STORAGE_KEY_JUAL);
      localStorage.removeItem(STORAGE_KEY_PRODUK);
    } catch {
      // ignore
    }
  }
});

function buildProdukJualFromBarangStore(): ProdukJualItem[] {
  const retailBarang = getStoredBarang().filter((b) => b.jenis === "jual");
  const items: ProdukJualItem[] = [];

  retailBarang.forEach((b) => {
    const varList = b.variasi || [];
    if (varList.length === 0) {
      items.push({
        id: `brg-${b.id}`,
        kode: b.sku || b.kode,
        nama: b.nama,
        kategori: b.kategori || "Perlengkapan",
        harga: 0,
        stok: 0,
        deskripsi: b.deskripsi || "-",
      });
      return;
    }

    const singleVar = varList.length === 1;
    varList.forEach((v) => {
      const varLabel = (v.namaVariasi || "").trim();
      const showVarSuffix =
        !singleVar ||
        (varLabel && varLabel.toLowerCase() !== "standar" && varLabel.toLowerCase() !== b.nama.toLowerCase());
      items.push({
        id: v.id,
        kode: v.sku || v.kodeVariasi || b.kode,
        nama: showVarSuffix ? `${b.nama} — ${varLabel}` : b.nama,
        kategori: b.kategori || "Perlengkapan",
        harga: Number(v.harga) || 0,
        stok: Number(v.stok) || 0,
        deskripsi: b.deskripsi || "-",
      });
    });
  });

  return items;
}

function commitJualList(updated: TransaksiJualRecord[]): TransaksiJualRecord[] {
  cacheWarmed = true;
  cachedJualList = updated;
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(STORAGE_KEY_JUAL, JSON.stringify(updated));
    } catch {
      // Abaikan quota storage error
    }
    window.dispatchEvent(new Event(EVENT_JUAL_UPDATED));
  }
  return updated;
}

export function hasJualHydrated(): boolean {
  return jualHydrated;
}

export async function ensureJualHydrated(force = false): Promise<boolean> {
  if (typeof window === "undefined") return false;

  if (!isSupabaseConfigured()) {
    warmJualFromLocalStorage();
    jualHydrated = true;
    return false;
  }

  if (!force && jualHydrated && Date.now() - lastHydratedAt < JUAL_TTL_MS) {
    return true;
  }
  if (!force && jualHydrationPromise) return jualHydrationPromise;

  jualHydrationPromise = (async () => {
    try {
      const rows = await fetchAllTransaksiJualFromSupabase();
      if (!rows) return false;
      jualHydrated = true;
      lastHydratedAt = Date.now();
      commitJualList(rows);
      if (hasBarangHydrated()) {
        saveStoredProdukJual(buildProdukJualFromBarangStore());
      }
      return true;
    } catch (err) {
      console.error("[jualStore] Gagal menyinkronkan transaksi jual dari Supabase:", err);
      return false;
    } finally {
      jualHydrationPromise = null;
    }
  })();

  return jualHydrationPromise;
}

function findMatchingBarangJualIndex(
  barangList: ReturnType<typeof getStoredBarang>,
  item: { id?: string; kode?: string; nama?: string }
): number {
  const codeLower = item.kode?.trim().toLowerCase();
  const nameLower = item.nama?.trim().toLowerCase();
  return barangList.findIndex((b) => {
    if (b.jenis !== "jual") return false;
    if (codeLower && (b.kode.toLowerCase() === codeLower || b.sku?.toLowerCase() === codeLower)) {
      return true;
    }
    if (b.variasi?.some((v) => (item.id && v.id === item.id) || (codeLower && v.sku?.toLowerCase() === codeLower))) {
      return true;
    }
    if (nameLower && b.nama.toLowerCase() === nameLower) {
      return true;
    }
    return false;
  });
}

function syncJualStockDeltaToBarangStore(
  item: { id?: string; kode?: string; nama?: string },
  delta: number
): void {
  if (typeof window === "undefined" || delta === 0) return;
  try {
    const allBarang = getStoredBarang();
    const bIdx = findMatchingBarangJualIndex(allBarang, item);
    if (bIdx < 0) return;

    const target = { ...allBarang[bIdx] };
    const varList = target.variasi ? [...target.variasi] : [];
    if (varList.length === 0) return;

    let vIdx = varList.findIndex(
      (v) =>
        (item.id && v.id === item.id) ||
        (item.kode && v.sku?.toLowerCase() === item.kode.toLowerCase())
    );
    if (vIdx < 0) vIdx = 0;

    const curV = { ...varList[vIdx] };
    curV.stok = Math.max(0, (Number(curV.stok) || 0) + delta);
    varList[vIdx] = curV;
    target.variasi = varList;

    const totalStok = varList.reduce((acc, v) => acc + (Number(v.stok) || 0), 0);
    const unitLabel = varList[0]?.satuan || "pcs";
    target.totalStokDisplay = `${totalStok} ${unitLabel}`;
    target.terkaitTransaksi = true;
    saveOrUpdateBarang(target);
  } catch {
    // Abaikan jika gagal sinkron ke barangStore
  }
}

export function getStoredProdukJual(): ProdukJualItem[] {
  if (typeof window === "undefined") {
    return isSupabaseConfigured() ? [] : INITIAL_PRODUK_JUAL;
  }

  if (isSupabaseConfigured()) {
    const barangList = getStoredBarang();
    if (!hasBarangHydrated()) {
      void ensureBarangHydrated();
    }
    if (barangList.length > 0) {
      return buildProdukJualFromBarangStore();
    }
    return [];
  }

  try {
    const raw = localStorage.getItem(STORAGE_KEY_PRODUK);
    let products: ProdukJualItem[];
    if (!raw) {
      localStorage.setItem(STORAGE_KEY_PRODUK, JSON.stringify(INITIAL_PRODUK_JUAL));
      products = [...INITIAL_PRODUK_JUAL];
    } else {
      const parsed = JSON.parse(raw);
      products = Array.isArray(parsed) && parsed.length > 0 ? [...parsed] : [...INITIAL_PRODUK_JUAL];
    }

    const retailBarang = getStoredBarang().filter((b) => b.jenis === "jual");
    const reconciled = products.map((p) => {
      const bIdx = findMatchingBarangJualIndex(retailBarang, { id: p.id, kode: p.kode, nama: p.nama });
      if (bIdx < 0) return p;
      const b = retailBarang[bIdx];
      const totalStok = (b.variasi || []).reduce((sum, v) => sum + (Number(v.stok) || 0), 0);
      const harga = Number(b.variasi?.[0]?.harga) || p.harga;
      return { ...p, stok: totalStok, harga };
    });

    retailBarang.forEach((b) => {
      const exists = reconciled.some(
        (p) =>
          p.kode.toLowerCase() === b.kode.toLowerCase() ||
          p.nama.toLowerCase() === b.nama.toLowerCase() ||
          b.variasi?.some((v) => v.id === p.id || (v.sku && v.sku.toLowerCase() === p.kode.toLowerCase()))
      );
      if (!exists) {
        const firstVar = b.variasi?.[0];
        const totalStok = (b.variasi || []).reduce((sum, v) => sum + (Number(v.stok) || 0), 0);
        reconciled.push({
          id: firstVar?.id || b.id,
          kode: b.kode,
          nama: b.nama,
          kategori: b.kategori || "Perlengkapan",
          harga: Number(firstVar?.harga) || 0,
          stok: totalStok,
          deskripsi: b.deskripsi || "-",
        });
      }
    });

    return reconciled;
  } catch {
    return INITIAL_PRODUK_JUAL;
  }
}

export function saveStoredProdukJual(items: ProdukJualItem[]): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY_PRODUK, JSON.stringify(items));
  } catch {
    // Abaikan quota storage error
  }
  window.dispatchEvent(new Event(EVENT_PRODUK_UPDATED));
}

export function getStoredTransaksiJual(): TransaksiJualRecord[] {
  if (typeof window === "undefined") {
    return isSupabaseConfigured() ? [] : INITIAL_TRANSAKSI_JUAL;
  }

  warmJualFromLocalStorage();

  if (isSupabaseConfigured()) {
    if (!jualHydrated || Date.now() - lastHydratedAt >= JUAL_TTL_MS) {
      void ensureJualHydrated();
    }
    return cachedJualList;
  }

  return cachedJualList.length > 0 ? cachedJualList : INITIAL_TRANSAKSI_JUAL;
}

export function generateNextJualKode(): string {
  const list = getStoredTransaksiJual();
  const baseStart = isSupabaseConfigured() ? 0 : 127;
  const maxNumber = list.reduce((max, it) => {
    const match = it.kode.match(/TJ-(\d+)/i);
    if (match) {
      const num = parseInt(match[1], 10);
      return num > max ? num : max;
    }
    return max;
  }, baseStart);
  const nextNum = maxNumber + 1;
  return `TJ-${nextNum.toString().padStart(4, "0")}`;
}

export function saveOrUpdateTransaksiJual(record: TransaksiJualRecord): void {
  if (typeof window === "undefined") return;
  try {
    const list = getStoredTransaksiJual();
    const idx = list.findIndex(
      (t) => t.id === record.id || t.kode.toLowerCase() === record.kode.toLowerCase()
    );
    let updatedList: TransaksiJualRecord[];
    if (idx >= 0) {
      updatedList = [...list];
      updatedList[idx] = record;
    } else {
      updatedList = [record, ...list];
    }
    commitJualList(updatedList);

    if (isSupabaseConfigured()) {
      void syncQuickEditTransaksiJualToSupabase(record)
        .then(() => ensureJualHydrated(true))
        .catch((err) => {
          console.error("[jualStore] Gagal menyimpan perubahan ke Supabase:", err);
        });
    }
  } catch (err) {
    console.error("Failed to save sales transaction:", err);
  }
}

export async function quickEditTransaksiJualAsync(
  record: TransaksiJualRecord
): Promise<void> {
  if (!isSupabaseConfigured()) {
    saveOrUpdateTransaksiJual(record);
    return;
  }
  await syncQuickEditTransaksiJualToSupabase(record);
  const list = getStoredTransaksiJual();
  const idx = list.findIndex(
    (t) => t.id === record.id || t.kode.toLowerCase() === record.kode.toLowerCase()
  );
  const updatedList =
    idx >= 0 ? list.map((t, i) => (i === idx ? record : t)) : [record, ...list];
  commitJualList(updatedList);
  void ensureJualHydrated(true);
}

export function deleteTransaksiJual(idOrKode: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    const list = getStoredTransaksiJual();
    const target = list.find(
      (t) => t.id === idOrKode || t.kode.toLowerCase() === idOrKode.toLowerCase()
    );
    if (!target) return false;

    if (isSupabaseConfigured()) {
      const filtered = list.filter((t) => t.id !== target.id);
      commitJualList(filtered);
      void syncDeleteTransaksiJualFromSupabase(target.id)
        .then(() => ensureJualHydrated(true))
        .catch((err) => {
          console.error("[jualStore] Gagal menghapus transaksi jual di Supabase:", err);
        });
      return true;
    }

    const products = getStoredProdukJual();
    target.items.forEach((it) => {
      const p = products.find((prod) => prod.id === it.id);
      if (p) {
        p.stok += it.jumlah;
      }
      syncJualStockDeltaToBarangStore(it, it.jumlah);
    });
    saveStoredProdukJual(products);

    const filtered = list.filter((t) => t.id !== target.id);
    commitJualList(filtered);
    return true;
  } catch (err) {
    console.error("Failed to delete sales transaction:", err);
    return false;
  }
}

export async function deleteTransaksiJualAsync(idOrKode: string): Promise<void> {
  if (!isSupabaseConfigured()) {
    deleteTransaksiJual(idOrKode);
    return;
  }
  const list = getStoredTransaksiJual();
  const target = list.find(
    (t) => t.id === idOrKode || t.kode.toLowerCase() === idOrKode.toLowerCase()
  );
  if (!target) return;

  await syncDeleteTransaksiJualFromSupabase(target.id);
  commitJualList(list.filter((t) => t.id !== target.id));
  void ensureJualHydrated(true);
  void ensureBarangHydrated(true);
}

export function createTransaksiJual(data: CreateTransaksiJualPayload): TransaksiJualRecord {
  const nextKode = generateNextJualKode();
  const now = new Date();
  const nowStr = now.toISOString().replace("T", " ").substring(0, 16);

  const subtotal = data.items.reduce((acc, it) => acc + it.subtotal, 0);
  const total = Math.max(0, subtotal - data.diskon);
  const kembalian = Math.max(0, data.nominalBayar - total);
  const barangSummary = data.items.map((it) => `${it.nama} ×${it.jumlah}`).join(", ");

  const newRecord: TransaksiJualRecord = {
    id: nextKode.toLowerCase(),
    kode: nextKode,
    waktu: nowStr,
    pelanggan: data.pelanggan,
    kasir: data.kasir || "Admin Toko",
    items: data.items,
    barangRingkasan: barangSummary,
    subtotal,
    diskon: data.diskon,
    total,
    nominalBayar: data.nominalBayar,
    kembalian,
    metodeBayar: data.metodeBayar,
    status: "selesai",
    catatan: data.catatan || "Penjualan ritel kasir",
  };

  if (isSupabaseConfigured()) {
    commitJualList([newRecord, ...getStoredTransaksiJual()]);
    void syncCreateTransaksiJualToSupabase(data)
      .then(() => ensureJualHydrated(true))
      .catch((err) => {
        console.error("[jualStore] Gagal menyimpan transaksi jual baru ke Supabase:", err);
      });
    return newRecord;
  }

  const products = getStoredProdukJual();
  data.items.forEach((it) => {
    const p = products.find((prod) => prod.id === it.id);
    if (p) {
      p.stok = Math.max(0, p.stok - it.jumlah);
    }
    syncJualStockDeltaToBarangStore(it, -it.jumlah);
  });
  saveStoredProdukJual(products);

  saveOrUpdateTransaksiJual(newRecord);
  return newRecord;
}

export async function createTransaksiJualAsync(
  data: CreateTransaksiJualPayload
): Promise<TransaksiJualRecord> {
  if (!isSupabaseConfigured()) {
    return createTransaksiJual(data);
  }
  const created = await syncCreateTransaksiJualToSupabase(data);
  commitJualList([created, ...getStoredTransaksiJual()]);
  void ensureJualHydrated(true);
  void ensureBarangHydrated(true);
  return created;
}

export function updateTransaksiJual(
  idOrKode: string,
  data: CreateTransaksiJualPayload
): TransaksiJualRecord | null {
  if (typeof window === "undefined") return null;

  const list = getStoredTransaksiJual();
  const existing = list.find(
    (t) => t.id === idOrKode || t.kode.toLowerCase() === idOrKode.toLowerCase()
  );
  if (!existing) return null;

  const subtotal = data.items.reduce((acc, it) => acc + it.subtotal, 0);
  const total = Math.max(0, subtotal - data.diskon);
  const kembalian = Math.max(0, data.nominalBayar - total);
  const barangSummary = data.items.map((it) => `${it.nama} ×${it.jumlah}`).join(", ");

  const updatedRecord: TransaksiJualRecord = {
    ...existing,
    pelanggan: data.pelanggan,
    items: data.items,
    barangRingkasan: barangSummary,
    subtotal,
    diskon: data.diskon,
    total,
    nominalBayar: data.nominalBayar,
    kembalian,
    metodeBayar: data.metodeBayar,
    catatan: data.catatan !== undefined ? data.catatan : existing.catatan,
    kasir: data.kasir || existing.kasir,
  };

  if (isSupabaseConfigured()) {
    commitJualList(
      list.map((t) => (t.id === existing.id ? updatedRecord : t))
    );
    void syncUpdateTransaksiJualToSupabase(existing.id, data)
      .then(() => ensureJualHydrated(true))
      .catch((err) => {
        console.error("[jualStore] Gagal memperbarui transaksi jual di Supabase:", err);
      });
    return updatedRecord;
  }

  const products = getStoredProdukJual();
  existing.items.forEach((it) => {
    const p = products.find((prod) => prod.id === it.id);
    if (p) {
      p.stok += it.jumlah;
    }
    syncJualStockDeltaToBarangStore(it, it.jumlah);
  });

  data.items.forEach((it) => {
    const p = products.find((prod) => prod.id === it.id);
    if (p) {
      p.stok = Math.max(0, p.stok - it.jumlah);
    }
    syncJualStockDeltaToBarangStore(it, -it.jumlah);
  });
  saveStoredProdukJual(products);

  saveOrUpdateTransaksiJual(updatedRecord);
  return updatedRecord;
}

export async function updateTransaksiJualAsync(
  idOrKode: string,
  data: CreateTransaksiJualPayload
): Promise<TransaksiJualRecord | null> {
  if (!isSupabaseConfigured()) {
    return updateTransaksiJual(idOrKode, data);
  }
  const list = getStoredTransaksiJual();
  const existing = list.find(
    (t) => t.id === idOrKode || t.kode.toLowerCase() === idOrKode.toLowerCase()
  );
  const targetId = existing?.id || idOrKode;
  const updated = await syncUpdateTransaksiJualToSupabase(targetId, data);
  commitJualList(
    list.some((t) => t.id === updated.id)
      ? list.map((t) => (t.id === updated.id ? updated : t))
      : [updated, ...list]
  );
  void ensureJualHydrated(true);
  void ensureBarangHydrated(true);
  return updated;
}

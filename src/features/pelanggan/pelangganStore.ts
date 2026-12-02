// components/pelanggan/pelangganStore.ts
import { PelangganRecord } from "./types";
import { INITIAL_PELANGGAN } from "./mockData";

const KEY_PELANGGAN = "summit_data_pelanggan";

let cachedRaw: string | null | undefined = undefined;
let cachedList: PelangganRecord[] = INITIAL_PELANGGAN;

export function subscribePelanggan(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("summit_pelanggan_updated", callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener("summit_pelanggan_updated", callback);
    window.removeEventListener("storage", callback);
  };
}

export function getPelangganSnapshot(): PelangganRecord[] {
  if (typeof window === "undefined") return INITIAL_PELANGGAN;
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
  return INITIAL_PELANGGAN;
}

export function getStoredPelanggan(): PelangganRecord[] {
  if (typeof window === "undefined") return INITIAL_PELANGGAN;
  try {
    const raw = localStorage.getItem(KEY_PELANGGAN);
    if (!raw) {
      localStorage.setItem(KEY_PELANGGAN, JSON.stringify(INITIAL_PELANGGAN));
      return INITIAL_PELANGGAN;
    }
    const parsed: PelangganRecord[] = JSON.parse(raw);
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
    return INITIAL_PELANGGAN;
  }
}

export function saveOrUpdatePelanggan(item: PelangganRecord): PelangganRecord[] {
  const current = getStoredPelanggan();
  const idx = current.findIndex((p) => p.id === item.id || p.kode === item.kode);
  let updated: PelangganRecord[];
  if (idx >= 0) {
    updated = [...current];
    updated[idx] = { ...updated[idx], ...item };
  } else {
    // Generate auto code if not provided
    const nextNum = current.length + 1;
    const autoKode = item.kode || `PLG-${String(nextNum).padStart(4, "0")}`;
    const newItem: PelangganRecord = {
      ...item,
      id: item.id || `plg-${Date.now()}`,
      kode: autoKode,
      transaksiSewa: item.transaksiSewa ?? 0,
      transaksiJual: item.transaksiJual ?? 0,
      dibuatPada: item.dibuatPada || new Date().toISOString().split("T")[0],
    };
    updated = [newItem, ...current];
  }
  localStorage.setItem(KEY_PELANGGAN, JSON.stringify(updated));
  window.dispatchEvent(new Event("summit_pelanggan_updated"));
  return updated;
}

export function deletePelanggan(id: string): PelangganRecord[] {
  const current = getStoredPelanggan();
  const updated = current.filter((p) => p.id !== id && p.kode !== id);
  localStorage.setItem(KEY_PELANGGAN, JSON.stringify(updated));
  window.dispatchEvent(new Event("summit_pelanggan_updated"));
  return updated;
}

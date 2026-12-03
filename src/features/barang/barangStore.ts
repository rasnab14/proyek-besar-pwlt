// components/barang/barangStore.ts
import { appendRiwayatAktivitas } from "@/features/riwayat/riwayatStore";
import { INITIAL_BARANG, INITIAL_KATEGORI, INITIAL_PAKET } from "./mockData";
import { BarangRecord, KategoriRecord, PaketRecord } from "./types";

const KEY_BARANG = "summit_data_barang";
const KEY_KATEGORI = "summit_data_kategori";
const KEY_PAKET = "summit_data_paket";

let cachedKategoriRaw: string | null | undefined = undefined;
let cachedKategoriList: KategoriRecord[] = INITIAL_KATEGORI;

let cachedBarangRaw: string | null | undefined = undefined;
let cachedBarangList: BarangRecord[] = INITIAL_BARANG;

export function subscribeBarang(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("summit_barang_updated", callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener("summit_barang_updated", callback);
    window.removeEventListener("storage", callback);
  };
}

// --- KATEGORI STORE ---
export function getStoredKategori(): KategoriRecord[] {
  if (typeof window === "undefined") return INITIAL_KATEGORI;
  try {
    const raw = localStorage.getItem(KEY_KATEGORI);
    if (!raw) {
      localStorage.setItem(KEY_KATEGORI, JSON.stringify(INITIAL_KATEGORI));
      return INITIAL_KATEGORI;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : INITIAL_KATEGORI;
  } catch {
    return INITIAL_KATEGORI;
  }
}

export function getKategoriSnapshot(): KategoriRecord[] {
  if (typeof window === "undefined") return INITIAL_KATEGORI;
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
  return INITIAL_KATEGORI;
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
  window.dispatchEvent(new Event("summit_barang_updated"));
  return updated;
}

export function deleteKategori(id: string) {
  const current = getStoredKategori();
  const updated = current.filter((k) => k.id !== id);
  localStorage.setItem(KEY_KATEGORI, JSON.stringify(updated));
  cachedKategoriRaw = localStorage.getItem(KEY_KATEGORI);
  cachedKategoriList = updated;
  window.dispatchEvent(new Event("summit_barang_updated"));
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
      window.dispatchEvent(new Event("summit_barang_updated"));
    }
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

export function restoreKategori(item: KategoriRecord, role: "admin" | "owner" = "admin"): void {
  saveOrUpdateKategori(item);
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

// --- BARANG STORE ---
export function getStoredBarang(): BarangRecord[] {
  if (typeof window === "undefined") return INITIAL_BARANG;
  try {
    const raw = localStorage.getItem(KEY_BARANG);
    if (!raw) {
      localStorage.setItem(KEY_BARANG, JSON.stringify(INITIAL_BARANG));
      return INITIAL_BARANG;
    }
    const parsed: BarangRecord[] = JSON.parse(raw);
    let hasNew = false;
    INITIAL_BARANG.forEach((initB) => {
      const existingIdx = parsed.findIndex((p) => p.id === initB.id || p.kode === initB.kode);
      if (existingIdx === -1) {
        parsed.push(initB);
        hasNew = true;
      } else {
        if (initB.variasi && parsed[existingIdx].variasi) {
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
                hasNew = true;
              }
            }
          });
        }
      }
    });
    if (hasNew) {
      localStorage.setItem(KEY_BARANG, JSON.stringify(parsed));
    }
    return parsed;
  } catch {
    return INITIAL_BARANG;
  }
}

export function getBarangSnapshot(): BarangRecord[] {
  if (typeof window === "undefined") return INITIAL_BARANG;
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
  return INITIAL_BARANG;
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
  window.dispatchEvent(new Event("summit_barang_updated"));
  return updated;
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
  window.dispatchEvent(new Event("summit_barang_updated"));
  return updated;
}

// --- PAKET STORE ---
export function getStoredPaket(): PaketRecord[] {
  if (typeof window === "undefined") return INITIAL_PAKET;
  try {
    const raw = localStorage.getItem(KEY_PAKET);
    if (!raw) {
      localStorage.setItem(KEY_PAKET, JSON.stringify(INITIAL_PAKET));
      return INITIAL_PAKET;
    }
    return JSON.parse(raw);
  } catch {
    return INITIAL_PAKET;
  }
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
  localStorage.setItem(KEY_PAKET, JSON.stringify(updated));
  window.dispatchEvent(new Event("summit_barang_updated"));
  return updated;
}

export function toggleStatusPaket(id: string) {
  const current = getStoredPaket();
  const updated = current.map((p) => {
    if (p.id === id) {
      return {
        ...p,
        status: p.status === "aktif" ? ("nonaktif" as const) : ("aktif" as const),
      };
    }
    return p;
  });
  localStorage.setItem(KEY_PAKET, JSON.stringify(updated));
  window.dispatchEvent(new Event("summit_barang_updated"));
  return updated;
}

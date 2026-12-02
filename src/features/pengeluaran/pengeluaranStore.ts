// src/features/pengeluaran/pengeluaranStore.ts
import {
  KategoriPengeluaran,
  MetodeBayarBiaya,
  PengeluaranRecord,
  RiwayatPerubahanPengeluaran,
} from "./types";
import {
  INITIAL_KATEGORI_PENGELUARAN,
  INITIAL_PENGELUARAN,
} from "./mockData";

const KEY_PENGELUARAN = "summit_data_pengeluaran";
const KEY_KATEGORI_PENGELUARAN = "summit_kategori_pengeluaran";

const EVENT_PENGELUARAN = "summit_pengeluaran_updated";
const EVENT_KATEGORI = "summit_kategori_pengeluaran_updated";

let cachedPengeluaranRaw: string | null | undefined = undefined;
let cachedPengeluaranList: PengeluaranRecord[] = INITIAL_PENGELUARAN;

let cachedKategoriRaw: string | null | undefined = undefined;
let cachedKategoriList: KategoriPengeluaran[] = INITIAL_KATEGORI_PENGELUARAN;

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

// ─── Store Pengeluaran ───

export function getStoredPengeluaran(): PengeluaranRecord[] {
  if (typeof window === "undefined") return INITIAL_PENGELUARAN;
  try {
    const raw = localStorage.getItem(KEY_PENGELUARAN);
    if (!raw) {
      localStorage.setItem(KEY_PENGELUARAN, JSON.stringify(INITIAL_PENGELUARAN));
      return INITIAL_PENGELUARAN;
    }
    const parsed: PengeluaranRecord[] = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : INITIAL_PENGELUARAN;
  } catch {
    return INITIAL_PENGELUARAN;
  }
}

export function subscribePengeluaran(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(EVENT_PENGELUARAN, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(EVENT_PENGELUARAN, callback);
    window.removeEventListener("storage", callback);
  };
}

export function getPengeluaranSnapshot(): PengeluaranRecord[] {
  if (typeof window === "undefined") return INITIAL_PENGELUARAN;
  try {
    const raw = localStorage.getItem(KEY_PENGELUARAN);
    if (cachedPengeluaranRaw !== undefined && raw === cachedPengeluaranRaw) {
      return cachedPengeluaranList;
    }
    const resolved = getStoredPengeluaran();
    cachedPengeluaranRaw = localStorage.getItem(KEY_PENGELUARAN);
    cachedPengeluaranList = resolved;
    return cachedPengeluaranList;
  } catch {
    return cachedPengeluaranList;
  }
}

export function getPengeluaranServerSnapshot(): PengeluaranRecord[] {
  return INITIAL_PENGELUARAN;
}

function commitPengeluaran(updated: PengeluaranRecord[]): PengeluaranRecord[] {
  localStorage.setItem(KEY_PENGELUARAN, JSON.stringify(updated));
  cachedPengeluaranRaw = localStorage.getItem(KEY_PENGELUARAN);
  cachedPengeluaranList = updated;
  window.dispatchEvent(new Event(EVENT_PENGELUARAN));
  return updated;
}

export function saveOrUpdatePengeluaran(
  payload: Omit<PengeluaranRecord, "id" | "riwayat"> & { id?: string },
  role: "admin" | "owner"
): { record: PengeluaranRecord; list: PengeluaranRecord[] } {
  const current = getStoredPengeluaran();
  const oleh = actorLabel(role);
  const waktu = formatWaktuSekarang();
  const idx = payload.id ? current.findIndex((p) => p.id === payload.id) : -1;

  if (idx >= 0) {
    const prev = current[idx];
    const perubahan: string[] = [];
    if (prev.keterangan !== payload.keterangan) {
      perubahan.push(`Keterangan "${prev.keterangan}" → "${payload.keterangan}"`);
    }
    if (prev.kategoriNama !== payload.kategoriNama) {
      perubahan.push(`Kategori ${prev.kategoriNama} → ${payload.kategoriNama}`);
    }
    if (prev.nominal !== payload.nominal) {
      perubahan.push(
        `Nominal Rp ${prev.nominal.toLocaleString("id-ID")} → Rp ${payload.nominal.toLocaleString("id-ID")}`
      );
    }
    if (prev.statusBayar !== payload.statusBayar) {
      perubahan.push(
        payload.statusBayar === "sudah_dibayar"
          ? "Status diubah menjadi Dibayar"
          : "Status diubah menjadi Belum dibayar"
      );
    }
    if (prev.tanggal !== payload.tanggal) {
      perubahan.push(`Tanggal ${prev.tanggal} → ${payload.tanggal}`);
    }

    const log: RiwayatPerubahanPengeluaran = {
      id: `rwy-${Date.now()}`,
      waktu,
      aksi: perubahan.length > 0 ? perubahan.join("; ") : "Data diperbarui",
      oleh,
    };

    const nextRecord: PengeluaranRecord = {
      ...prev,
      ...payload,
      id: prev.id,
      riwayat: [log, ...(prev.riwayat || [])],
    };

    const updated = [...current];
    updated[idx] = nextRecord;
    return { record: nextRecord, list: commitPengeluaran(updated) };
  }

  const newRecord: PengeluaranRecord = {
    ...payload,
    id: payload.id || `pgl-${Date.now()}`,
    riwayat: [
      {
        id: `rwy-${Date.now()}`,
        waktu,
        aksi: `Dicatat (${payload.statusBayar === "sudah_dibayar" ? "Sudah dibayar" : "Belum dibayar"})`,
        oleh,
      },
    ],
  };

  const updated = [newRecord, ...current].sort((a, b) => b.tanggal.localeCompare(a.tanggal));
  return { record: newRecord, list: commitPengeluaran(updated) };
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
  const nextStatus = prev.statusBayar === "sudah_dibayar" ? "belum_dibayar" : "sudah_dibayar";
  const today = new Date().toISOString().split("T")[0];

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
    metode: nextStatus === "sudah_dibayar" ? prev.metode || defaultMetode : prev.metode,
    tglBayar: nextStatus === "sudah_dibayar" ? prev.tglBayar || today : undefined,
    riwayat: [log, ...(prev.riwayat || [])],
  };

  return commitPengeluaran(updated);
}

export function deletePengeluaran(id: string): {
  deleted: PengeluaranRecord | null;
  list: PengeluaranRecord[];
} {
  const current = getStoredPengeluaran();
  const target = current.find((p) => p.id === id) || null;
  if (!target) return { deleted: null, list: current };
  const updated = current.filter((p) => p.id !== id);
  return { deleted: target, list: commitPengeluaran(updated) };
}

export function restorePengeluaran(record: PengeluaranRecord): PengeluaranRecord[] {
  const current = getStoredPengeluaran();
  if (current.some((p) => p.id === record.id)) return current;
  const updated = [record, ...current].sort((a, b) => b.tanggal.localeCompare(a.tanggal));
  return commitPengeluaran(updated);
}

// ─── Store Kategori Pengeluaran ───

export function getStoredKategoriPengeluaran(): KategoriPengeluaran[] {
  if (typeof window === "undefined") return INITIAL_KATEGORI_PENGELUARAN;
  try {
    const raw = localStorage.getItem(KEY_KATEGORI_PENGELUARAN);
    if (!raw) {
      localStorage.setItem(
        KEY_KATEGORI_PENGELUARAN,
        JSON.stringify(INITIAL_KATEGORI_PENGELUARAN)
      );
      return INITIAL_KATEGORI_PENGELUARAN;
    }
    const parsed: KategoriPengeluaran[] = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : INITIAL_KATEGORI_PENGELUARAN;
  } catch {
    return INITIAL_KATEGORI_PENGELUARAN;
  }
}

export function subscribeKategoriPengeluaran(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(EVENT_KATEGORI, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(EVENT_KATEGORI, callback);
    window.removeEventListener("storage", callback);
  };
}

export function getKategoriPengeluaranSnapshot(): KategoriPengeluaran[] {
  if (typeof window === "undefined") return INITIAL_KATEGORI_PENGELUARAN;
  try {
    const raw = localStorage.getItem(KEY_KATEGORI_PENGELUARAN);
    if (cachedKategoriRaw !== undefined && raw === cachedKategoriRaw) {
      return cachedKategoriList;
    }
    const resolved = getStoredKategoriPengeluaran();
    cachedKategoriRaw = localStorage.getItem(KEY_KATEGORI_PENGELUARAN);
    cachedKategoriList = resolved;
    return cachedKategoriList;
  } catch {
    return cachedKategoriList;
  }
}

export function getKategoriPengeluaranServerSnapshot(): KategoriPengeluaran[] {
  return INITIAL_KATEGORI_PENGELUARAN;
}

function commitKategori(updated: KategoriPengeluaran[]): KategoriPengeluaran[] {
  localStorage.setItem(KEY_KATEGORI_PENGELUARAN, JSON.stringify(updated));
  cachedKategoriRaw = localStorage.getItem(KEY_KATEGORI_PENGELUARAN);
  cachedKategoriList = updated;
  window.dispatchEvent(new Event(EVENT_KATEGORI));
  return updated;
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
  return { ok: true, list: commitKategori([...current, next]) };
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

  // Sinkronkan nama kategori pada item pengeluaran yang memakai id ini
  const pengeluaran = getStoredPengeluaran();
  const hasRef = pengeluaran.some((p) => p.kategoriId === id);
  if (hasRef) {
    commitPengeluaran(
      pengeluaran.map((p) => (p.kategoriId === id ? { ...p, kategoriNama: trimmed } : p))
    );
  }
  return { ok: true };
}

export function toggleAktifKategoriPengeluaran(id: string): KategoriPengeluaran[] {
  const current = getStoredKategoriPengeluaran();
  const updated = current.map((k) => (k.id === id ? { ...k, aktif: !k.aktif } : k));
  return commitKategori(updated);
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
  return { ok: true, deleted: target };
}

export function restoreKategoriPengeluaran(item: KategoriPengeluaran): KategoriPengeluaran[] {
  const current = getStoredKategoriPengeluaran();
  if (current.some((k) => k.id === item.id)) return current;
  return commitKategori([...current, item]);
}

// src/features/riwayat/riwayatStore.ts
// Audit log append-only: catatan riwayat aktivitas tidak boleh diubah atau dihapus (KF M.14)
import { RiwayatAktivitasRecord } from "./types";
import { INITIAL_RIWAYAT_AKTIVITAS } from "./mockData";

const KEY_RIWAYAT = "summit_riwayat_aktivitas";
const EVENT_RIWAYAT = "summit_riwayat_updated";

let cachedRaw: string | null | undefined = undefined;
let cachedList: RiwayatAktivitasRecord[] = INITIAL_RIWAYAT_AKTIVITAS;

export function getStoredRiwayat(): RiwayatAktivitasRecord[] {
  if (typeof window === "undefined") return INITIAL_RIWAYAT_AKTIVITAS;
  try {
    const raw = localStorage.getItem(KEY_RIWAYAT);
    if (!raw) {
      localStorage.setItem(KEY_RIWAYAT, JSON.stringify(INITIAL_RIWAYAT_AKTIVITAS));
      return INITIAL_RIWAYAT_AKTIVITAS;
    }
    const parsed: RiwayatAktivitasRecord[] = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : INITIAL_RIWAYAT_AKTIVITAS;
  } catch {
    return INITIAL_RIWAYAT_AKTIVITAS;
  }
}

export function subscribeRiwayat(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(EVENT_RIWAYAT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(EVENT_RIWAYAT, callback);
    window.removeEventListener("storage", callback);
  };
}

export function getRiwayatSnapshot(): RiwayatAktivitasRecord[] {
  if (typeof window === "undefined") return INITIAL_RIWAYAT_AKTIVITAS;
  try {
    const raw = localStorage.getItem(KEY_RIWAYAT);
    if (cachedRaw !== undefined && raw === cachedRaw) {
      return cachedList;
    }
    const resolved = getStoredRiwayat();
    cachedRaw = localStorage.getItem(KEY_RIWAYAT);
    cachedList = resolved;
    return cachedList;
  } catch {
    return cachedList;
  }
}

export function getRiwayatServerSnapshot(): RiwayatAktivitasRecord[] {
  return INITIAL_RIWAYAT_AKTIVITAS;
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
  const updated = [next, ...current];
  localStorage.setItem(KEY_RIWAYAT, JSON.stringify(updated));
  cachedRaw = localStorage.getItem(KEY_RIWAYAT);
  cachedList = updated;
  window.dispatchEvent(new Event(EVENT_RIWAYAT));
  return updated;
}

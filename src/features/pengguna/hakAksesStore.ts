// src/features/pengguna/hakAksesStore.ts
import { appendRiwayatAktivitas } from "@/features/riwayat/riwayatStore";
import { PerubahanField } from "@/features/riwayat/types";
import { DEFAULT_MATRIKS_ADMIN, MATRIKS_AKSES_ROWS } from "./mockData";
import { MatriksAksesAdminMap } from "./types";

const KEY_MATRIKS = "summit_matriks_hak_akses";
const EVENT_MATRIKS = "summit_matriks_updated";

let cachedRaw: string | null | undefined = undefined;
let cachedMap: MatriksAksesAdminMap = DEFAULT_MATRIKS_ADMIN;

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

export function getStoredMatriksAkses(): MatriksAksesAdminMap {
  if (typeof window === "undefined") return DEFAULT_MATRIKS_ADMIN;
  try {
    const raw = localStorage.getItem(KEY_MATRIKS);
    if (!raw) {
      localStorage.setItem(KEY_MATRIKS, JSON.stringify(DEFAULT_MATRIKS_ADMIN));
      return DEFAULT_MATRIKS_ADMIN;
    }
    const parsed = JSON.parse(raw) as Partial<MatriksAksesAdminMap>;
    return sanitizeMatriks(parsed);
  } catch {
    return DEFAULT_MATRIKS_ADMIN;
  }
}

export function subscribeMatriksAkses(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(EVENT_MATRIKS, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(EVENT_MATRIKS, callback);
    window.removeEventListener("storage", callback);
  };
}

export function getMatriksAksesSnapshot(): MatriksAksesAdminMap {
  if (typeof window === "undefined") return DEFAULT_MATRIKS_ADMIN;
  try {
    const raw = localStorage.getItem(KEY_MATRIKS);
    if (cachedRaw !== undefined && raw === cachedRaw) {
      return cachedMap;
    }
    const resolved = getStoredMatriksAkses();
    cachedRaw = localStorage.getItem(KEY_MATRIKS);
    cachedMap = resolved;
    return cachedMap;
  } catch {
    return cachedMap;
  }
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

  if (typeof window !== "undefined") {
    localStorage.setItem(KEY_MATRIKS, JSON.stringify(sanitized));
    cachedRaw = localStorage.getItem(KEY_MATRIKS);
    cachedMap = sanitized;
    window.dispatchEvent(new Event(EVENT_MATRIKS));
  }

  appendRiwayatAktivitas({
    penggunaNama: "Pemilik Toko",
    penggunaPeran: "owner",
    jenis: "ubah",
    entitas: "pengguna",
    entitasLabel: "Hak Akses",
    dataTerkaitKode: "MATRIKS-PERAN",
    keterangan: `Memperbarui matriks hak akses peran Admin (${changes.length} perubahan).`,
    perubahan: changes,
  });

  return { ok: true, changedCount: changes.length };
}

export function resetMatriksAksesDefault(): { ok: true; changedCount: number } {
  return saveMatriksAksesAdmin(DEFAULT_MATRIKS_ADMIN);
}

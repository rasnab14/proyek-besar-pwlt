// src/features/pengguna/penggunaStore.ts
import { isSupabaseConfigured } from "@/lib/supabase/browser";
import { registerCacheResetter } from "@/lib/cache-reset";
import { appendRiwayatAktivitas } from "@/features/riwayat/riwayatStore";
import { PerubahanField } from "@/features/riwayat/types";
import { INITIAL_PENGGUNA, IZIN_KHUSUS_MAP } from "./mockData";
import { IzinKhususKode, PenggunaRecord, RiwayatPenggunaItem, StatusAkun } from "./types";
import {
  fetchAllPenggunaFromSupabase,
  syncCreateAdminViaApi,
  syncResetPasswordViaApi,
  syncUpdateIzinKhususInSupabase,
  syncUpdatePenggunaInSupabase,
} from "./penggunaSupabase";

const KEY_PENGGUNA = "summit_data_pengguna";
const EVENT_PENGGUNA = "summit_pengguna_updated";

const EMPTY_PENGGUNA: PenggunaRecord[] = [];

const PENGGUNA_TTL_MS = 60_000;

let penggunaHydrated = false;
let lastHydratedAt = 0;
let penggunaHydrationPromise: Promise<boolean> | null = null;
let cacheWarmed = false;
let cachedList: PenggunaRecord[] = isSupabaseConfigured()
  ? EMPTY_PENGGUNA
  : INITIAL_PENGGUNA;

function warmPenggunaFromLocalStorage(): void {
  if (cacheWarmed || typeof window === "undefined") return;
  cacheWarmed = true;
  try {
    const raw = localStorage.getItem(KEY_PENGGUNA);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        cachedList = parsed;
        return;
      }
    }
    if (!isSupabaseConfigured()) {
      localStorage.setItem(KEY_PENGGUNA, JSON.stringify(INITIAL_PENGGUNA));
      cachedList = INITIAL_PENGGUNA;
    }
  } catch {
    // Gunakan cache memori
  }
}

registerCacheResetter(() => {
  penggunaHydrated = false;
  lastHydratedAt = 0;
  penggunaHydrationPromise = null;
  cacheWarmed = false;
  cachedList = isSupabaseConfigured() ? EMPTY_PENGGUNA : INITIAL_PENGGUNA;
  if (typeof window !== "undefined") {
    try {
      localStorage.removeItem(KEY_PENGGUNA);
    } catch {
      // ignore
    }
  }
});

function formatWaktuSingkat(): string {
  const now = new Date();
  const bulan = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  const d = now.getDate();
  const m = bulan[now.getMonth()];
  const y = now.getFullYear();
  const jam = String(now.getHours()).padStart(2, "0");
  const mnt = String(now.getMinutes()).padStart(2, "0");
  return `${d} ${m} ${y}, ${jam}.${mnt}`;
}

function formatTanggalSingkat(): string {
  const now = new Date();
  const bulan = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  return `${now.getDate()} ${bulan[now.getMonth()]} ${now.getFullYear()}`;
}

function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

function isValidUsername(username: string): boolean {
  return /^[a-z0-9._-]{3,32}$/.test(username);
}

function persistPengguna(nextList: PenggunaRecord[]): void {
  cachedList = nextList;
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(KEY_PENGGUNA, JSON.stringify(nextList));
  } catch {
    // Abaikan quota storage error
  }
  window.dispatchEvent(new Event(EVENT_PENGGUNA));
}

export function hasPenggunaHydrated(): boolean {
  return penggunaHydrated;
}

export async function ensurePenggunaHydrated(force = false): Promise<boolean> {
  if (typeof window === "undefined") return false;

  if (!isSupabaseConfigured()) {
    penggunaHydrated = true;
    return false;
  }

  if (!force && penggunaHydrated && Date.now() - lastHydratedAt < PENGGUNA_TTL_MS) {
    return true;
  }
  if (!force && penggunaHydrationPromise) return penggunaHydrationPromise;

  penggunaHydrationPromise = (async () => {
    try {
      const rows = await fetchAllPenggunaFromSupabase();
      if (!rows) return false;
      penggunaHydrated = true;
      lastHydratedAt = Date.now();
      persistPengguna(rows);
      return true;
    } catch (err) {
      console.error("[penggunaStore] Gagal menyinkronkan pengguna dari Supabase:", err);
      return false;
    } finally {
      penggunaHydrationPromise = null;
    }
  })();

  return penggunaHydrationPromise;
}

export function getStoredPengguna(): PenggunaRecord[] {
  if (typeof window === "undefined") {
    return isSupabaseConfigured() ? EMPTY_PENGGUNA : INITIAL_PENGGUNA;
  }

  warmPenggunaFromLocalStorage();

  if (isSupabaseConfigured()) {
    if (!penggunaHydrated || Date.now() - lastHydratedAt >= PENGGUNA_TTL_MS) {
      void ensurePenggunaHydrated();
    }
    return cachedList;
  }

  return cachedList.length > 0 ? cachedList : INITIAL_PENGGUNA;
}

export function subscribePengguna(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  if (!penggunaHydrated) {
    void ensurePenggunaHydrated();
  }
  window.addEventListener(EVENT_PENGGUNA, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(EVENT_PENGGUNA, callback);
    window.removeEventListener("storage", callback);
  };
}

export function getPenggunaSnapshot(): PenggunaRecord[] {
  return cachedList;
}

export function getPenggunaServerSnapshot(): PenggunaRecord[] {
  return isSupabaseConfigured() ? EMPTY_PENGGUNA : INITIAL_PENGGUNA;
}

export type PenggunaMutationResult =
  | { ok: true; record: PenggunaRecord }
  | { ok: false; error: string };

export function createAdminAccount(input: {
  namaLengkap: string;
  username: string;
  email?: string;
  telepon?: string;
  password: string;
  wajibGantiPassword: boolean;
  izinKhusus?: IzinKhususKode[];
}): PenggunaMutationResult {
  const nama = input.namaLengkap.trim();
  const username = normalizeUsername(input.username);
  const email = (input.email || "").trim();
  const telepon = (input.telepon || "").trim();

  if (!nama) {
    return { ok: false, error: "Nama lengkap wajib diisi." };
  }
  if (!isValidUsername(username)) {
    return {
      ok: false,
      error: "Nama pengguna harus 3–32 karakter huruf kecil, angka, titik, garis bawah, atau tanda hubung tanpa spasi.",
    };
  }
  if (input.password.length < 8) {
    return { ok: false, error: "Password awal minimal 8 karakter." };
  }

  const list = getStoredPengguna();
  const duplicate = list.some((item) => item.username.toLowerCase() === username);
  if (duplicate) {
    return { ok: false, error: `Nama pengguna "${username}" sudah digunakan.` };
  }

  const izin = Array.from(new Set(input.izinKhusus || []));
  const waktu = formatWaktuSingkat();
  const tanggal = formatTanggalSingkat();
  const riwayatAwal: RiwayatPenggunaItem[] = [
    {
      id: `rp-${Date.now()}`,
      waktu,
      aksi:
        izin.length > 0
          ? `Akun Admin dibuat dengan hak akses khusus: ${izin.map((k) => IZIN_KHUSUS_MAP[k]?.nama || k).join(", ")}.`
          : "Akun Admin dibuat oleh Pemilik Toko.",
      oleh: "Pemilik Toko",
    },
  ];

  const newRecord: PenggunaRecord = {
    id: `usr-admin-${Date.now()}`,
    namaLengkap: nama,
    username,
    email,
    telepon,
    peran: "admin",
    status: "aktif",
    izinKhusus: izin,
    perluGantiPassword: input.wajibGantiPassword,
    terakhirLogin: "Belum pernah masuk",
    dibuatPada: tanggal,
    diubahPada: tanggal,
    riwayat: riwayatAwal,
  };

  persistPengguna([...list, newRecord]);

  appendRiwayatAktivitas({
    penggunaNama: "Pemilik Toko",
    penggunaPeran: "owner",
    jenis: "tambah",
    entitas: "pengguna",
    entitasLabel: "Pengguna",
    dataTerkaitKode: `@${username}`,
    keterangan: `Membuat akun Admin baru untuk ${nama} (@${username}).`,
    perubahan: [
      { field: "Nama lengkap", sebelum: "—", sesudah: nama },
      { field: "Peran", sebelum: "—", sesudah: "Admin" },
      ...(izin.length > 0
        ? [
            {
              field: "Hak akses khusus",
              sebelum: "—",
              sesudah: izin.map((k) => IZIN_KHUSUS_MAP[k]?.nama || k).join(", "),
            },
          ]
        : []),
    ],
  });

  return { ok: true, record: newRecord };
}

export async function createAdminAccountAsync(input: {
  namaLengkap: string;
  username: string;
  email?: string;
  telepon?: string;
  password: string;
  wajibGantiPassword: boolean;
  izinKhusus?: IzinKhususKode[];
}): Promise<PenggunaMutationResult> {
  if (!isSupabaseConfigured()) {
    return createAdminAccount(input);
  }

  const res = await syncCreateAdminViaApi(input);
  if (!res.ok) {
    return { ok: false, error: res.error };
  }

  await ensurePenggunaHydrated(true);
  const uname = normalizeUsername(input.username);
  const found =
    getStoredPengguna().find((u) => u.username.toLowerCase() === uname) || {
      id: `usr-${Date.now()}`,
      namaLengkap: input.namaLengkap.trim(),
      username: uname,
      email: input.email?.trim() || `${uname}@summit.local`,
      telepon: input.telepon?.trim() || "",
      peran: "admin",
      status: "aktif",
      izinKhusus: input.izinKhusus || [],
      perluGantiPassword: input.wajibGantiPassword,
      terakhirLogin: "Belum pernah masuk",
      dibuatPada: formatTanggalSingkat(),
      diubahPada: formatTanggalSingkat(),
      riwayat: [],
    };
  return { ok: true, record: found };
}

export function updatePenggunaAccount(
  id: string,
  patch: {
    namaLengkap: string;
    username: string;
    email?: string;
    telepon?: string;
    status: StatusAkun;
  }
): PenggunaMutationResult {
  const list = getStoredPengguna();
  const existing = list.find((u) => u.id === id);
  if (!existing) {
    return { ok: false, error: "Akun pengguna tidak ditemukan." };
  }

  const nama = patch.namaLengkap.trim();
  const username = normalizeUsername(patch.username);
  const email = (patch.email || "").trim();
  const telepon = (patch.telepon || "").trim();

  if (!nama) {
    return { ok: false, error: "Nama lengkap wajib diisi." };
  }
  if (!isValidUsername(username)) {
    return {
      ok: false,
      error: "Nama pengguna harus 3–32 karakter huruf kecil, angka, titik, garis bawah, atau tanda hubung tanpa spasi.",
    };
  }

  const duplicate = list.some((item) => item.id !== id && item.username.toLowerCase() === username);
  if (duplicate) {
    return { ok: false, error: `Nama pengguna "${username}" sudah digunakan akun lain.` };
  }

  if (existing.isPrimaryOwner && patch.status === "nonaktif") {
    return {
      ok: false,
      error: "Akun Owner utama tidak dapat dinonaktifkan agar akses pengelolaan sistem tetap terjaga.",
    };
  }

  const changes: PerubahanField[] = [];
  if (existing.namaLengkap !== nama) {
    changes.push({ field: "Nama lengkap", sebelum: existing.namaLengkap, sesudah: nama });
  }
  if (existing.username !== username) {
    changes.push({ field: "Nama pengguna", sebelum: `@${existing.username}`, sesudah: `@${username}` });
  }
  if (existing.email !== email) {
    changes.push({ field: "Email", sebelum: existing.email || "—", sesudah: email || "—" });
  }
  if (existing.telepon !== telepon) {
    changes.push({ field: "No. WhatsApp", sebelum: existing.telepon || "—", sesudah: telepon || "—" });
  }
  if (existing.status !== patch.status) {
    changes.push({
      field: "Status akun",
      sebelum: existing.status === "aktif" ? "Aktif" : "Nonaktif",
      sesudah: patch.status === "aktif" ? "Aktif" : "Nonaktif",
    });
  }

  if (changes.length === 0) {
    return { ok: true, record: existing };
  }

  const waktu = formatWaktuSingkat();
  const tanggal = formatTanggalSingkat();
  const summaryAksi = changes.map((c) => `${c.field}: ${c.sebelum} -> ${c.sesudah}`).join("; ");

  const updatedRecord: PenggunaRecord = {
    ...existing,
    namaLengkap: nama,
    username,
    email,
    telepon,
    status: patch.status,
    diubahPada: tanggal,
    riwayat: [
      {
        id: `rp-${Date.now()}`,
        waktu,
        aksi: summaryAksi,
        oleh: "Pemilik Toko",
      },
      ...existing.riwayat,
    ],
  };

  persistPengguna(list.map((item) => (item.id === id ? updatedRecord : item)));

  if (!isSupabaseConfigured()) {
    const statusOnlyChanged =
      changes.length === 1 && changes[0].field === "Status akun";
    appendRiwayatAktivitas({
      penggunaNama: "Pemilik Toko",
      penggunaPeran: "owner",
      jenis: statusOnlyChanged ? "ubah_status" : "ubah",
      entitas: "pengguna",
      entitasLabel: "Pengguna",
      dataTerkaitKode: `@${username}`,
      keterangan: statusOnlyChanged
        ? `Mengubah status akun ${nama} (@${username}) menjadi ${patch.status === "aktif" ? "Aktif" : "Nonaktif"}.`
        : `Memperbarui data akun ${nama} (@${username}).`,
      perubahan: changes,
    });
  }

  return { ok: true, record: updatedRecord };
}

export async function updatePenggunaAccountAsync(
  id: string,
  patch: {
    namaLengkap: string;
    username: string;
    email?: string;
    telepon?: string;
    status: StatusAkun;
  }
): Promise<PenggunaMutationResult> {
  if (!isSupabaseConfigured()) {
    return updatePenggunaAccount(id, patch);
  }
  const existing = getStoredPengguna().find((u) => u.id === id);
  if (!existing) {
    return { ok: false, error: "Akun pengguna tidak ditemukan." };
  }
  if (existing.isPrimaryOwner && patch.status === "nonaktif") {
    return {
      ok: false,
      error: "Akun Owner utama tidak dapat dinonaktifkan agar akses pengelolaan sistem tetap terjaga.",
    };
  }
  const res = await syncUpdatePenggunaInSupabase(id, patch);
  if (!res.ok) {
    return { ok: false, error: res.error };
  }
  await ensurePenggunaHydrated(true);
  const updated = getStoredPengguna().find((u) => u.id === id) || existing;
  return { ok: true, record: updated };
}

export function resetPasswordPengguna(
  id: string,
  tempPassword: string,
  wajibGantiPassword: boolean
): PenggunaMutationResult {
  if (tempPassword.length < 8) {
    return { ok: false, error: "Password sementara minimal 8 karakter." };
  }

  const list = getStoredPengguna();
  const existing = list.find((u) => u.id === id);
  if (!existing) {
    return { ok: false, error: "Akun pengguna tidak ditemukan." };
  }

  const waktu = formatWaktuSingkat();
  const tanggal = formatTanggalSingkat();

  const updatedRecord: PenggunaRecord = {
    ...existing,
    perluGantiPassword: wajibGantiPassword,
    diubahPada: tanggal,
    riwayat: [
      {
        id: `rp-${Date.now()}`,
        waktu,
        aksi: wajibGantiPassword
          ? "Password diatur ulang oleh Owner (wajib ganti saat login berikutnya)."
          : "Password diatur ulang oleh Owner.",
        oleh: "Pemilik Toko",
      },
      ...existing.riwayat,
    ],
  };

  persistPengguna(list.map((item) => (item.id === id ? updatedRecord : item)));

  if (!isSupabaseConfigured()) {
    appendRiwayatAktivitas({
      penggunaNama: "Pemilik Toko",
      penggunaPeran: "owner",
      jenis: "ubah",
      entitas: "pengguna",
      entitasLabel: "Pengguna",
      dataTerkaitKode: `@${existing.username}`,
      keterangan: `Mengatur ulang password akun ${existing.namaLengkap} (@${existing.username}).`,
      perubahan: [
        {
          field: "Wajib ganti password",
          sebelum: existing.perluGantiPassword ? "Ya" : "Tidak",
          sesudah: wajibGantiPassword ? "Ya" : "Tidak",
        },
      ],
    });
  }

  return { ok: true, record: updatedRecord };
}

export async function resetPasswordPenggunaAsync(
  id: string,
  tempPassword: string,
  wajibGantiPassword: boolean
): Promise<PenggunaMutationResult> {
  if (!isSupabaseConfigured()) {
    return resetPasswordPengguna(id, tempPassword, wajibGantiPassword);
  }
  const existing = getStoredPengguna().find((u) => u.id === id);
  if (!existing) {
    return { ok: false, error: "Akun pengguna tidak ditemukan." };
  }
  const res = await syncResetPasswordViaApi(id, tempPassword, wajibGantiPassword);
  if (!res.ok) {
    return { ok: false, error: res.error };
  }
  await ensurePenggunaHydrated(true);
  const updated = getStoredPengguna().find((u) => u.id === id) || existing;
  return { ok: true, record: updated };
}

export function updateIzinKhususPengguna(
  id: string,
  izinKhusus: IzinKhususKode[]
): PenggunaMutationResult {
  const list = getStoredPengguna();
  const existing = list.find((u) => u.id === id);
  if (!existing) {
    return { ok: false, error: "Akun pengguna tidak ditemukan." };
  }
  if (existing.peran === "owner") {
    return { ok: false, error: "Akun Owner sudah memiliki seluruh hak akses." };
  }
  if (existing.status === "nonaktif") {
    return { ok: false, error: "Aktifkan akun terlebih dahulu sebelum mengubah hak akses khusus." };
  }

  const nextIzin = Array.from(new Set(izinKhusus));
  const prevLabels =
    existing.izinKhusus.length > 0
      ? existing.izinKhusus.map((k) => IZIN_KHUSUS_MAP[k]?.nama || k).join(", ")
      : "Standar Admin (tanpa akses khusus)";
  const nextLabels =
    nextIzin.length > 0
      ? nextIzin.map((k) => IZIN_KHUSUS_MAP[k]?.nama || k).join(", ")
      : "Standar Admin (tanpa akses khusus)";

  if (prevLabels === nextLabels) {
    return { ok: true, record: existing };
  }

  const waktu = formatWaktuSingkat();
  const tanggal = formatTanggalSingkat();

  const updatedRecord: PenggunaRecord = {
    ...existing,
    izinKhusus: nextIzin,
    diubahPada: tanggal,
    riwayat: [
      {
        id: `rp-${Date.now()}`,
        waktu,
        aksi: `Hak akses khusus diperbarui: ${nextLabels}.`,
        oleh: "Pemilik Toko",
      },
      ...existing.riwayat,
    ],
  };

  persistPengguna(list.map((item) => (item.id === id ? updatedRecord : item)));

  if (!isSupabaseConfigured()) {
    appendRiwayatAktivitas({
      penggunaNama: "Pemilik Toko",
      penggunaPeran: "owner",
      jenis: "ubah",
      entitas: "pengguna",
      entitasLabel: "Pengguna",
      dataTerkaitKode: `@${existing.username}`,
      keterangan: `Mengatur hak akses khusus untuk ${existing.namaLengkap} (@${existing.username}).`,
      perubahan: [
        {
          field: "Hak akses khusus",
          sebelum: prevLabels,
          sesudah: nextLabels,
        },
      ],
    });
  }

  return { ok: true, record: updatedRecord };
}

export async function updateIzinKhususPenggunaAsync(
  id: string,
  izinKhusus: IzinKhususKode[]
): Promise<PenggunaMutationResult> {
  if (!isSupabaseConfigured()) {
    return updateIzinKhususPengguna(id, izinKhusus);
  }
  const existing = getStoredPengguna().find((u) => u.id === id);
  if (!existing) {
    return { ok: false, error: "Akun pengguna tidak ditemukan." };
  }
  if (existing.peran === "owner") {
    return { ok: false, error: "Akun Owner sudah memiliki seluruh hak akses." };
  }
  if (existing.status === "nonaktif") {
    return { ok: false, error: "Aktifkan akun terlebih dahulu sebelum mengubah hak akses khusus." };
  }

  const res = await syncUpdateIzinKhususInSupabase(id, izinKhusus);
  if (!res.ok) {
    return { ok: false, error: res.error };
  }
  await ensurePenggunaHydrated(true);
  const updated = getStoredPengguna().find((u) => u.id === id) || existing;
  return { ok: true, record: updated };
}

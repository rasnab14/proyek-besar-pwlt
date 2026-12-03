// src/features/pengguna/penggunaStore.ts
import { appendRiwayatAktivitas } from "@/features/riwayat/riwayatStore";
import { PerubahanField } from "@/features/riwayat/types";
import { INITIAL_PENGGUNA, IZIN_KHUSUS_MAP } from "./mockData";
import { IzinKhususKode, PenggunaRecord, RiwayatPenggunaItem, StatusAkun } from "./types";

const KEY_PENGGUNA = "summit_data_pengguna";
const EVENT_PENGGUNA = "summit_pengguna_updated";

let cachedRaw: string | null | undefined = undefined;
let cachedList: PenggunaRecord[] = INITIAL_PENGGUNA;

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
  if (typeof window === "undefined") return;
  localStorage.setItem(KEY_PENGGUNA, JSON.stringify(nextList));
  cachedRaw = localStorage.getItem(KEY_PENGGUNA);
  cachedList = nextList;
  window.dispatchEvent(new Event(EVENT_PENGGUNA));
}

export function getStoredPengguna(): PenggunaRecord[] {
  if (typeof window === "undefined") return INITIAL_PENGGUNA;
  try {
    const raw = localStorage.getItem(KEY_PENGGUNA);
    if (!raw) {
      localStorage.setItem(KEY_PENGGUNA, JSON.stringify(INITIAL_PENGGUNA));
      return INITIAL_PENGGUNA;
    }
    const parsed: PenggunaRecord[] = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : INITIAL_PENGGUNA;
  } catch {
    return INITIAL_PENGGUNA;
  }
}

export function subscribePengguna(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(EVENT_PENGGUNA, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(EVENT_PENGGUNA, callback);
    window.removeEventListener("storage", callback);
  };
}

export function getPenggunaSnapshot(): PenggunaRecord[] {
  if (typeof window === "undefined") return INITIAL_PENGGUNA;
  try {
    const raw = localStorage.getItem(KEY_PENGGUNA);
    if (cachedRaw !== undefined && raw === cachedRaw) {
      return cachedList;
    }
    const resolved = getStoredPengguna();
    cachedRaw = localStorage.getItem(KEY_PENGGUNA);
    cachedList = resolved;
    return cachedList;
  } catch {
    return cachedList;
  }
}

export function getPenggunaServerSnapshot(): PenggunaRecord[] {
  return INITIAL_PENGGUNA;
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

  return { ok: true, record: updatedRecord };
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

  return { ok: true, record: updatedRecord };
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

  return { ok: true, record: updatedRecord };
}

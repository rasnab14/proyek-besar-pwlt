import {
  createClient,
  getBrowserSessionUser,
  getCachedStaffDirectory,
  isSupabaseConfigured,
} from "@/lib/supabase/browser";
import { resolveCurrentStaffActor } from "@/features/pengeluaran/pengeluaranSupabase";
import type {
  EntitasAktivitas,
  JenisAktivitas,
  PerubahanField,
  RiwayatAktivitasRecord,
} from "./types";

interface DbRiwayatRow {
  id: number;
  pengguna_id: number | null;
  jenis: string;
  entitas: string;
  entitas_id: string | null;
  data_sebelum: Record<string, unknown> | null;
  data_sesudah: Record<string, unknown> | null;
  alasan: string | null;
  waktu: string;
}

interface DbPenggunaSimple {
  id: number;
  nama_lengkap: string;
  peran: string;
}

const BULAN_PENDEK = [
  "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
  "Jul", "Agu", "Sep", "Okt", "Nov", "Des",
];

const BULAN_PANJANG = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];

function formatWaktuFields(iso: string): {
  waktuDisplay: string;
  tanggalIso: string;
  waktuLengkap: string;
} {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return { waktuDisplay: iso, tanggalIso: iso.slice(0, 10), waktuLengkap: iso };
  }
  const tgl = d.getDate();
  const mIdx = d.getMonth();
  const y = d.getFullYear();
  const jam = String(d.getHours()).padStart(2, "0");
  const mnt = String(d.getMinutes()).padStart(2, "0");
  const tanggalIso = `${y}-${String(mIdx + 1).padStart(2, "0")}-${String(tgl).padStart(2, "0")}`;
  return {
    waktuDisplay: `${tgl} ${BULAN_PENDEK[mIdx]}, ${jam}.${mnt}`,
    tanggalIso,
    waktuLengkap: `${tgl} ${BULAN_PANJANG[mIdx]} ${y} · ${jam}.${mnt} WIB`,
  };
}

function mapJenis(raw: string): JenisAktivitas {
  const lower = String(raw || "").toLowerCase();
  if (lower === "batal" || lower === "pembatalan") return "pembatalan";
  if (
    lower === "tambah" ||
    lower === "ubah" ||
    lower === "ubah_status" ||
    lower === "ubah_kondisi" ||
    lower === "hapus" ||
    lower === "login" ||
    lower === "logout"
  ) {
    return lower;
  }
  return "ubah";
}

function mapEntitas(raw: string): { entitas: EntitasAktivitas; label: string } {
  const lower = String(raw || "").toLowerCase();
  switch (lower) {
    case "booking":
      return { entitas: "booking", label: "Booking" };
    case "transaksi_sewa":
      return { entitas: "transaksi_sewa", label: "Transaksi Sewa" };
    case "transaksi_jual":
      return { entitas: "transaksi_jual", label: "Transaksi Jual" };
    case "pengembalian":
      return { entitas: "pengembalian", label: "Pengembalian" };
    case "unit_barang":
    case "variasi_barang":
    case "barang":
      return { entitas: "unit_barang", label: "Unit & Stok Barang" };
    case "pengeluaran":
      return { entitas: "pengeluaran", label: "Pengeluaran" };
    case "pelanggan":
      return { entitas: "pelanggan", label: "Pelanggan" };
    case "pengguna":
      return { entitas: "pengguna", label: "Pengguna" };
    default:
      return { entitas: "autentikasi", label: "Autentikasi" };
  }
}

function extractPerubahan(
  sebelum: Record<string, unknown> | null,
  sesudah: Record<string, unknown> | null
): PerubahanField[] | undefined {
  if (!sebelum && !sesudah) return undefined;
  const keys = new Set<string>([
    ...Object.keys(sebelum || {}),
    ...Object.keys(sesudah || {}),
  ]);
  const list: PerubahanField[] = [];
  keys.forEach((k) => {
    if (k === "keterangan" || k === "kode" || k === "nama") return;
    const oldVal = sebelum?.[k];
    const newVal = sesudah?.[k];
    if (oldVal !== undefined || newVal !== undefined) {
      const oldStr = oldVal !== undefined && oldVal !== null ? String(oldVal) : "—";
      const newStr = newVal !== undefined && newVal !== null ? String(newVal) : "—";
      if (oldStr !== newStr) {
        list.push({ field: k, sebelum: oldStr, sesudah: newStr });
      }
    }
  });
  return list.length > 0 ? list : undefined;
}

export async function fetchAllRiwayatFromSupabase(): Promise<RiwayatAktivitasRecord[] | null> {
  if (!isSupabaseConfigured()) return null;
  const client = createClient();
  if (!client) return null;

  const user = await getBrowserSessionUser(client);
  if (!user) return null;

  const [riwayatRes, staffDir, stokRes, kondisiRes] = await Promise.all([
    client
      .from("riwayat_aktivitas")
      .select("*")
      .order("waktu", { ascending: false })
      .order("id", { ascending: false })
      .limit(200),
    getCachedStaffDirectory(client),
    client
      .from("riwayat_stok")
      .select("id, variasi_id, jenis, jumlah, alasan, keterangan, pengguna_id, waktu, variasi_barang(kode_variasi, spesifikasi, barang(nama))")
      .order("waktu", { ascending: false })
      .limit(60),
    client
      .from("riwayat_kondisi_unit")
      .select("id, unit_id, kondisi_lama, kondisi_baru, catatan, pengguna_id, waktu, unit_barang(kode_unit)")
      .order("waktu", { ascending: false })
      .limit(60),
  ]);

  if (riwayatRes.error) {
    throw new Error(`Gagal memuat riwayat aktivitas: ${riwayatRes.error.message}`);
  }

  const userMap = new Map<number, { nama: string; peran: "admin" | "owner" }>();
  (staffDir as DbPenggunaSimple[]).forEach((u) => {
    userMap.set(Number(u.id), {
      nama: u.nama_lengkap,
      peran: String(u.peran).toLowerCase() === "owner" ? "owner" : "admin",
    });
  });

  const rows: Array<RiwayatAktivitasRecord & { _sortTs: number }> = ((riwayatRes.data || []) as DbRiwayatRow[]).map((r) => {
    const actor = r.pengguna_id ? userMap.get(Number(r.pengguna_id)) : undefined;
    const { entitas, label } = mapEntitas(r.entitas);
    const { waktuDisplay, tanggalIso, waktuLengkap } = formatWaktuFields(r.waktu);
    const sesudah = r.data_sesudah || {};
    const sebelum = r.data_sebelum || {};
    const kode =
      String(sesudah.kode || sebelum.kode || r.entitas_id || "—");
    const keterangan =
      String(
        sesudah.keterangan ||
          sebelum.keterangan ||
          r.alasan ||
          `${label}: ${r.jenis}`
      );

    return {
      id: `act-${r.id}`,
      waktuDisplay,
      tanggalIso,
      waktuLengkap,
      penggunaNama: actor?.nama || "Admin Toko",
      penggunaPeran: actor?.peran || "admin",
      jenis: mapJenis(r.jenis),
      entitas,
      entitasLabel: label,
      dataTerkaitKode: kode,
      dataSudahDihapus: String(r.jenis).toLowerCase() === "hapus",
      keterangan,
      alasan: r.alasan || undefined,
      perubahan: extractPerubahan(r.data_sebelum, r.data_sesudah),
      _sortTs: new Date(r.waktu).getTime() || 0,
    };
  });

  const stokLogs: Array<RiwayatAktivitasRecord & { _sortTs: number }> = ((stokRes.data || []) as unknown as Array<{
    id: number;
    variasi_id: number;
    jenis: string;
    jumlah: number;
    alasan: string | null;
    keterangan: string | null;
    pengguna_id: number | null;
    waktu: string;
    variasi_barang: {
      kode_variasi: string | null;
      spesifikasi: Record<string, unknown> | null;
      barang: { nama: string } | null;
    } | null;
  }>).map((s) => {
    const actor = s.pengguna_id ? userMap.get(Number(s.pengguna_id)) : undefined;
    const { waktuDisplay, tanggalIso, waktuLengkap } = formatWaktuFields(s.waktu);
    const specVals = s.variasi_barang?.spesifikasi
      ? Object.values(s.variasi_barang.spesifikasi).filter(Boolean).join(" ")
      : "";
    const namaProduk = s.variasi_barang?.barang?.nama
      ? `${s.variasi_barang.barang.nama}${specVals ? ` (${specVals})` : ""}`
      : s.variasi_barang?.kode_variasi || `Variasi #${s.variasi_id}`;
    const deltaPrefix = s.jumlah >= 0 ? `+${s.jumlah}` : String(s.jumlah);
    return {
      id: `stk-${s.id}`,
      waktuDisplay,
      tanggalIso,
      waktuLengkap,
      penggunaNama: actor?.nama || "Admin Toko",
      penggunaPeran: actor?.peran || ("admin" as const),
      jenis: (s.jenis === "tambah" ? "tambah" : "ubah") as JenisAktivitas,
      entitas: "unit_barang" as const,
      entitasLabel: "Unit & Stok Barang",
      dataTerkaitKode: s.variasi_barang?.kode_variasi || namaProduk,
      keterangan: `${namaProduk}: Mutasi stok ${deltaPrefix} (${s.alasan || s.jenis})${s.keterangan ? ` · ${s.keterangan}` : ""}`,
      _sortTs: new Date(s.waktu).getTime() || 0,
    };
  });

  const kondisiLogs: Array<RiwayatAktivitasRecord & { _sortTs: number }> = ((kondisiRes.data || []) as unknown as Array<{
    id: number;
    unit_id: number;
    kondisi_lama: string | null;
    kondisi_baru: string;
    catatan: string | null;
    pengguna_id: number | null;
    waktu: string;
    unit_barang: { kode_unit: string } | null;
  }>).map((k) => {
    const actor = k.pengguna_id ? userMap.get(Number(k.pengguna_id)) : undefined;
    const { waktuDisplay, tanggalIso, waktuLengkap } = formatWaktuFields(k.waktu);
    const kodeUnit = k.unit_barang?.kode_unit || `UNIT-${k.unit_id}`;
    return {
      id: `knd-${k.id}`,
      waktuDisplay,
      tanggalIso,
      waktuLengkap,
      penggunaNama: actor?.nama || "Admin Toko",
      penggunaPeran: actor?.peran || ("admin" as const),
      jenis: "ubah_kondisi" as const,
      entitas: "unit_barang" as const,
      entitasLabel: "Unit & Stok Barang",
      dataTerkaitKode: kodeUnit,
      keterangan: k.catatan || `Kondisi unit ${kodeUnit} diubah`,
      perubahan: [
        {
          field: "Kondisi Unit",
          sebelum: k.kondisi_lama || "—",
          sesudah: k.kondisi_baru,
        },
      ],
      _sortTs: new Date(k.waktu).getTime() || 0,
    };
  });

  const combined: Array<RiwayatAktivitasRecord & { _sortTs: number }> = [...rows, ...stokLogs, ...kondisiLogs].sort(
    (a, b) => b._sortTs - a._sortTs
  );

  return combined.map((entry) => {
    const rest: RiwayatAktivitasRecord = {
      id: entry.id,
      waktuDisplay: entry.waktuDisplay,
      tanggalIso: entry.tanggalIso,
      waktuLengkap: entry.waktuLengkap,
      penggunaNama: entry.penggunaNama,
      penggunaPeran: entry.penggunaPeran,
      jenis: entry.jenis,
      entitas: entry.entitas,
      entitasLabel: entry.entitasLabel,
      dataTerkaitKode: entry.dataTerkaitKode,
      dataSudahDihapus: entry.dataSudahDihapus,
      keterangan: entry.keterangan,
      alasan: entry.alasan,
      perubahan: entry.perubahan,
    };
    return rest;
  });
}

export async function syncAppendRiwayatToSupabase(
  entry: Omit<RiwayatAktivitasRecord, "id" | "waktuDisplay" | "tanggalIso" | "waktuLengkap">
): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const client = createClient();
  if (!client) return;

  const actor = await resolveCurrentStaffActor(client);
  const dbJenis = entry.jenis === "pembatalan" ? "batal" : entry.jenis;
  const needsAlasan = dbJenis === "hapus" || dbJenis === "batal";

  const dataSebelum: Record<string, unknown> = {};
  const dataSesudah: Record<string, unknown> = {
    kode: entry.dataTerkaitKode,
    keterangan: entry.keterangan,
  };
  let hasSebelum = false;
  if (Array.isArray(entry.perubahan)) {
    for (const ch of entry.perubahan) {
      if (!ch.field) continue;
      if (ch.sebelum !== undefined && ch.sebelum !== "—") {
        dataSebelum[ch.field] = ch.sebelum;
        hasSebelum = true;
      }
      if (ch.sesudah !== undefined && ch.sesudah !== "—") {
        dataSesudah[ch.field] = ch.sesudah;
      }
    }
  }

  const { error } = await client.from("riwayat_aktivitas").insert({
    pengguna_id: actor.id,
    jenis: dbJenis,
    entitas: entry.entitas,
    entitas_id: entry.dataTerkaitKode !== "—" ? entry.dataTerkaitKode : null,
    data_sebelum: hasSebelum ? dataSebelum : null,
    data_sesudah: dataSesudah,
    alasan: needsAlasan ? entry.alasan || entry.keterangan || "Dicatat oleh staf" : entry.alasan || null,
  });

  if (error) {
    console.warn("[riwayatSupabase] Gagal mencatat aktivitas ke Supabase:", error.message);
  }
}

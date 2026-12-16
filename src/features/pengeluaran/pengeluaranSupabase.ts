import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/browser";
import { isNumericDbId } from "@/features/barang/barangSupabase";
import type {
  KategoriPengeluaran,
  MetodeBayarBiaya,
  PengeluaranRecord,
  RiwayatPerubahanPengeluaran,
  StatusBayarBiaya,
} from "./types";

interface DbKategoriPengeluaranRow {
  id: number;
  nama: string;
  aktif: boolean;
  dihapus_pada: string | null;
}

interface DbPengeluaranRow {
  id: number;
  keterangan: string;
  kategori_id: number;
  tanggal: string;
  nominal: number;
  metode: string | null;
  status_bayar: string;
  tgl_bayar: string | null;
  jatuh_tempo: string | null;
  lampiran_url: string | null;
  catatan: string | null;
  dibuat_oleh: number | null;
  diubah_oleh: number | null;
  dihapus_pada: string | null;
  dibuat_pada: string;
  diubah_pada: string;
}

interface DbPenggunaSimple {
  id: number;
  nama_lengkap: string;
  peran: string;
}

export interface PengeluaranHydrationPayload {
  kategori: KategoriPengeluaran[];
  pengeluaran: PengeluaranRecord[];
}

export function dbMetodeToUi(metode: string | null | undefined): MetodeBayarBiaya | undefined {
  switch (String(metode || "").toLowerCase()) {
    case "tunai":
      return "Tunai";
    case "qris":
      return "QRIS";
    case "transfer":
      return "Transfer";
    default:
      return undefined;
  }
}

export function uiMetodeToDb(metode: MetodeBayarBiaya | undefined): "tunai" | "qris" | "transfer" | null {
  switch (metode) {
    case "Tunai":
      return "tunai";
    case "QRIS":
      return "qris";
    case "Transfer":
      return "transfer";
    default:
      return null;
  }
}

function formatWaktuTimeline(iso: string | null | undefined): string {
  if (!iso) return "-";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })
    .format(parsed)
    .replace(/\./g, ":");
}

function extractFileNameFromPath(pathOrName: string | null | undefined): string | undefined {
  if (!pathOrName) return undefined;
  const trimmed = pathOrName.trim();
  if (!trimmed) return undefined;
  const clean = trimmed.split("?")[0];
  const segments = clean.split("/");
  const last = segments[segments.length - 1] || clean;
  // Hilangkan prefix timestamp jika ada (mis. 1730000000000-nota.pdf)
  return last.replace(/^\d{10,}-/, "");
}

function buildRiwayatFromDbRow(
  row: DbPengeluaranRow,
  penggunaMap: Map<number, string>
): RiwayatPerubahanPengeluaran[] {
  const creatorName =
    (row.dibuat_oleh ? penggunaMap.get(row.dibuat_oleh) : undefined) || "Staf";
  const editorName =
    (row.diubah_oleh ? penggunaMap.get(row.diubah_oleh) : undefined) || creatorName;

  const list: RiwayatPerubahanPengeluaran[] = [
    {
      id: `log-create-${row.id}`,
      waktu: formatWaktuTimeline(row.dibuat_pada),
      oleh: creatorName,
      aksi: "Pengeluaran dicatat",
    },
  ];

  if (row.diubah_pada && row.diubah_pada !== row.dibuat_pada) {
    const createdMs = new Date(row.dibuat_pada).getTime();
    const updatedMs = new Date(row.diubah_pada).getTime();
    if (!Number.isNaN(createdMs) && !Number.isNaN(updatedMs) && updatedMs - createdMs > 2000) {
      list.push({
        id: `log-update-${row.id}`,
        waktu: formatWaktuTimeline(row.diubah_pada),
        oleh: editorName,
        aksi: "Data pengeluaran diperbarui",
      });
    }
  }

  return list;
}

function mapDbPengeluaranRow(
  row: DbPengeluaranRow,
  kategoriMap: Map<number, string>,
  penggunaMap: Map<number, string>
): PengeluaranRecord {
  const statusBayar: StatusBayarBiaya =
    row.status_bayar === "belum_dibayar" ? "belum_dibayar" : "sudah_dibayar";
  const katIdNum = Number(row.kategori_id);

  return {
    id: String(row.id),
    keterangan: row.keterangan,
    kategoriId: String(katIdNum),
    kategoriNama: kategoriMap.get(katIdNum) || "Operasional",
    tanggal: String(row.tanggal),
    nominal: Number(row.nominal) || 0,
    statusBayar,
    metode: statusBayar === "sudah_dibayar" ? dbMetodeToUi(row.metode) : undefined,
    tglBayar: row.tgl_bayar || undefined,
    jatuhTempo: row.jatuh_tempo || undefined,
    catatan: row.catatan || undefined,
    lampiranNama: extractFileNameFromPath(row.lampiran_url),
    riwayat: buildRiwayatFromDbRow(row, penggunaMap),
  };
}

export async function resolveCurrentStaffActor(
  client: SupabaseClient
): Promise<{ id: number | null; nama: string }> {
  try {
    const {
      data: { user },
    } = await client.auth.getUser();
    if (!user) return { id: null, nama: "Admin Toko" };

    const { data: byUuid } = await client
      .from("pengguna")
      .select("id, nama_lengkap, peran")
      .eq("auth_user_id", user.id)
      .maybeSingle<DbPenggunaSimple>();
    if (byUuid) {
      return { id: Number(byUuid.id), nama: byUuid.nama_lengkap };
    }

    if (user.email) {
      const { data: byEmail } = await client
        .from("pengguna")
        .select("id, nama_lengkap, peran")
        .eq("email", user.email)
        .maybeSingle<DbPenggunaSimple>();
      if (byEmail) {
        return { id: Number(byEmail.id), nama: byEmail.nama_lengkap };
      }
    }

    return { id: null, nama: user.email || "Admin Toko" };
  } catch {
    return { id: null, nama: "Admin Toko" };
  }
}

export async function fetchAllPengeluaranFromSupabase(): Promise<PengeluaranHydrationPayload | null> {
  if (!isSupabaseConfigured()) return null;
  const client = createClient();
  if (!client) return null;

  const [katRes, pglRes, penggunaRes] = await Promise.all([
    client
      .from("kategori_pengeluaran")
      .select("id, nama, aktif, dihapus_pada")
      .is("dihapus_pada", null)
      .order("id", { ascending: true }),
    client
      .from("pengeluaran")
      .select(
        "id, keterangan, kategori_id, tanggal, nominal, metode, status_bayar, tgl_bayar, jatuh_tempo, lampiran_url, catatan, dibuat_oleh, diubah_oleh, dihapus_pada, dibuat_pada, diubah_pada"
      )
      .is("dihapus_pada", null)
      .order("tanggal", { ascending: false })
      .order("id", { ascending: false }),
    client.from("pengguna").select("id, nama_lengkap, peran"),
  ]);

  if (katRes.error) {
    throw new Error(`Gagal memuat kategori pengeluaran: ${katRes.error.message}`);
  }
  if (pglRes.error) {
    throw new Error(`Gagal memuat data pengeluaran: ${pglRes.error.message}`);
  }

  const katRows = (katRes.data || []) as DbKategoriPengeluaranRow[];
  const pglRows = (pglRes.data || []) as DbPengeluaranRow[];
  const userRows = ((penggunaRes.data || []) as DbPenggunaSimple[]);

  const kategoriMap = new Map<number, string>();
  const kategori: KategoriPengeluaran[] = katRows.map((k) => {
    const numId = Number(k.id);
    kategoriMap.set(numId, k.nama);
    return {
      id: String(numId),
      nama: k.nama,
      aktif: Boolean(k.aktif),
    };
  });

  const penggunaMap = new Map<number, string>();
  userRows.forEach((u) => {
    penggunaMap.set(Number(u.id), u.nama_lengkap);
  });

  const pengeluaran = pglRows.map((row) =>
    mapDbPengeluaranRow(row, kategoriMap, penggunaMap)
  );

  return { kategori, pengeluaran };
}

async function uploadLampiranPengeluaran(
  client: SupabaseClient,
  file: File
): Promise<string | null> {
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
  const objectPath = `nota/${Date.now()}-${safeName}`;
  const { error } = await client.storage
    .from("pengeluaran")
    .upload(objectPath, file, { upsert: true, contentType: file.type || undefined });
  if (error) {
    throw new Error(`Gagal mengunggah lampiran: ${error.message}`);
  }
  return objectPath;
}

export async function syncSavePengeluaranToSupabase(
  payload: {
    id?: string;
    keterangan: string;
    kategoriId: string;
    kategoriNama: string;
    tanggal: string;
    nominal: number;
    statusBayar: StatusBayarBiaya;
    metode?: MetodeBayarBiaya;
    tglBayar?: string;
    jatuhTempo?: string;
    catatan?: string;
    lampiranNama?: string;
    lampiranFile?: File | null;
    clearLampiran?: boolean;
  }
): Promise<PengeluaranRecord> {
  const client = createClient();
  if (!client) {
    throw new Error("Koneksi Supabase belum tersedia.");
  }

  const actor = await resolveCurrentStaffActor(client);

  let kategoriDbId = isNumericDbId(payload.kategoriId)
    ? Number(payload.kategoriId)
    : null;
  if (!kategoriDbId) {
    const { data: katFound } = await client
      .from("kategori_pengeluaran")
      .select("id")
      .ilike("nama", payload.kategoriNama.trim())
      .is("dihapus_pada", null)
      .maybeSingle<{ id: number }>();
    if (katFound) {
      kategoriDbId = Number(katFound.id);
    } else {
      const { data: katCreated, error: katErr } = await client
        .from("kategori_pengeluaran")
        .insert({ nama: payload.kategoriNama.trim(), aktif: true })
        .select("id")
        .single<{ id: number }>();
      if (katErr || !katCreated) {
        throw new Error(katErr?.message || "Kategori pengeluaran tidak ditemukan.");
      }
      kategoriDbId = Number(katCreated.id);
    }
  }

  let lampiranUrlPatch: string | null | undefined = undefined;
  if (payload.lampiranFile) {
    lampiranUrlPatch = await uploadLampiranPengeluaran(client, payload.lampiranFile);
  } else if (payload.clearLampiran) {
    lampiranUrlPatch = null;
  }

  const isPaid = payload.statusBayar === "sudah_dibayar";
  const dbMetode = isPaid ? uiMetodeToDb(payload.metode) || "tunai" : null;
  const dbTglBayar = isPaid ? payload.tglBayar || payload.tanggal : null;
  const dbJatuhTempo = !isPaid && payload.jatuhTempo ? payload.jatuhTempo : null;

  const baseFields: Record<string, unknown> = {
    keterangan: payload.keterangan.trim(),
    kategori_id: kategoriDbId,
    tanggal: payload.tanggal,
    nominal: Math.max(1, Math.round(payload.nominal)),
    status_bayar: payload.statusBayar,
    metode: dbMetode,
    tgl_bayar: dbTglBayar,
    jatuh_tempo: dbJatuhTempo,
    catatan: payload.catatan?.trim() || null,
    diubah_oleh: actor.id,
    diubah_pada: new Date().toISOString(),
  };

  if (lampiranUrlPatch !== undefined) {
    baseFields.lampiran_url = lampiranUrlPatch;
  }

  let savedRow: DbPengeluaranRow | null = null;
  if (payload.id && isNumericDbId(payload.id)) {
    const { data, error } = await client
      .from("pengeluaran")
      .update(baseFields)
      .eq("id", Number(payload.id))
      .select("*")
      .single<DbPengeluaranRow>();
    if (error || !data) {
      throw new Error(error?.message || "Gagal memperbarui pengeluaran.");
    }
    savedRow = data;
  } else {
    const { data, error } = await client
      .from("pengeluaran")
      .insert({
        ...baseFields,
        dibuat_oleh: actor.id,
        lampiran_url: lampiranUrlPatch ?? (payload.lampiranNama || null),
      })
      .select("*")
      .single<DbPengeluaranRow>();
    if (error || !data) {
      throw new Error(error?.message || "Gagal menyimpan pengeluaran baru.");
    }
    savedRow = data;
  }

  const kategoriMap = new Map<number, string>([[kategoriDbId, payload.kategoriNama]]);
  const penggunaMap = new Map<number, string>();
  if (actor.id) penggunaMap.set(actor.id, actor.nama);

  return mapDbPengeluaranRow(savedRow, kategoriMap, penggunaMap);
}

export async function syncToggleStatusBayarPengeluaranInSupabase(
  id: string,
  nextStatus: StatusBayarBiaya,
  metode: MetodeBayarBiaya = "Tunai",
  tglBayar?: string
): Promise<void> {
  if (!isNumericDbId(id) || !isSupabaseConfigured()) return;
  const client = createClient();
  if (!client) return;

  const actor = await resolveCurrentStaffActor(client);
  const todayIso = new Date().toISOString().split("T")[0];
  const isPaid = nextStatus === "sudah_dibayar";

  const { error } = await client
    .from("pengeluaran")
    .update({
      status_bayar: nextStatus,
      metode: isPaid ? uiMetodeToDb(metode) || "tunai" : null,
      tgl_bayar: isPaid ? tglBayar || todayIso : null,
      jatuh_tempo: isPaid ? null : undefined,
      diubah_oleh: actor.id,
      diubah_pada: new Date().toISOString(),
    })
    .eq("id", Number(id));

  if (error) {
    throw new Error(error.message);
  }
}

export async function syncSoftDeletePengeluaranInSupabase(id: string): Promise<void> {
  if (!isNumericDbId(id) || !isSupabaseConfigured()) return;
  const client = createClient();
  if (!client) return;

  const actor = await resolveCurrentStaffActor(client);
  const nowIso = new Date().toISOString();
  const { error } = await client
    .from("pengeluaran")
    .update({
      dihapus_pada: nowIso,
      diubah_oleh: actor.id,
      diubah_pada: nowIso,
    })
    .eq("id", Number(id));

  if (error) {
    throw new Error(error.message);
  }
}

export async function syncRestorePengeluaranInSupabase(id: string): Promise<void> {
  if (!isNumericDbId(id) || !isSupabaseConfigured()) return;
  const client = createClient();
  if (!client) return;

  const actor = await resolveCurrentStaffActor(client);
  const { error } = await client
    .from("pengeluaran")
    .update({
      dihapus_pada: null,
      diubah_oleh: actor.id,
      diubah_pada: new Date().toISOString(),
    })
    .eq("id", Number(id));

  if (error) {
    throw new Error(error.message);
  }
}

export async function syncAddKategoriPengeluaranToSupabase(
  nama: string
): Promise<{ ok: boolean; record?: KategoriPengeluaran; error?: string }> {
  const client = createClient();
  if (!client) return { ok: false, error: "Supabase belum dikonfigurasi." };

  const clean = nama.trim();
  if (!clean) return { ok: false, error: "Nama kategori tidak boleh kosong." };

  const { data: dup } = await client
    .from("kategori_pengeluaran")
    .select("id")
    .ilike("nama", clean)
    .is("dihapus_pada", null)
    .maybeSingle();
  if (dup) {
    return { ok: false, error: "Nama kategori sudah tersedia." };
  }

  const { data, error } = await client
    .from("kategori_pengeluaran")
    .insert({ nama: clean, aktif: true })
    .select("id, nama, aktif")
    .single<{ id: number; nama: string; aktif: boolean }>();

  if (error || !data) {
    return { ok: false, error: error?.message || "Gagal menambah kategori." };
  }

  return {
    ok: true,
    record: { id: String(data.id), nama: data.nama, aktif: Boolean(data.aktif) },
  };
}

export async function syncRenameKategoriPengeluaranInSupabase(
  id: string,
  namaBaru: string
): Promise<{ ok: boolean; error?: string }> {
  if (!isNumericDbId(id)) return { ok: false, error: "ID kategori tidak valid." };
  const client = createClient();
  if (!client) return { ok: false, error: "Supabase belum dikonfigurasi." };

  const clean = namaBaru.trim();
  if (!clean) return { ok: false, error: "Nama kategori tidak boleh kosong." };

  const { data: dup } = await client
    .from("kategori_pengeluaran")
    .select("id")
    .ilike("nama", clean)
    .is("dihapus_pada", null)
    .neq("id", Number(id))
    .maybeSingle();
  if (dup) {
    return { ok: false, error: "Nama kategori sudah digunakan." };
  }

  const { error } = await client
    .from("kategori_pengeluaran")
    .update({ nama: clean })
    .eq("id", Number(id));
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function syncToggleAktifKategoriPengeluaranInSupabase(
  id: string,
  nextAktif: boolean
): Promise<void> {
  if (!isNumericDbId(id) || !isSupabaseConfigured()) return;
  const client = createClient();
  if (!client) return;

  const { error } = await client
    .from("kategori_pengeluaran")
    .update({ aktif: nextAktif })
    .eq("id", Number(id));
  if (error) throw new Error(error.message);
}

export async function syncSoftDeleteKategoriPengeluaranInSupabase(
  id: string
): Promise<{ ok: boolean; error?: string }> {
  if (!isNumericDbId(id)) return { ok: false, error: "ID kategori tidak valid." };
  const client = createClient();
  if (!client) return { ok: false, error: "Supabase belum dikonfigurasi." };

  const { count } = await client
    .from("pengeluaran")
    .select("id", { count: "exact", head: true })
    .eq("kategori_id", Number(id))
    .is("dihapus_pada", null);

  if ((count || 0) > 0) {
    return { ok: false, error: "Kategori masih digunakan oleh data pengeluaran." };
  }

  const { error } = await client
    .from("kategori_pengeluaran")
    .update({
      dihapus_pada: new Date().toISOString(),
      aktif: false,
    })
    .eq("id", Number(id));

  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function syncRestoreKategoriPengeluaranInSupabase(id: string): Promise<void> {
  if (!isNumericDbId(id) || !isSupabaseConfigured()) return;
  const client = createClient();
  if (!client) return;

  const { error } = await client
    .from("kategori_pengeluaran")
    .update({
      dihapus_pada: null,
      aktif: true,
    })
    .eq("id", Number(id));
  if (error) throw new Error(error.message);
}

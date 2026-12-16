import { requireRole } from "@/server/auth/guards";
import { ApiError, created, handleApiError, ok } from "@/server/http/response";
import { createAdminSupabaseClient } from "@/server/supabase/admin";
import type { IzinKhususKode } from "@/features/pengguna/types";

const ALLOWED_IZIN = new Set<IzinKhususKode>([
  "laporan_keuangan",
  "laporan_penyewaan",
  "laporan_penjualan",
  "laporan_stok",
  "laporan_pelanggan",
  "pembatalan_booking",
]);

function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

function isValidUsername(username: string): boolean {
  return /^[a-z0-9._-]{3,32}$/.test(username);
}

export async function POST(req: Request) {
  try {
    const ctx = await requireRole("owner");
    const body = (await req.json()) as {
      namaLengkap?: string;
      username?: string;
      email?: string;
      telepon?: string;
      password?: string;
      wajibGantiPassword?: boolean;
      izinKhusus?: IzinKhususKode[];
    };

    const namaLengkap = String(body.namaLengkap || "").trim();
    const username = normalizeUsername(String(body.username || ""));
    const rawEmail = String(body.email || "").trim().toLowerCase();
    const email = rawEmail || `${username}@summit.local`;
    const telepon = String(body.telepon || "").trim();
    const password = String(body.password || "");
    const wajibGantiPassword = Boolean(body.wajibGantiPassword ?? true);
    const izinKhusus = Array.from(
      new Set((body.izinKhusus || []).filter((k) => ALLOWED_IZIN.has(k)))
    );

    if (!namaLengkap) {
      throw new ApiError(400, "VALIDATION_ERROR", "Nama lengkap wajib diisi.");
    }
    if (!isValidUsername(username)) {
      throw new ApiError(
        400,
        "VALIDATION_ERROR",
        "Nama pengguna harus 3–32 karakter huruf kecil, angka, titik, garis bawah, atau tanda hubung tanpa spasi."
      );
    }
    if (password.length < 8) {
      throw new ApiError(400, "VALIDATION_ERROR", "Password awal minimal 8 karakter.");
    }

    // Cek duplikasi username/email di tabel pengguna
    const [{ data: dupUser }, { data: dupEmail }] = await Promise.all([
      ctx.supabase.from("pengguna").select("id").ilike("username", username).maybeSingle(),
      ctx.supabase.from("pengguna").select("id").ilike("email", email).maybeSingle(),
    ]);

    if (dupUser) {
      throw new ApiError(409, "CONFLICT", `Nama pengguna "${username}" sudah digunakan.`);
    }
    if (dupEmail) {
      throw new ApiError(409, "CONFLICT", `Email "${email}" sudah digunakan.`);
    }

    let authUserId: string | null = null;
    try {
      const adminClient = createAdminSupabaseClient();
      const { data: createdAuth, error: authErr } =
        await adminClient.auth.admin.createUser({
          email,
          password,
          email_confirm: true,
          app_metadata: {
            role: "admin",
            status: "aktif",
            perlu_ganti_password: wajibGantiPassword,
          },
          user_metadata: {
            nama_lengkap: namaLengkap,
            username,
            telepon: telepon || undefined,
          },
        });
      if (authErr) {
        throw new ApiError(400, "VALIDATION_ERROR", authErr.message);
      }
      authUserId = createdAuth.user?.id || null;
    } catch (err) {
      if (err instanceof ApiError) throw err;
      throw new ApiError(
        503,
        "CONFIG_ERROR",
        err instanceof Error
          ? err.message
          : "Gagal membuat akun di Supabase Auth (periksa SUPABASE_SERVICE_ROLE_KEY)."
      );
    }

    const { data: insertedUser, error: insErr } = await ctx.supabase
      .from("pengguna")
      .insert({
        auth_user_id: authUserId,
        nama_lengkap: namaLengkap,
        username,
        email,
        peran: "admin",
        status: "aktif",
        perlu_ganti_password: wajibGantiPassword,
      })
      .select("id, nama_lengkap, username, email, peran, status, perlu_ganti_password, dibuat_pada")
      .single();

    if (insErr || !insertedUser) {
      if (authUserId) {
        try {
          const adminClient = createAdminSupabaseClient();
          await adminClient.auth.admin.deleteUser(authUserId);
        } catch {
          // Abaikan rollback auth error
        }
      }
      throw new ApiError(
        500,
        "INTERNAL_ERROR",
        insErr?.message || "Gagal menyimpan data akun ke tabel pengguna."
      );
    }

    const newPenggunaId = Number(insertedUser.id);
    if (izinKhusus.length > 0) {
      const { error: izinErr } = await ctx.supabase.from("pengguna_izin").insert(
        izinKhusus.map((kode) => ({
          pengguna_id: newPenggunaId,
          izin_kode: kode,
          diberikan_oleh: ctx.penggunaId,
        }))
      );
      if (izinErr) {
        throw new ApiError(500, "INTERNAL_ERROR", izinErr.message);
      }
    }

    await ctx.supabase.from("riwayat_aktivitas").insert({
      pengguna_id: ctx.penggunaId,
      jenis: "tambah",
      entitas: "pengguna",
      entitas_id: `@${username}`,
      data_sebelum: null,
      data_sesudah: {
        kode: `@${username}`,
        keterangan: `Membuat akun Admin baru untuk ${namaLengkap} (@${username}).`,
      },
    });

    return created({
      id: String(newPenggunaId),
      namaLengkap,
      username,
      email,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(req: Request) {
  try {
    const ctx = await requireRole("owner");
    const body = (await req.json()) as {
      action?: string;
      id?: string;
      tempPassword?: string;
      wajibGantiPassword?: boolean;
      status?: "aktif" | "nonaktif";
    };

    if (body.action !== "reset_password") {
      throw new ApiError(400, "VALIDATION_ERROR", "Aksi tidak dikenali.");
    }

    const penggunaId = Number(body.id);
    const tempPassword = String(body.tempPassword || "");
    const wajibGantiPassword = Boolean(body.wajibGantiPassword ?? true);

    if (!Number.isInteger(penggunaId) || penggunaId <= 0) {
      throw new ApiError(400, "VALIDATION_ERROR", "ID pengguna tidak valid.");
    }
    if (tempPassword.length < 8) {
      throw new ApiError(400, "VALIDATION_ERROR", "Password sementara minimal 8 karakter.");
    }

    const { data: target, error: findErr } = await ctx.supabase
      .from("pengguna")
      .select("id, auth_user_id, nama_lengkap, username, email, perlu_ganti_password")
      .eq("id", penggunaId)
      .maybeSingle<{
        id: number;
        auth_user_id: string | null;
        nama_lengkap: string;
        username: string;
        email: string | null;
        perlu_ganti_password: boolean;
      }>();

    if (findErr || !target) {
      throw new ApiError(404, "NOT_FOUND", "Akun pengguna tidak ditemukan.");
    }

    if (target.auth_user_id) {
      const adminClient = createAdminSupabaseClient();
      const { error: updAuthErr } = await adminClient.auth.admin.updateUserById(
        target.auth_user_id,
        {
          password: tempPassword,
          app_metadata: {
            perlu_ganti_password: wajibGantiPassword,
          },
        }
      );
      if (updAuthErr) {
        throw new ApiError(500, "INTERNAL_ERROR", updAuthErr.message);
      }
    }

    const { error: updDbErr } = await ctx.supabase
      .from("pengguna")
      .update({
        perlu_ganti_password: wajibGantiPassword,
        diubah_pada: new Date().toISOString(),
      })
      .eq("id", penggunaId);

    if (updDbErr) {
      throw new ApiError(500, "INTERNAL_ERROR", updDbErr.message);
    }

    await ctx.supabase.from("riwayat_aktivitas").insert({
      pengguna_id: ctx.penggunaId,
      jenis: "ubah",
      entitas: "pengguna",
      entitas_id: `@${target.username}`,
      data_sebelum: {
        perlu_ganti_password: target.perlu_ganti_password ? "Ya" : "Tidak",
      },
      data_sesudah: {
        kode: `@${target.username}`,
        perlu_ganti_password: wajibGantiPassword ? "Ya" : "Tidak",
        keterangan: `Mengatur ulang password akun ${target.nama_lengkap} (@${target.username}).`,
      },
    });

    return ok({ id: String(penggunaId), perluGantiPassword: wajibGantiPassword });
  } catch (error) {
    return handleApiError(error);
  }
}

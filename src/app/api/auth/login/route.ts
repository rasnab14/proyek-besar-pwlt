import { resolveAuthAccount } from "@/lib/supabase/auth-profile";
import { ApiError, handleApiError, ok } from "@/server/http/response";
import { createAdminSupabaseClient } from "@/server/supabase/admin";
import { createServerSupabaseClient } from "@/server/supabase/server";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      identifier?: string;
      password?: string;
    };

    const rawIdentifier = String(body.identifier || "").trim();
    const password = String(body.password || "");

    if (!rawIdentifier || !password) {
      throw new ApiError(400, "VALIDATION_ERROR", "Username/email dan password wajib diisi.");
    }

    const supabase = await createServerSupabaseClient();

    let adminClient: ReturnType<typeof createAdminSupabaseClient> | null = null;
    try {
      adminClient = createAdminSupabaseClient();
    } catch {
      adminClient = null;
    }

    let loginEmail = rawIdentifier;
    if (!rawIdentifier.includes("@")) {
      const normalizedUsername = rawIdentifier.toLowerCase();
      if (!adminClient) {
        throw new ApiError(
          400,
          "VALIDATION_ERROR",
          "Login dengan username membutuhkan konfigurasi server penuh. Silakan gunakan email terdaftar."
        );
      }

      const { data: userLookup } = await adminClient
        .from("pengguna")
        .select("email, status")
        .ilike("username", normalizedUsername)
        .maybeSingle<{ email: string | null; status: string }>();

      if (!userLookup?.email) {
        throw new ApiError(
          401,
          "UNAUTHORIZED",
          "Username/email atau password yang kamu masukkan salah. Silakan periksa kembali."
        );
      }
      loginEmail = userLookup.email;
    }

    const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
      email: loginEmail,
      password,
    });

    if (authError || !authData.user) {
      const msg =
        !authError || authError.message === "Invalid login credentials"
          ? "Username/email atau password yang kamu masukkan salah. Silakan periksa kembali."
          : authError.message;
      throw new ApiError(401, "UNAUTHORIZED", msg);
    }

    const account = await resolveAuthAccount(supabase, authData.user);

    if (account.status === "nonaktif") {
      try {
        await supabase.auth.signOut();
      } catch {
        // Tetap tolak meski signOut gagal
      }
      throw new ApiError(
        403,
        "ACCOUNT_INACTIVE",
        "Akun Anda sedang dinonaktifkan. Hubungi Owner untuk mengaktifkan kembali akses."
      );
    }

    const nowIso = new Date().toISOString();
    if (account.penggunaId) {
      if (adminClient) {
        try {
          const { data: currentRow } = await adminClient
            .from("pengguna")
            .select("auth_user_id")
            .eq("id", account.penggunaId)
            .maybeSingle<{ auth_user_id: string | null }>();

          const patch: Record<string, unknown> = { terakhir_login: nowIso };
          if (!currentRow?.auth_user_id) {
            patch.auth_user_id = authData.user.id;
          }
          await adminClient.from("pengguna").update(patch).eq("id", account.penggunaId);
        } catch {
          // Jangan gagal login karena gagal catat timestamp
        }
      } else {
        try {
          await supabase
            .from("pengguna")
            .update({ terakhir_login: nowIso })
            .eq("id", account.penggunaId);
        } catch {
          // Jangan gagal login karena gagal catat timestamp
        }
      }
    }

    const redirectTo = account.perluGantiPassword
      ? account.role === "owner"
        ? "/owner/profil?wajibGantiPassword=1"
        : "/admin/profil?wajibGantiPassword=1"
      : account.role === "owner"
        ? "/owner/dashboard"
        : "/admin/dashboard";

    return ok({
      role: account.role,
      perluGantiPassword: account.perluGantiPassword,
      redirectTo,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

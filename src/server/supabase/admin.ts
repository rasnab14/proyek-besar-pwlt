import { createClient } from "@supabase/supabase-js";
import { getServerSupabaseEnv } from "./server";

/**
 * Client khusus backend (Route Handler / Server Action) memakai SERVICE_ROLE_KEY
 * untuk operasi administratif (mis. membuat/menonaktifkan akun Admin & reset password).
 * JANGAN pernah diimpor di komponen client ("use client").
 */
export function createAdminSupabaseClient() {
  const { supabaseUrl, isValid } = getServerSupabaseEnv();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || "";

  if (!isValid || !serviceRoleKey) {
    throw new Error(
      "SUPABASE_SERVICE_ROLE_KEY belum dikonfigurasi di environment server."
    );
  }

  return createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

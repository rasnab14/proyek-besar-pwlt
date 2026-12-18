import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient, User } from "@supabase/supabase-js";

function sanitizeSupabaseUrl(url?: string): string {
  if (!url) return "";
  let clean = url.trim();
  // Bersihkan jika ada /rest/v1 atau trailing slash yang tidak sengaja tertempel
  clean = clean.replace(/\/rest\/v1\/?$/, "");
  clean = clean.replace(/\/+$/, "");
  return clean;
}

const supabaseUrl = sanitizeSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL);
const supabaseKey =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  "";

export const isSupabaseConfigured = () => {
  return (
    Boolean(supabaseUrl) &&
    Boolean(supabaseKey) &&
    !supabaseUrl.includes("xxxxxx") &&
    supabaseUrl.startsWith("http")
  );
};

export const createClient = () => {
  if (!isSupabaseConfigured()) {
    return null;
  }
  return createBrowserClient(supabaseUrl, supabaseKey);
};

export interface StaffActorInfo {
  id: number | null;
  nama: string;
}

export interface StaffDirectoryItem {
  id: number;
  nama_lengkap: string;
  peran: string;
}

const ACTOR_TTL_MS = 60_000;
const DIRECTORY_TTL_MS = 5 * 60_000;

let cachedActor: { userId: string; value: StaffActorInfo; fetchedAt: number } | null = null;
let actorInFlight: { userId: string; promise: Promise<StaffActorInfo> } | null = null;

let cachedDirectory: { value: StaffDirectoryItem[]; fetchedAt: number } | null = null;
let directoryInFlight: Promise<StaffDirectoryItem[]> | null = null;

export function clearSupabaseClientCaches(): void {
  cachedActor = null;
  actorInFlight = null;
  cachedDirectory = null;
  directoryInFlight = null;
}

/**
 * Membaca sesi user secara lokal dari storage/cookie tanpa roundtrip jaringan ke server Auth.
 * Validasi token tetap dilakukan oleh middleware/server & RLS PostgREST di setiap query.
 */
export async function getBrowserSessionUser(client: SupabaseClient): Promise<User | null> {
  try {
    const { data, error } = await client.auth.getSession();
    if (!error && data?.session?.user) {
      return data.session.user;
    }
    return null;
  } catch {
    return null;
  }
}

export async function getCachedStaffActor(
  client: SupabaseClient,
  fallbackName = "Admin Toko"
): Promise<StaffActorInfo> {
  try {
    const user = await getBrowserSessionUser(client);
    if (!user) return { id: null, nama: fallbackName };

    const now = Date.now();
    if (
      cachedActor &&
      cachedActor.userId === user.id &&
      now - cachedActor.fetchedAt < ACTOR_TTL_MS
    ) {
      return cachedActor.value;
    }

    if (actorInFlight && actorInFlight.userId === user.id) {
      return actorInFlight.promise;
    }

    const promise = (async (): Promise<StaffActorInfo> => {
      try {
        const { data: byUuid } = await client
          .from("pengguna")
          .select("id, nama_lengkap")
          .eq("auth_user_id", user.id)
          .maybeSingle<{ id: number; nama_lengkap: string }>();
        if (byUuid) {
          const val = { id: Number(byUuid.id), nama: byUuid.nama_lengkap };
          cachedActor = { userId: user.id, value: val, fetchedAt: Date.now() };
          return val;
        }

        if (user.email) {
          const { data: byEmail } = await client
            .from("pengguna")
            .select("id, nama_lengkap")
            .eq("email", user.email)
            .maybeSingle<{ id: number; nama_lengkap: string }>();
          if (byEmail) {
            const val = { id: Number(byEmail.id), nama: byEmail.nama_lengkap };
            cachedActor = { userId: user.id, value: val, fetchedAt: Date.now() };
            return val;
          }
        }

        const fallback = { id: null, nama: user.email || fallbackName };
        cachedActor = { userId: user.id, value: fallback, fetchedAt: Date.now() };
        return fallback;
      } finally {
        actorInFlight = null;
      }
    })();

    actorInFlight = { userId: user.id, promise };
    return promise;
  } catch {
    return { id: null, nama: fallbackName };
  }
}

export async function getCachedStaffDirectory(
  client: SupabaseClient,
  force = false
): Promise<StaffDirectoryItem[]> {
  const now = Date.now();
  if (!force && cachedDirectory && now - cachedDirectory.fetchedAt < DIRECTORY_TTL_MS) {
    return cachedDirectory.value;
  }
  if (directoryInFlight) {
    return directoryInFlight;
  }

  directoryInFlight = (async () => {
    try {
      const { data, error } = await client.rpc("get_staff_directory");
      if (error) {
        console.warn("[browser] Gagal memuat get_staff_directory:", error.message);
        return cachedDirectory?.value ?? [];
      }
      const rows = ((data || []) as Array<{ id: number; nama_lengkap: string; peran: string }>).map(
        (u) => ({
          id: Number(u.id),
          nama_lengkap: u.nama_lengkap,
          peran: u.peran,
        })
      );
      cachedDirectory = { value: rows, fetchedAt: Date.now() };
      return rows;
    } catch {
      return cachedDirectory?.value ?? [];
    } finally {
      directoryInFlight = null;
    }
  })();

  return directoryInFlight;
}



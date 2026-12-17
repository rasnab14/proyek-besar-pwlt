import { createServerClient } from "@supabase/ssr";
import type { User } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { isDevDemoMode, resolveAuthAccount } from "@/lib/supabase/auth-profile";

function sanitizeSupabaseUrl(url?: string): string {
  if (!url) return "";
  let clean = url.trim();
  clean = clean.replace(/\/rest\/v1\/?$/, "");
  clean = clean.replace(/\/+$/, "");
  return clean;
}

function redirectWithCookies(url: URL, sourceResponse: NextResponse): NextResponse {
  const redirectRes = NextResponse.redirect(url);
  sourceResponse.cookies.getAll().forEach((cookie) => {
    redirectRes.cookies.set(cookie);
  });
  return redirectRes;
}

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  });

  const url = request.nextUrl.clone();
  const isProtectedPath =
    url.pathname.startsWith("/admin") || url.pathname.startsWith("/owner");

  const supabaseUrl = sanitizeSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const supabaseKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    "";

  // Jika Supabase belum dikonfigurasi: hanya izinkan bypass di mode development
  if (
    !supabaseUrl ||
    !supabaseKey ||
    supabaseUrl.includes("xxxxxx") ||
    !supabaseUrl.startsWith("http")
  ) {
    if (isDevDemoMode()) {
      return supabaseResponse;
    }
    if (isProtectedPath) {
      url.pathname = "/login";
      url.search = "";
      url.searchParams.set("error", "config");
      return redirectWithCookies(url, supabaseResponse);
    }
    return supabaseResponse;
  }

  const supabase = createServerClient(supabaseUrl, supabaseKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        supabaseResponse = NextResponse.next({
          request,
        });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        );
      },
    },
  });

  // Validasi token sesi secara aman dengan server Supabase
  let user: User | null = null;
  try {
    const { data, error } = await supabase.auth.getUser();
    if (!error && data?.user) {
      user = data.user;
    }
  } catch (err) {
    console.warn("Supabase auth check in middleware encountered error:", err);
    if (isProtectedPath) {
      url.pathname = "/login";
      url.search = "";
      url.searchParams.set("error", "auth_unavailable");
      return redirectWithCookies(url, supabaseResponse);
    }
    return supabaseResponse;
  }

  // Hapus sisa cookie role client-side lama agar tidak pernah dipercaya ulang
  if (request.cookies.has("summit_user_role")) {
    supabaseResponse.cookies.delete("summit_user_role");
  }

  // 1. Jika belum login dan mengakses halaman terproteksi (/admin atau /owner)
  if (!user) {
    if (isProtectedPath) {
      url.pathname = "/login";
      url.search = "";
      return redirectWithCookies(url, supabaseResponse);
    }
    return supabaseResponse;
  }

  // 2. Untuk halaman terproteksi dan /login, evaluasi role, status, dan kewajiban ganti password
  if (isProtectedPath || url.pathname === "/login") {
    const account = await resolveAuthAccount(supabase, user);

    // Tolak akun nonaktif dan bersihkan sesi
    if (account.status === "nonaktif") {
      try {
        await supabase.auth.signOut();
      } catch {
        // Tetap arahkan keluar meski signOut gagal
      }
      if (request.cookies.has("summit_user_role")) {
        supabaseResponse.cookies.delete("summit_user_role");
      }
      if (url.pathname !== "/login" || url.searchParams.get("error") !== "nonaktif") {
        url.pathname = "/login";
        url.search = "";
        url.searchParams.set("error", "nonaktif");
        return redirectWithCookies(url, supabaseResponse);
      }
      return supabaseResponse;
    }

    const profilePath = account.role === "owner" ? "/owner/profil" : "/admin/profil";
    const dashboardPath =
      account.role === "owner" ? "/owner/dashboard" : "/admin/dashboard";

    // Paksa akun hasil reset password untuk segera mengganti password di halaman profil
    if (account.perluGantiPassword) {
      if (
        url.pathname === "/login" ||
        (isProtectedPath && url.pathname !== profilePath)
      ) {
        url.pathname = profilePath;
        url.search = "";
        url.searchParams.set("wajibGantiPassword", "1");
        return redirectWithCookies(url, supabaseResponse);
      }
      return supabaseResponse;
    }

    // Jika sudah login normal & membuka /login, arahkan ke dashboard sesuai role
    if (url.pathname === "/login") {
      url.pathname = dashboardPath;
      url.search = "";
      return redirectWithCookies(url, supabaseResponse);
    }

    // Proteksi hak akses Admin & area /owner berbasis matriks_hak_akses + pengguna_izin
    if (account.role !== "owner") {
      let matriks: Record<string, boolean> = {
        operasional_inti: true,
        master_data_pengeluaran: true,
        kategori_pengeluaran: true,
        pembatalan_booking: false,
        laporan: false,
        riwayat_aktivitas: true,
        kelola_pengguna: false,
      };
      const izinSet = new Set<string>();

      try {
        const [{ data: pengRow }, izinRes] = await Promise.all([
          supabase
            .from("pengaturan")
            .select("nilai")
            .eq("kunci", "matriks_hak_akses")
            .maybeSingle<{ nilai: Record<string, boolean> }>(),
          account.penggunaId
            ? supabase
                .from("pengguna_izin")
                .select("izin_kode")
                .eq("pengguna_id", account.penggunaId)
            : Promise.resolve({ data: [] as Array<{ izin_kode: string }> }),
        ]);

        if (pengRow?.nilai && typeof pengRow.nilai === "object") {
          matriks = { ...matriks, ...pengRow.nilai };
        }
        if (Array.isArray(izinRes?.data)) {
          izinRes.data.forEach((row: { izin_kode?: string }) => {
            if (row?.izin_kode) izinSet.add(String(row.izin_kode));
          });
        }
      } catch {
        // Gunakan matriks default jika query hak akses gagal sementara
      }

      if (url.pathname.startsWith("/owner")) {
        let allowedOwnerReport = false;
        if (url.pathname.startsWith("/owner/laporan/keuangan")) {
          allowedOwnerReport = izinSet.has("laporan_keuangan");
        } else if (url.pathname.startsWith("/owner/laporan/penyewaan")) {
          allowedOwnerReport = izinSet.has("laporan_penyewaan");
        } else if (url.pathname.startsWith("/owner/laporan/penjualan")) {
          allowedOwnerReport = izinSet.has("laporan_penjualan");
        } else if (url.pathname.startsWith("/owner/laporan/stok")) {
          allowedOwnerReport = izinSet.has("laporan_stok");
        } else if (url.pathname.startsWith("/owner/laporan/pelanggan")) {
          allowedOwnerReport = izinSet.has("laporan_pelanggan");
        } else if (/^\/owner\/pelanggan\/[^/]+$/.test(url.pathname)) {
          allowedOwnerReport = izinSet.has("laporan_pelanggan");
        } else if (url.pathname.startsWith("/owner/laporan/detail")) {
          const jenis = url.searchParams.get("jenis") || "keuangan";
          if (jenis === "penyewaan") allowedOwnerReport = izinSet.has("laporan_penyewaan");
          else if (jenis === "penjualan") allowedOwnerReport = izinSet.has("laporan_penjualan");
          else if (jenis === "stok") allowedOwnerReport = izinSet.has("laporan_stok");
          else allowedOwnerReport = izinSet.has("laporan_keuangan");
        }

        if (!allowedOwnerReport) {
          url.pathname = "/admin/dashboard";
          url.search = "";
          return redirectWithCookies(url, supabaseResponse);
        }
      }

      if (url.pathname.startsWith("/admin")) {
        const isOperasionalRoute =
          url.pathname.startsWith("/admin/booking") ||
          url.pathname.startsWith("/admin/transaksi") ||
          url.pathname.startsWith("/admin/pengembalian");
        const isMasterPengeluaranRoute =
          url.pathname.startsWith("/admin/barang") ||
          url.pathname.startsWith("/admin/kategori") ||
          url.pathname.startsWith("/admin/paket") ||
          url.pathname.startsWith("/admin/stok") ||
          url.pathname.startsWith("/admin/pelanggan") ||
          url.pathname.startsWith("/admin/pengeluaran");
        const isRiwayatRoute = url.pathname.startsWith("/admin/riwayat");

        if (
          (isOperasionalRoute && matriks.operasional_inti === false) ||
          (isMasterPengeluaranRoute && matriks.master_data_pengeluaran === false) ||
          (url.pathname.startsWith("/admin/pengeluaran/kategori") &&
            matriks.kategori_pengeluaran === false) ||
          (url.pathname.startsWith("/admin/booking/batal") &&
            matriks.pembatalan_booking === false &&
            !izinSet.has("pembatalan_booking")) ||
          (isRiwayatRoute && matriks.riwayat_aktivitas === false)
        ) {
          url.pathname = "/admin/dashboard";
          url.search = "?akses=ditolak";
          return redirectWithCookies(url, supabaseResponse);
        }
      }
    }
  }

  return supabaseResponse;
}

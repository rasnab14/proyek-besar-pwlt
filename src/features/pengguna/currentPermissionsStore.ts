import { createClient, isSupabaseConfigured } from "@/lib/supabase/browser";
import { NAV, type NavItem, type NavSubItem, type Role } from "@/lib/nav-config";
import { DEFAULT_MATRIKS_ADMIN, MATRIKS_AKSES_ROWS } from "./mockData";
import { ensureMatriksAksesHydrated, getStoredMatriksAkses } from "./hakAksesStore";
import type { IzinKhususKode, MatriksAksesAdminMap } from "./types";

export interface CurrentStaffPermissions {
  role: Role;
  matriks: MatriksAksesAdminMap;
  izinKhusus: IzinKhususKode[];
  hydrated: boolean;
}

const VALID_IZIN = new Set<IzinKhususKode>([
  "laporan_keuangan",
  "laporan_penyewaan",
  "laporan_penjualan",
  "laporan_stok",
  "laporan_pelanggan",
  "pembatalan_booking",
]);

const DEFAULT_PERMISSIONS: CurrentStaffPermissions = {
  role: "admin",
  matriks: DEFAULT_MATRIKS_ADMIN,
  izinKhusus: [],
  hydrated: false,
};

const EVENT_PERMISSIONS = "summit_current_permissions_updated";

let cachedPermissions: CurrentStaffPermissions = DEFAULT_PERMISSIONS;
let permissionsHydrationPromise: Promise<void> | null = null;

function sanitizeMatriks(
  input: Partial<MatriksAksesAdminMap> | null | undefined
): MatriksAksesAdminMap {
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

export async function ensureCurrentPermissionsHydrated(force = false): Promise<void> {
  if (typeof window === "undefined") return;

  if (!isSupabaseConfigured()) {
    cachedPermissions = {
      role: "admin",
      matriks: getStoredMatriksAkses(),
      izinKhusus: [],
      hydrated: true,
    };
    window.dispatchEvent(new Event(EVENT_PERMISSIONS));
    return;
  }

  if (cachedPermissions.hydrated && !force) return;
  if (permissionsHydrationPromise && !force) return permissionsHydrationPromise;

  permissionsHydrationPromise = (async () => {
    try {
      await ensureMatriksAksesHydrated(force);
      const client = createClient();
      if (!client) return;

      const [{ data: userData }, { data: pengRow }] = await Promise.all([
        client.auth.getUser(),
        client
          .from("pengaturan")
          .select("nilai")
          .eq("kunci", "matriks_hak_akses")
          .maybeSingle<{ nilai: Partial<MatriksAksesAdminMap> }>(),
      ]);

      const matriks = sanitizeMatriks(pengRow?.nilai || getStoredMatriksAkses());
      const user = userData?.user;
      let role: Role = "admin";
      let izinKhusus: IzinKhususKode[] = [];

      if (user) {
        let pRow: { id: number; peran: string } | null = null;
        const { data: byUuid } = await client
          .from("pengguna")
          .select("id, peran")
          .eq("auth_user_id", user.id)
          .maybeSingle<{ id: number; peran: string }>();
        if (byUuid) {
          pRow = byUuid;
        } else if (user.email) {
          const { data: byEmail } = await client
            .from("pengguna")
            .select("id, peran")
            .eq("email", user.email)
            .maybeSingle<{ id: number; peran: string }>();
          if (byEmail) pRow = byEmail;
        }

        if (pRow) {
          role = String(pRow.peran).toLowerCase() === "owner" ? "owner" : "admin";
          if (role === "owner") {
            izinKhusus = Array.from(VALID_IZIN);
          } else {
            const { data: izinRows } = await client
              .from("pengguna_izin")
              .select("izin_kode")
              .eq("pengguna_id", Number(pRow.id));
            if (Array.isArray(izinRows)) {
              izinKhusus = izinRows
                .map((r) => String(r.izin_kode) as IzinKhususKode)
                .filter((k) => VALID_IZIN.has(k));
            }
          }
        }
      }

      cachedPermissions = {
        role,
        matriks,
        izinKhusus,
        hydrated: true,
      };
      window.dispatchEvent(new Event(EVENT_PERMISSIONS));
    } catch (err) {
      console.error("[currentPermissionsStore] Gagal memuat hak akses:", err);
    } finally {
      permissionsHydrationPromise = null;
    }
  })();

  return permissionsHydrationPromise;
}

export function subscribeCurrentPermissions(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  if (!cachedPermissions.hydrated) {
    void ensureCurrentPermissionsHydrated();
  }
  const onSourceUpdated = () => {
    void ensureCurrentPermissionsHydrated(true);
  };
  window.addEventListener(EVENT_PERMISSIONS, callback);
  window.addEventListener("summit_matriks_updated", onSourceUpdated);
  window.addEventListener("summit_pengguna_updated", onSourceUpdated);
  window.addEventListener("storage", onSourceUpdated);
  return () => {
    window.removeEventListener(EVENT_PERMISSIONS, callback);
    window.removeEventListener("summit_matriks_updated", onSourceUpdated);
    window.removeEventListener("summit_pengguna_updated", onSourceUpdated);
    window.removeEventListener("storage", onSourceUpdated);
  };
}

export function getCurrentPermissionsSnapshot(): CurrentStaffPermissions {
  return cachedPermissions;
}

export function getCurrentPermissionsServerSnapshot(): CurrentStaffPermissions {
  return DEFAULT_PERMISSIONS;
}

export function getFilteredNavItems(
  role: Role,
  permissions: CurrentStaffPermissions
): NavItem[] {
  const baseItems = NAV[role] || [];
  if (role === "owner") {
    return baseItems;
  }

  const { matriks, izinKhusus } = permissions;
  const filtered: NavItem[] = [];

  for (const item of baseItems) {
    if (item.key === "dashboard" || item.key === "profil") {
      filtered.push(item);
      continue;
    }
    if (item.key === "booking" || item.key === "transaksi" || item.key === "pengembalian") {
      if (matriks.operasional_inti) filtered.push(item);
      continue;
    }
    if (
      item.key === "barang" ||
      item.key === "stok" ||
      item.key === "pelanggan" ||
      item.key === "pengeluaran"
    ) {
      if (matriks.master_data_pengeluaran) filtered.push(item);
      continue;
    }
    if (item.key === "riwayat") {
      if (matriks.riwayat_aktivitas) filtered.push(item);
      continue;
    }
    filtered.push(item);
  }

  // Tambahkan menu Laporan khusus bila Admin diberi izin oleh Owner
  const allowedReportChildren: NavSubItem[] = [];
  if (izinKhusus.includes("laporan_keuangan")) {
    allowedReportChildren.push({ label: "Laporan Keuangan", href: "/owner/laporan/keuangan" });
  }
  if (izinKhusus.includes("laporan_penyewaan")) {
    allowedReportChildren.push({ label: "Laporan Penyewaan", href: "/owner/laporan/penyewaan" });
  }
  if (izinKhusus.includes("laporan_penjualan")) {
    allowedReportChildren.push({ label: "Laporan Penjualan", href: "/owner/laporan/penjualan" });
  }
  if (izinKhusus.includes("laporan_stok")) {
    allowedReportChildren.push({ label: "Laporan Stok", href: "/owner/laporan/stok" });
  }
  if (izinKhusus.includes("laporan_pelanggan")) {
    allowedReportChildren.push({ label: "Laporan Pelanggan", href: "/owner/laporan/pelanggan" });
  }

  if (allowedReportChildren.length > 0) {
    const laporanParent: NavItem = {
      type: "parent",
      key: "laporan",
      label: "Laporan Khusus",
      icon: "chart",
      children: allowedReportChildren,
    };
    const profilIdx = filtered.findIndex((it) => it.key === "profil");
    if (profilIdx >= 0) {
      filtered.splice(profilIdx, 0, laporanParent);
    } else {
      filtered.push(laporanParent);
    }
  }

  return filtered;
}

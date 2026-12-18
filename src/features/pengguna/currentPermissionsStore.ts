import {
  createClient,
  getBrowserSessionUser,
  isSupabaseConfigured,
} from "@/lib/supabase/browser";
import { registerCacheResetter } from "@/lib/cache-reset";
import { NAV, type NavItem, type NavSubItem, type Role } from "@/lib/nav-config";
import { DEFAULT_MATRIKS_ADMIN, MATRIKS_AKSES_ROWS } from "./mockData";
import { getMatriksAksesSnapshot, getStoredMatriksAkses } from "./hakAksesStore";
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
let lastPermissionsHydratedAt = 0;
let sourceListenersBound = false;

registerCacheResetter(() => {
  cachedPermissions = DEFAULT_PERMISSIONS;
  permissionsHydrationPromise = null;
  lastPermissionsHydratedAt = 0;
});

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

function bindPermissionSourceListeners(): void {
  if (typeof window === "undefined" || sourceListenersBound) return;
  sourceListenersBound = true;

  window.addEventListener("summit_matriks_updated", () => {
    cachedPermissions = {
      ...cachedPermissions,
      matriks: sanitizeMatriks(getMatriksAksesSnapshot()),
    };
    window.dispatchEvent(new Event(EVENT_PERMISSIONS));
  });

  window.addEventListener("summit_pengguna_updated", () => {
    void ensureCurrentPermissionsHydrated(true);
  });

  window.addEventListener("storage", (e: StorageEvent) => {
    if (
      e.key === null ||
      e.key === "summit_matriks_hak_akses" ||
      e.key === "summit_data_pengguna"
    ) {
      void ensureCurrentPermissionsHydrated(true);
    }
  });
}

export async function ensureCurrentPermissionsHydrated(force = false): Promise<void> {
  if (typeof window === "undefined") return;
  bindPermissionSourceListeners();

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

  if (permissionsHydrationPromise) return permissionsHydrationPromise;
  if (cachedPermissions.hydrated && (!force || Date.now() - lastPermissionsHydratedAt < 2500)) {
    return;
  }
  if (!force && cachedPermissions.hydrated && Date.now() - lastPermissionsHydratedAt < 60_000) {
    return;
  }

  permissionsHydrationPromise = (async () => {
    try {
      const client = createClient();
      if (!client) return;

      const user = await getBrowserSessionUser(client);
      if (!user) return;

      const [{ data: pengRow }, { data: byUuid }] = await Promise.all([
        client
          .from("pengaturan")
          .select("nilai")
          .eq("kunci", "matriks_hak_akses")
          .maybeSingle<{ nilai: Partial<MatriksAksesAdminMap> }>(),
        client
          .from("pengguna")
          .select("id, peran")
          .eq("auth_user_id", user.id)
          .maybeSingle<{ id: number; peran: string }>(),
      ]);

      const matriks = sanitizeMatriks(pengRow?.nilai || DEFAULT_MATRIKS_ADMIN);
      let role: Role = "admin";
      let izinKhusus: IzinKhususKode[] = [];

      let pRow: { id: number; peran: string } | null = byUuid ?? null;
      if (!pRow && user.email) {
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

      cachedPermissions = {
        role,
        matriks,
        izinKhusus,
        hydrated: true,
      };
      lastPermissionsHydratedAt = Date.now();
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
  bindPermissionSourceListeners();
  if (!cachedPermissions.hydrated) {
    void ensureCurrentPermissionsHydrated();
  }
  window.addEventListener(EVENT_PERMISSIONS, callback);
  return () => {
    window.removeEventListener(EVENT_PERMISSIONS, callback);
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

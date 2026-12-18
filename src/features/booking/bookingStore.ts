// components/booking/bookingStore.ts
/**
 * Shared storage layer for Booking records between Admin and Owner.
 * Ensures that changes made in "Catat Booking" or "Lanjutkan Draft" 
 * update the exact same record without duplication and synchronize across views.
 */

import { isSupabaseConfigured } from "@/lib/supabase/browser";
import { registerCacheResetter } from "@/lib/cache-reset";
import { BookingRecord } from "./types";
import { INITIAL_BOOKINGS } from "./mockData";
import {
  fetchAllBookingsFromSupabase,
  syncCancelBookingInSupabase,
  syncDeleteBookingInSupabase,
  syncSaveBookingToSupabase,
} from "@/features/transaksi-sewa/rentalSupabase";

const STORAGE_KEY = "summit_bookings_data";
const EVENT_BOOKING_UPDATED = "summit_bookings_updated";
const BOOKING_TTL_MS = 30_000;

let bookingHydrated = false;
let lastHydratedAt = 0;
let bookingHydrationPromise: Promise<boolean> | null = null;
let cacheWarmed = false;
let cachedBookings: BookingRecord[] = isSupabaseConfigured() ? [] : INITIAL_BOOKINGS;

function warmBookingsFromLocalStorage(): void {
  if (cacheWarmed || typeof window === "undefined") return;
  cacheWarmed = true;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        cachedBookings = parsed;
        return;
      }
    }
    if (!isSupabaseConfigured()) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(INITIAL_BOOKINGS));
      cachedBookings = INITIAL_BOOKINGS;
    }
  } catch {
    // Gunakan cache memori
  }
}

registerCacheResetter(() => {
  bookingHydrated = false;
  lastHydratedAt = 0;
  bookingHydrationPromise = null;
  cacheWarmed = false;
  cachedBookings = isSupabaseConfigured() ? [] : INITIAL_BOOKINGS;
  if (typeof window !== "undefined") {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  }
});

function commitBookings(updated: BookingRecord[]): BookingRecord[] {
  cacheWarmed = true;
  cachedBookings = updated;
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // Abaikan quota storage error
    }
    window.dispatchEvent(new Event(EVENT_BOOKING_UPDATED));
  }
  return updated;
}

export function hasBookingHydrated(): boolean {
  return bookingHydrated;
}

export async function ensureBookingHydrated(force = false): Promise<boolean> {
  if (typeof window === "undefined") return false;

  if (!isSupabaseConfigured()) {
    warmBookingsFromLocalStorage();
    bookingHydrated = true;
    return false;
  }

  if (!force && bookingHydrated && Date.now() - lastHydratedAt < BOOKING_TTL_MS) {
    return true;
  }
  if (!force && bookingHydrationPromise) return bookingHydrationPromise;

  bookingHydrationPromise = (async () => {
    try {
      const rows = await fetchAllBookingsFromSupabase();
      if (!rows) return false;
      bookingHydrated = true;
      lastHydratedAt = Date.now();
      commitBookings(rows);
      return true;
    } catch (err) {
      console.error("[bookingStore] Gagal menyinkronkan booking dari Supabase:", err);
      return false;
    } finally {
      bookingHydrationPromise = null;
    }
  })();

  return bookingHydrationPromise;
}

export function getStoredBookings(): BookingRecord[] {
  if (typeof window === "undefined") {
    return isSupabaseConfigured() ? [] : INITIAL_BOOKINGS;
  }

  warmBookingsFromLocalStorage();

  if (isSupabaseConfigured()) {
    if (!bookingHydrated || Date.now() - lastHydratedAt >= BOOKING_TTL_MS) {
      void ensureBookingHydrated();
    }
    return cachedBookings;
  }

  return cachedBookings.length > 0 ? cachedBookings : INITIAL_BOOKINGS;
}

export function getBookingByIdOrCode(idOrCode: string): BookingRecord | undefined {
  const list = getStoredBookings();
  const search = idOrCode.toLowerCase().trim();
  return list.find((b) => b.id.toLowerCase() === search || b.kode.toLowerCase() === search);
}

function upsertLocalBooking(booking: BookingRecord): BookingRecord[] {
  const list = getStoredBookings();
  const idx = list.findIndex(
    (b) => b.id === booking.id || b.kode.toLowerCase() === booking.kode.toLowerCase()
  );
  let updatedList: BookingRecord[];
  if (idx >= 0) {
    updatedList = [...list];
    updatedList[idx] = booking;
  } else {
    updatedList = [booking, ...list];
  }
  return commitBookings(updatedList);
}

export function saveOrUpdateBooking(booking: BookingRecord): void {
  if (typeof window === "undefined") return;
  try {
    upsertLocalBooking(booking);

    if (isSupabaseConfigured()) {
      void syncSaveBookingToSupabase(booking)
        .then(() => ensureBookingHydrated(true))
        .catch((err) => {
          console.error("[bookingStore] Gagal menyimpan booking ke Supabase:", err);
        });
    }
  } catch (err) {
    console.error("Failed to save booking to storage:", err);
  }
}

export async function saveOrUpdateBookingAsync(
  booking: BookingRecord,
  dpDiterimaSekarang?: number
): Promise<BookingRecord> {
  if (!isSupabaseConfigured()) {
    saveOrUpdateBooking(booking);
    return booking;
  }
  const saved = await syncSaveBookingToSupabase(booking, dpDiterimaSekarang);
  upsertLocalBooking(saved);
  void ensureBookingHydrated(true);
  return saved;
}

export async function cancelBookingAsync(bookingId: string, alasan: string): Promise<void> {
  if (!isSupabaseConfigured()) return;
  await syncCancelBookingInSupabase(bookingId, alasan);
  const list = getStoredBookings();
  const updated = list.map((b) =>
    b.id === bookingId
      ? {
          ...b,
          status: "dibatalkan" as const,
          dpStatus: b.dpNominal > 0 ? ("hangus" as const) : b.dpStatus,
          alasanPembatalan: alasan,
        }
      : b
  );
  commitBookings(updated);
  void ensureBookingHydrated(true);
}

export function deleteBookingFromStore(id: string): void {
  if (typeof window === "undefined") return;
  try {
    const list = getStoredBookings();
    const updated = list.filter((b) => b.id !== id);
    commitBookings(updated);

    if (isSupabaseConfigured()) {
      void syncDeleteBookingInSupabase(id)
        .then(() => ensureBookingHydrated(true))
        .catch((err) => {
          console.error("[bookingStore] Gagal menghapus booking di Supabase:", err);
        });
    }
  } catch (err) {
    console.error("Failed to delete booking:", err);
  }
}

export async function deleteBookingAsync(id: string): Promise<void> {
  if (!isSupabaseConfigured()) {
    deleteBookingFromStore(id);
    return;
  }
  await syncDeleteBookingInSupabase(id);
  const list = getStoredBookings();
  commitBookings(list.filter((b) => b.id !== id));
  void ensureBookingHydrated(true);
}

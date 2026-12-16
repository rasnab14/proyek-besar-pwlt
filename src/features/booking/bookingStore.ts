// components/booking/bookingStore.ts
/**
 * Shared storage layer for Booking records between Admin and Owner.
 * Ensures that changes made in "Catat Booking" or "Lanjutkan Draft" 
 * update the exact same record without duplication and synchronize across views.
 */

import { isSupabaseConfigured } from "@/lib/supabase/browser";
import { ensureBarangHydrated } from "@/features/barang/barangStore";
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

let bookingHydrated = false;
let bookingHydrationPromise: Promise<boolean> | null = null;
let cachedBookings: BookingRecord[] = isSupabaseConfigured() ? [] : INITIAL_BOOKINGS;

function commitBookings(updated: BookingRecord[]): BookingRecord[] {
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

  await ensureBarangHydrated(force);

  if (!isSupabaseConfigured()) {
    bookingHydrated = true;
    return false;
  }

  if (bookingHydrated && !force) return true;
  if (bookingHydrationPromise && !force) return bookingHydrationPromise;

  bookingHydrationPromise = (async () => {
    try {
      const rows = await fetchAllBookingsFromSupabase();
      if (!rows) return false;
      bookingHydrated = true;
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

  if (isSupabaseConfigured()) {
    if (!bookingHydrated) {
      void ensureBookingHydrated();
      return cachedBookings;
    }
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          cachedBookings = parsed;
          return cachedBookings;
        }
      }
    } catch {
      // Gunakan cache memori
    }
    return cachedBookings;
  }

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(INITIAL_BOOKINGS));
      return INITIAL_BOOKINGS;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : INITIAL_BOOKINGS;
  } catch {
    return INITIAL_BOOKINGS;
  }
}

export function getBookingByIdOrCode(idOrCode: string): BookingRecord | undefined {
  const list = getStoredBookings();
  const search = idOrCode.toLowerCase().trim();
  return list.find((b) => b.id.toLowerCase() === search || b.kode.toLowerCase() === search);
}

export function saveOrUpdateBooking(booking: BookingRecord): void {
  if (typeof window === "undefined") return;
  try {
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
    commitBookings(updatedList);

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
  await ensureBookingHydrated(true);
  return getBookingByIdOrCode(saved.id) || saved;
}

export async function cancelBookingAsync(bookingId: string, alasan: string): Promise<void> {
  if (!isSupabaseConfigured()) return;
  await syncCancelBookingInSupabase(bookingId, alasan);
  await ensureBookingHydrated(true);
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
  await ensureBookingHydrated(true);
}

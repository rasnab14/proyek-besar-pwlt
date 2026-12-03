import { Suspense } from "react";
import { LaporanPelangganContent } from "@/features/laporan";

export default function OwnerLaporanPelangganPage() {
  return (
    <Suspense fallback={<div className="main" />}>
      <LaporanPelangganContent />
    </Suspense>
  );
}

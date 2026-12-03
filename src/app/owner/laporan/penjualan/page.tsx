import { Suspense } from "react";
import { LaporanPenjualanContent } from "@/features/laporan";

export default function OwnerLaporanPenjualanPage() {
  return (
    <Suspense fallback={<div className="main" />}>
      <LaporanPenjualanContent />
    </Suspense>
  );
}

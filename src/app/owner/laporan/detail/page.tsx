import { Suspense } from "react";
import { DetailLaporanRouter } from "@/features/laporan";

export default function OwnerDetailLaporanPage() {
  return (
    <Suspense fallback={<div className="main" />}>
      <DetailLaporanRouter />
    </Suspense>
  );
}

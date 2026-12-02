// src/app/owner/pengeluaran/form/page.tsx
import { Suspense } from "react";
import { FormPengeluaranContent } from "@/features/pengeluaran";

export default function OwnerFormPengeluaranPage() {
  return (
    <Suspense fallback={<div className="main">Memuat formulir pengeluaran...</div>}>
      <FormPengeluaranContent role="owner" />
    </Suspense>
  );
}

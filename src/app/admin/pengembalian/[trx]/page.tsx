import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function AdminPengembalianTrxPage({
  params,
}: {
  params: Promise<{ trx: string }>;
}) {
  const { trx } = await params;
  redirect(`/admin/pengembalian?trx=${encodeURIComponent(trx)}`);
}

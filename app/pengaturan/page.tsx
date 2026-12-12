import type { Metadata } from "next";
import { AppShell } from "@/components/layout/AppShell";
import AdminRoleSettings from "@/components/admin/AdminRoleSettings";

export const metadata: Metadata = {
  title: "Pengaturan Peran",
  description: "Kelola akses pengguna inventaris BMN dengan aman.",
};

export const dynamic = "force-dynamic";

export default function PengaturanPage() {
  return (
    <AppShell bagian="Pengaturan Peran">
      <AdminRoleSettings />
    </AppShell>
  );
}

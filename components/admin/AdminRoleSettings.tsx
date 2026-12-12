"use client";

import { useEffect, useRef, useState } from "react";
import useSWR from "swr";
import AdminLoginDialog from "@/components/admin/AdminLoginDialog";

type InventoryRole = "admin" | "staff" | "none";
type SessionStatus = { authenticated: boolean };
type AdminUser = {
  id: string;
  email: string;
  role: InventoryRole;
  createdAt: string;
  lastSignInAt: string | null;
};
type UserPage = { users: AdminUser[]; page: number; hasMore: boolean };

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { cache: "no-store" });
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error(payload?.error || "Permintaan tidak dapat diproses.");
  return payload as T;
}

const roleLabels: Record<InventoryRole, string> = {
  admin: "Admin",
  staff: "Staf inventaris",
  none: "Tanpa akses inventaris",
};

export default function AdminRoleSettings() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [loginOpen, setLoginOpen] = useState(false);
  const [pendingUserId, setPendingUserId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");
  const autoOpenedLogin = useRef(false);

  const {
    data: session,
    error: sessionError,
    isLoading: sessionLoading,
    mutate: mutateSession,
  } = useSWR<SessionStatus>("/api/admin-role/session", fetchJson, { revalidateOnFocus: true });
  const isAuthenticated = session?.authenticated === true;
  const usersKey = isAuthenticated ? `/api/admin-role/users?page=${page}` : null;
  const {
    data: userPage,
    error: usersError,
    isLoading: usersLoading,
    mutate: mutateUsers,
  } = useSWR<UserPage>(usersKey, fetchJson, { keepPreviousData: true });

  useEffect(() => {
    if (!sessionLoading && session && !session.authenticated && !autoOpenedLogin.current) {
      autoOpenedLogin.current = true;
      setLoginOpen(true);
    }
  }, [session, sessionLoading]);

  const handleLoginSuccess = async () => {
    setNotice("");
    setActionError("");
    await mutateSession();
    setPage(1);
    setLoginOpen(false);
  };

  const handleLogout = async () => {
    setActionError("");
    const response = await fetch("/api/admin-role/session", { method: "DELETE" });
    if (!response.ok) {
      setActionError("Sesi admin tidak dapat diakhiri. Coba lagi.");
      return;
    }
    setLoginOpen(false);
    setNotice("");
    setPage(1);
    await mutateSession({ authenticated: false }, { revalidate: false });
  };

  const handleRoleChange = async (user: AdminUser, nextRole: InventoryRole) => {
    if (nextRole === user.role) return;

    const message = nextRole === "admin"
      ? `Berikan akses admin kepada ${user.email || "pengguna ini"}? Admin dapat mengelola peran dan menghapus hasil scan.`
      : nextRole === "none"
        ? `Hapus akses inventaris untuk ${user.email || "pengguna ini"}?`
        : `Ubah peran ${user.email || "pengguna ini"} menjadi staf inventaris?`;
    if (!window.confirm(message)) return;

    setPendingUserId(user.id);
    setNotice("");
    setActionError("");
    try {
      const response = await fetch(`/api/admin-role/users/${user.id}/role`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: nextRole }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.error || "Peran tidak dapat diperbarui.");

      setNotice(`Peran ${user.email || "pengguna"} berhasil diubah menjadi ${roleLabels[nextRole]}. Perubahan akses berlaku setelah token login pengguna diperbarui.`);
      await mutateUsers();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Peran tidak dapat diperbarui.");
    } finally {
      setPendingUserId(null);
    }
  };

  const visibleUsers = (userPage?.users ?? []).filter((user) =>
    user.email.toLocaleLowerCase("id-ID").includes(search.trim().toLocaleLowerCase("id-ID")),
  );

  return (
    <section className="mx-auto flex max-w-7xl flex-col gap-6 p-5 sm:p-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">Akses aplikasi</p>
          <h1 className="mt-2 text-balance text-3xl font-black tracking-tight text-foreground">Pengaturan Peran</h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
            Kelola siapa yang dapat mengakses inventaris dan siapa yang dapat mengatur peran pengguna.
          </p>
        </div>
        {isAuthenticated ? (
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="rounded-xl border border-border bg-surface px-4 py-2.5 text-sm font-semibold text-foreground transition hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            Keluar dari admin
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setLoginOpen(true)}
            className="rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            Masuk admin
          </button>
        )}
      </header>

      {!isAuthenticated ? (
        <div className="rounded-2xl border border-border bg-surface p-6 shadow-sm sm:p-8">
          <h2 className="text-lg font-bold text-foreground">Akses pengelola diperlukan</h2>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">
            Masuk menggunakan kredensial pengelola untuk melihat akun Supabase dan mengubah peran inventarisnya.
          </p>
          {sessionError && <p role="alert" className="mt-4 text-sm font-medium text-foreground">Status login belum dapat diperiksa. Coba muat ulang halaman.</p>}
          {sessionLoading && <p className="mt-4 text-sm text-muted">Memeriksa sesi...</p>}
        </div>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            {([
              ["Admin", "Dapat mengelola peran dan menghapus hasil scan."],
              ["Staf inventaris", "Dapat mengakses alur kerja inventaris."],
              ["Tanpa akses", "Tidak memiliki akses ke data inventaris."],
            ] as const).map(([title, description]) => (
              <article key={title} className="rounded-2xl border border-border bg-surface p-4">
                <h2 className="font-bold text-foreground">{title}</h2>
                <p className="mt-1 text-sm leading-relaxed text-muted">{description}</p>
              </article>
            ))}
          </div>

          {notice && <p role="status" className="rounded-xl border border-border bg-surface-muted px-4 py-3 text-sm text-foreground">{notice}</p>}
          {actionError && <p role="alert" className="rounded-xl border border-border bg-surface-muted px-4 py-3 text-sm font-medium text-foreground">{actionError}</p>}

          <section className="overflow-hidden rounded-2xl border border-border bg-surface shadow-sm" aria-labelledby="users-heading">
            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border p-4 sm:p-5">
              <div>
                <h2 id="users-heading" className="text-lg font-bold text-foreground">Pengguna Supabase</h2>
                <p className="mt-1 text-sm text-muted">Perubahan peran berlaku setelah pengguna memperbarui sesi login.</p>
              </div>
              <label className="w-full text-sm font-medium text-foreground sm:max-w-xs">
                Cari email pada halaman ini
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="nama@instansi.go.id"
                  className="mt-1.5 w-full rounded-xl border border-border bg-surface px-3 py-2.5 text-sm text-foreground placeholder:text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                />
              </label>
            </div>

            {usersError && <p role="alert" className="m-4 rounded-xl border border-border bg-surface-muted px-4 py-3 text-sm text-foreground">{usersError.message}</p>}
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-sm">
                <caption className="sr-only">Daftar akun Supabase dan peran inventaris</caption>
                <thead className="bg-surface-muted text-xs uppercase tracking-wider text-muted">
                  <tr>
                    <th scope="col" className="px-5 py-4">Akun</th>
                    <th scope="col" className="px-5 py-4">Terakhir masuk</th>
                    <th scope="col" className="px-5 py-4">Peran inventaris</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {visibleUsers.map((user) => (
                    <tr key={user.id}>
                      <td className="px-5 py-4">
                        <p className="font-semibold text-foreground">{user.email || "Email tidak tersedia"}</p>
                        <p className="mt-1 font-mono text-xs text-muted">ID {user.id}</p>
                      </td>
                      <td className="px-5 py-4 text-muted">
                        {user.lastSignInAt ? new Date(user.lastSignInAt).toLocaleString("id-ID") : "Belum pernah masuk"}
                      </td>
                      <td className="px-5 py-4">
                        <label className="sr-only" htmlFor={`role-${user.id}`}>Peran untuk {user.email || user.id}</label>
                        <select
                          id={`role-${user.id}`}
                          value={user.role}
                          disabled={pendingUserId === user.id || usersLoading}
                          onChange={(event) => void handleRoleChange(user, event.target.value as InventoryRole)}
                          className="w-full max-w-xs rounded-xl border border-border bg-surface px-3 py-2.5 text-sm font-medium text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          <option value="none">Tanpa akses inventaris</option>
                          <option value="staff">Staf inventaris</option>
                          <option value="admin">Admin</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                  {!usersLoading && visibleUsers.length === 0 && (
                    <tr>
                      <td colSpan={3} className="px-5 py-10 text-center text-muted">
                        {userPage?.users.length ? "Tidak ada akun yang cocok dengan pencarian." : "Belum ada akun Supabase pada halaman ini."}
                      </td>
                    </tr>
                  )}
                  {usersLoading && (
                    <tr>
                      <td colSpan={3} className="px-5 py-10 text-center text-muted">Memuat akun...</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between border-t border-border px-4 py-3 sm:px-5">
              <p className="text-sm text-muted">Halaman {page}{userPage?.hasMore ? " · ada halaman berikutnya" : ""}</p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                  disabled={page === 1 || usersLoading}
                  className="rounded-lg border border-border px-3 py-2 text-sm font-medium text-foreground transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Sebelumnya
                </button>
                <button
                  type="button"
                  onClick={() => setPage((current) => current + 1)}
                  disabled={!userPage?.hasMore || usersLoading}
                  className="rounded-lg border border-border px-3 py-2 text-sm font-medium text-foreground transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Berikutnya
                </button>
              </div>
            </div>
          </section>
        </>
      )}

      <AdminLoginDialog
        open={loginOpen && !isAuthenticated}
        onOpenChange={setLoginOpen}
        onSuccess={handleLoginSuccess}
      />
    </section>
  );
}

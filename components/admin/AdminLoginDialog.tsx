"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: () => Promise<void>;
};

export default function AdminLoginDialog({ open, onOpenChange, onSuccess }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitting(true);
    setMessage("");

    try {
      const response = await fetch("/api/admin-role/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.error || "Login tidak berhasil.");

      setPassword("");
      await onSuccess();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Login tidak berhasil.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="admin-login-title"
      onCancel={(event) => {
        event.preventDefault();
        onOpenChange(false);
      }}
      onClose={() => onOpenChange(false)}
      onClick={(event) => {
        if (event.target === event.currentTarget) onOpenChange(false);
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-border bg-surface p-0 text-foreground shadow-2xl backdrop:bg-foreground/40"
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-5 p-6 sm:p-8">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">Akses terbatas</p>
            <h2 id="admin-login-title" className="mt-2 text-2xl font-black tracking-tight">Masuk admin</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">Sesi pengelola berlaku selama 30 menit.</p>
          </div>
          <button
            type="button"
            aria-label="Tutup login admin"
            onClick={() => onOpenChange(false)}
            className="rounded-lg px-2 py-1 text-xl leading-none text-muted hover:bg-surface-muted hover:text-foreground"
          >
            ×
          </button>
        </div>

        <label className="text-sm font-semibold text-foreground">
          Username
          <input
            autoComplete="username"
            autoFocus
            required
            maxLength={64}
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            className="mt-2 w-full rounded-xl border border-border bg-surface px-3 py-3 font-normal text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          />
        </label>

        <label className="text-sm font-semibold text-foreground">
          Password
          <input
            type="password"
            autoComplete="current-password"
            required
            maxLength={256}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="mt-2 w-full rounded-xl border border-border bg-surface px-3 py-3 font-normal text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          />
        </label>

        {message && <p role="alert" className="rounded-xl border border-border bg-surface-muted px-3 py-2.5 text-sm text-foreground">{message}</p>}

        <div className="flex flex-wrap justify-end gap-3">
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="rounded-xl border border-border bg-surface px-4 py-2.5 text-sm font-semibold text-foreground hover:bg-surface-muted"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={submitting || !username || !password}
            className="rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? "Memeriksa..." : "Masuk"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

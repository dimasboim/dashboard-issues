"use client";

import { useActionState, useEffect, useRef } from "react";
import { addUserAction, type AddUserState } from "./actions";

const initialState: AddUserState = { error: null, created: false };

export default function AddUserForm() {
  const [state, formAction, pending] = useActionState(addUserAction, initialState);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.created) {
      formRef.current?.reset();
    }
  }, [state.created]);

  return (
    <div className="rounded-lg border border-black/10 bg-white p-8">
      <h1 className="mb-1 text-xl font-semibold text-gray-900">Tambah Pengguna</h1>
      <p className="mb-6 text-sm text-gray-500">
        Buat akun username &amp; password baru untuk anggota tim lain. Sesi
        kamu tidak akan terganti.
      </p>

      <form ref={formRef} action={formAction} className="space-y-4">
        <div>
          <label htmlFor="username" className="mb-1 block text-sm font-medium text-gray-700">
            Username
          </label>
          <input
            id="username"
            name="username"
            type="text"
            autoComplete="off"
            required
            className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-[var(--brand-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)]"
          />
        </div>

        <div>
          <label htmlFor="password" className="mb-1 block text-sm font-medium text-gray-700">
            Password
          </label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="new-password"
            required
            className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-[var(--brand-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)]"
          />
        </div>

        <div>
          <label
            htmlFor="confirmPassword"
            className="mb-1 block text-sm font-medium text-gray-700"
          >
            Konfirmasi Password
          </label>
          <input
            id="confirmPassword"
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            required
            className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-[var(--brand-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)]"
          />
        </div>

        {state.error && <p className="text-sm text-red-600">{state.error}</p>}
        {state.created && (
          <p className="text-sm text-green-700">Pengguna berhasil dibuat.</p>
        )}

        <button
          type="submit"
          disabled={pending}
          className="w-full rounded-md bg-[var(--brand-primary)] px-3 py-2 text-sm font-medium text-white hover:bg-[var(--brand-primary-hover)] disabled:opacity-60"
        >
          {pending ? "Memproses..." : "Buat pengguna"}
        </button>
      </form>
    </div>
  );
}

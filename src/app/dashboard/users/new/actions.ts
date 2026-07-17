"use server";

import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const USERNAME_RE = /^[a-zA-Z0-9_]{3,20}$/;

// Supabase Auth is email-based, so each username maps to a synthetic
// email under a private domain that nobody actually sends mail to.
function usernameToEmail(username: string) {
  return `${username.toLowerCase()}@users.dashboard.local`;
}

export type AddUserState = { error: string | null; created: boolean };

// Hanya bisa dipanggil oleh user yang sudah login (halaman ini ada di
// bawah /dashboard, dilindungi proxy.ts). Sengaja TIDAK login-kan otomatis
// sebagai user baru — supaya sesi admin yang sedang menambahkan pengguna
// tidak ikut tergantikan.
export async function addUserAction(
  _prevState: AddUserState,
  formData: FormData,
): Promise<AddUserState> {
  const supabase = await createClient();
  const {
    data: { user: currentUser },
  } = await supabase.auth.getUser();

  if (!currentUser) {
    return { error: "Sesi berakhir, silakan login ulang.", created: false };
  }

  const username = String(formData.get("username") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const confirmPassword = String(formData.get("confirmPassword") ?? "");

  if (!USERNAME_RE.test(username)) {
    return {
      error: "Username harus 3-20 karakter, hanya huruf/angka/underscore.",
      created: false,
    };
  }
  if (password.length < 8) {
    return { error: "Password minimal 8 karakter.", created: false };
  }
  if (password !== confirmPassword) {
    return { error: "Konfirmasi password tidak cocok.", created: false };
  }

  const admin = createAdminClient();

  const { data: existing } = await admin
    .from("profiles")
    .select("id")
    .eq("username", username.toLowerCase())
    .maybeSingle();

  if (existing) {
    return { error: "Username sudah dipakai.", created: false };
  }

  const email = usernameToEmail(username);

  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });

  if (createError || !created.user) {
    return { error: "Gagal membuat akun. Coba lagi.", created: false };
  }

  const { error: profileError } = await admin.from("profiles").insert({
    id: created.user.id,
    username: username.toLowerCase(),
  });

  if (profileError) {
    await admin.auth.admin.deleteUser(created.user.id);
    return { error: "Gagal membuat akun. Coba lagi.", created: false };
  }

  return { error: null, created: true };
}

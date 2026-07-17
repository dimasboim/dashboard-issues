"use server";

import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export async function loginAction(
  _prevState: { error: string | null },
  formData: FormData,
): Promise<{ error: string | null }> {
  const username = String(formData.get("username") ?? "")
    .trim()
    .toLowerCase();
  const password = String(formData.get("password") ?? "");

  if (!username || !password) {
    return { error: "Username dan password wajib diisi." };
  }

  const admin = createAdminClient();
  const { data: profile } = await admin
    .from("profiles")
    .select("id")
    .eq("username", username)
    .maybeSingle();

  // Generic error either way so login can't be used to enumerate
  // which usernames exist.
  const genericError = { error: "Username atau password salah." };

  if (!profile) {
    return genericError;
  }

  const {
    data: { user },
  } = await admin.auth.admin.getUserById(profile.id);

  if (!user?.email) {
    return genericError;
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: user.email,
    password,
  });

  if (error) {
    return genericError;
  }

  redirect("/dashboard");
}

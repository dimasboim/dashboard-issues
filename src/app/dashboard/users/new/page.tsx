import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import Logo from "@/components/Logo";
import AddUserForm from "./AddUserForm";

export default async function NewUserPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  return (
    <main className="min-h-screen bg-[var(--background)]">
      <div style={{ background: "var(--brand-gradient)" }} className="h-1" />
      <header className="flex items-center justify-between border-b border-black/10 bg-white px-6 py-4">
        <div className="flex items-center gap-4">
          <Logo height={28} />
          <div>
            <Link href="/dashboard" className="text-sm text-gray-500 hover:underline">
              ← Kembali ke dashboard
            </Link>
            <p className="font-medium text-gray-900">Tambah Pengguna</p>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-sm px-6 py-8">
        <AddUserForm />
      </div>
    </main>
  );
}

import { createClient as createSupabaseClient } from "@supabase/supabase-js";

// Server-only client using the secret key. Bypasses Row Level Security,
// so it must never be imported from client components and the secret
// key must never be exposed with a NEXT_PUBLIC_ prefix.
export function createAdminClient() {
  return createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SECRET_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } },
  );
}

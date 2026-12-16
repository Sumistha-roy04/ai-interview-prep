import { createBrowserClient } from "@supabase/ssr";
import { supabaseConfig } from "@/lib/env";

export function createClient() {
  if (!supabaseConfig) return null;
  return createBrowserClient(supabaseConfig.url, supabaseConfig.key);
}

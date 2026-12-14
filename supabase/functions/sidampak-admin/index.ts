import { createClient } from "npm:@supabase/supabase-js@2";
import { createAdminHandler } from "./admin.js";

const db = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false, autoRefreshToken: false } },
);

Deno.serve(createAdminHandler(
  db,
  Deno.env.get("ADMIN_TOKEN_SECRET"),
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  Deno.env.get("REVIEWER_TOKEN_SECRET"),
));

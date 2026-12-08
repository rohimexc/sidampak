import { createClient } from "npm:@supabase/supabase-js@2";
import { createReviewerHandler } from "./reviewer.js";

const db = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false, autoRefreshToken: false } },
);

Deno.serve(createReviewerHandler(db, Deno.env.get("REVIEWER_TOKEN_SECRET")));

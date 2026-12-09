import { createClient } from "@supabase/supabase-js";
import {
  fetchSavedLinkedInJobs,
  SnapshotError,
} from "../_shared/linkedin-saved-snapshot.ts";

const db = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false, autoRefreshToken: false } },
);

async function matches(a: string, b: string) {
  if (!a || !b) return false;
  const bytes = new TextEncoder();
  const [x, y] = await Promise.all(
    [a, b].map(
      async (s) =>
        new Uint8Array(await crypto.subtle.digest("SHA-256", bytes.encode(s))),
    ),
  );
  return x.reduce((diff, value, i) => diff | (value ^ y[i]), 0) === 0;
}

Deno.serve(async (req) => {
  const reply = (status: number, body: unknown) =>
    Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
  if (req.method !== "POST") return reply(405, { code: "method" });
  if (
    !(await matches(
      req.headers.get("x-sync-key") ?? "",
      Deno.env.get("LINKEDIN_SAVED_CRON_KEY") ?? "",
    ))
  )
    return reply(401, { code: "unauthorized" });

  const user = Deno.env.get("LINKEDIN_SAVED_OWNER_ID")?.trim();
  const token = Deno.env.get("LINKEDIN_SAVED_ACCESS_TOKEN")?.trim();
  if (
    !user ||
    !token ||
    !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(user)
  )
    return reply(503, { code: "unconfigured" });
  const owner = await db.auth.admin.getUserById(user);
  if (owner.error || !owner.data.user || owner.data.user.is_anonymous)
    return reply(503, { code: "owner_unavailable" });

  try {
    const jobs = await fetchSavedLinkedInJobs(token);
    const { data, error } = await db.rpc("ingest_linkedin_saved_jobs", {
      p_user: user,
      p_jobs: jobs,
    });
    if (error) return reply(500, { code: "write_failed" });
    return reply(200, { added: data });
  } catch (error) {
    const status = error instanceof SnapshotError ? error.code : "source";
    const saved = await db.from("linkedin_saved_sync_state").upsert(
      {
        user_id: user,
        status,
        last_attempt_at: new Date().toISOString(),
      },
      { onConflict: "user_id" },
    );
    return reply(saved.error ? 500 : 502, {
      code: saved.error ? "write_failed" : status,
    });
  }
});

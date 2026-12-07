// Personal calendar-subscription links (/ics?feed=…).
//
// A feed token is `<person uuid>.<32 hex>` where the hex is an HMAC of the
// person id and the feed version, keyed with the service-role key (never
// leaves the server). Nothing secret is stored, so the app can show the link
// again; bumping calendar_feeds.version revokes every older link.
//
// A feed token only opens the ICS feed — it is NOT an access token and is
// refused everywhere else.

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { HttpError } from "./http.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

async function mac(personId: string, version: number): Promise<string> {
  const secret = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!secret) throw new HttpError(503, "feeds are not configured");
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`feed:${personId}:${version}`));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 32);
}

function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function feedToken(personId: string, version: number): Promise<string> {
  return `${personId}.${await mac(personId, version)}`;
}

/** The current feed version for a person, creating the row on first use. */
export async function currentFeedVersion(db: SupabaseClient, personId: string): Promise<number> {
  const { data } = await db.from("calendar_feeds").select("version").eq("person_id", personId).maybeSingle();
  if (data) return data.version as number;
  const { data: created, error } = await db
    .from("calendar_feeds")
    .upsert({ person_id: personId }, { onConflict: "person_id", ignoreDuplicates: true })
    .select("version")
    .maybeSingle();
  if (error) throw new HttpError(500, "could not create feed");
  if (created) return created.version as number;
  // Lost a race with another request: read what it wrote.
  const { data: again } = await db.from("calendar_feeds").select("version").eq("person_id", personId).single();
  return again!.version as number;
}

/** Revokes every link of this person and returns the new version. */
export async function rotateFeed(db: SupabaseClient, personId: string): Promise<number> {
  const version = await currentFeedVersion(db, personId);
  const { data, error } = await db
    .from("calendar_feeds")
    .update({ version: version + 1, rotated_at: new Date().toISOString() })
    .eq("person_id", personId)
    .select("version")
    .single();
  if (error) throw new HttpError(500, "could not rotate feed");
  return data.version as number;
}

/** Checks a feed token; returns the person it belongs to (must be active). */
export async function personFromFeed(
  db: SupabaseClient,
  token: string,
): Promise<{ id: string; full_name: string }> {
  const [personId, sig] = token.split(".");
  if (!personId || !sig || !UUID.test(personId)) throw new HttpError(401, "invalid feed link");
  const { data: feed } = await db.from("calendar_feeds").select("version").eq("person_id", personId).maybeSingle();
  if (!feed || !sameText(sig, await mac(personId, feed.version as number))) {
    throw new HttpError(401, "invalid feed link");
  }
  const { data: person } = await db.from("people").select("id, full_name, active").eq("id", personId).maybeSingle();
  if (!person || person.active === false) throw new HttpError(403, "inactive person");
  // Best effort: lets the admin see which links are still in use.
  await db.from("calendar_feeds").update({ last_used_at: new Date().toISOString() }).eq("person_id", personId);
  return { id: person.id as string, full_name: person.full_name as string };
}

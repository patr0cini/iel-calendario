// /feeds — the signed-in person's calendar-subscription link.
//   GET          -> { token }   (same link every time, until rotated)
//   POST /reset  -> { token }   (new link; every older one stops working)
//
// Needs a personal sign-in (Microsoft or Google): a ministry link has no person
// behind it, so it cannot own a personal feed.

import { serviceClient } from "../_shared/supabase.ts";
import { requireIdentity } from "../_shared/identity.ts";
import { enforceRateLimit } from "../_shared/ratelimit.ts";
import { writeAudit } from "../_shared/audit.ts";
import { currentFeedVersion, feedToken, rotateFeed } from "../_shared/feeds.ts";
import { HttpError, errorResponse, jsonResponse, pathSegments, preflight } from "../_shared/http.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return preflight(req);
  try {
    const identity = await requireIdentity(req);
    enforceRateLimit(identity.rateKey);
    if (!identity.personId) {
      throw new HttpError(403, "Entra com Microsoft ou Google para teres o teu link pessoal.");
    }
    const db = serviceClient();
    const seg = pathSegments(req, "feeds");

    if (req.method === "GET" && seg.length === 0) {
      const version = await currentFeedVersion(db, identity.personId);
      return jsonResponse(req, 200, { token: await feedToken(identity.personId, version) });
    }

    if (req.method === "POST" && seg.length === 1 && seg[0] === "reset") {
      const version = await rotateFeed(db, identity.personId);
      await writeAudit(db, identity, {
        action: "update",
        entity: "calendar_feeds",
        entityId: identity.personId,
        after: { version }, // never the link itself
        ministryId: identity.ministryId,
      });
      return jsonResponse(req, 200, { token: await feedToken(identity.personId, version) });
    }

    throw new HttpError(405, "method not allowed");
  } catch (err) {
    return errorResponse(req, err);
  }
});

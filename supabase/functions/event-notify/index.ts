// /event-notify — tell a ministry's members about an event, by email.
//   GET  ?ministry={id}[&event={id}] -> { enabled, recipients[] }
//        Members of that ministry (name, whether they have an email, whether
//        they were notified about this event before). Never returns addresses.
//   POST { event_id, person_ids[], kind } -> { sent, without_email }
//        kind: novo | alterado | cancelado | apagado. The app calls it right
//        after saving (or just before deleting) the event.
//
// Only who may edit the event may notify about it, and only members of the
// event's ministry can be recipients — the app cannot be used to email anyone.

import { serviceClient } from "../_shared/supabase.ts";
import { requireIdentity } from "../_shared/identity.ts";
import { assertMinistryWrite } from "../_shared/authz.ts";
import { enforceRateLimit } from "../_shared/ratelimit.ts";
import { writeAudit } from "../_shared/audit.ts";
import { mailEnabled, sendMail } from "../_shared/mail.ts";
import { PRODID, UID_DOMAIN, addDays, allDayRange, dateOnly, esc as icsEsc, fold, utcStamp } from "../_shared/ical.ts";
import { HttpError, errorResponse, jsonResponse, preflight, readJson } from "../_shared/http.ts";

const APP_URL = "https://app.iel.pt";
const MAX_RECIPIENTS = 300;
const KINDS = ["novo", "alterado", "cancelado", "apagado"] as const;
type Kind = (typeof KINDS)[number];

interface NotifyInput {
  event_id?: string;
  person_ids?: string[];
  kind?: Kind;
}

interface EventRow {
  id: string;
  ministry_id: string;
  title: string;
  description: string | null;
  starts_at: string;
  ends_at: string;
  all_day: boolean;
  location: string | null;
  status: string;
}

interface Member {
  person_id: string;
  name: string;
  email: string | null;
}

function html(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

const dayFmt = new Intl.DateTimeFormat("pt-PT", {
  timeZone: "Europe/Lisbon",
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});
const timeFmt = new Intl.DateTimeFormat("pt-PT", { timeZone: "Europe/Lisbon", hour: "2-digit", minute: "2-digit" });
const shortFmt = new Intl.DateTimeFormat("pt-PT", { timeZone: "Europe/Lisbon", day: "2-digit", month: "2-digit" });

function when(e: EventRow): string {
  const start = new Date(e.starts_at);
  const end = new Date(e.ends_at);
  if (e.all_day) {
    const { first, last } = allDayRange(e.starts_at, e.ends_at);
    const d = (day: string) => dayFmt.format(new Date(`${day}T12:00:00Z`));
    return first === last ? `${d(first)} (dia inteiro)` : `${d(first)} a ${d(last)}`;
  }
  const sameDay = dayFmt.format(start) === dayFmt.format(end);
  return sameDay
    ? `${dayFmt.format(start)}, ${timeFmt.format(start)}–${timeFmt.format(end)}`
    : `${dayFmt.format(start)}, ${timeFmt.format(start)} a ${dayFmt.format(end)}, ${timeFmt.format(end)}`;
}

const SUBJECT: Record<Kind, string> = {
  novo: "Novo evento",
  alterado: "Evento alterado",
  cancelado: "Evento cancelado",
  apagado: "Evento cancelado",
};

const INTRO: Record<Kind, string> = {
  novo: "Foi marcado um novo evento",
  alterado: "Um evento foi alterado",
  cancelado: "Um evento foi cancelado",
  apagado: "Um evento foi cancelado",
};

function icsFor(e: EventRow, kind: Kind, ministryName: string): string {
  const cancelled = kind === "cancelado" || kind === "apagado" || e.status === "cancelada";
  const now = new Date().toISOString();
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    `PRODID:${PRODID}`,
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${e.id}@${UID_DOMAIN}`,
    `DTSTAMP:${utcStamp(now)}`,
    // Later notifications must win over earlier ones in the calendar app.
    `SEQUENCE:${Math.floor(Date.now() / 1000) - 1_700_000_000}`,
  ];
  if (e.all_day) {
    const { first, last } = allDayRange(e.starts_at, e.ends_at);
    lines.push(`DTSTART;VALUE=DATE:${dateOnly(first)}`);
    lines.push(`DTEND;VALUE=DATE:${dateOnly(addDays(last, 1))}`);
  } else {
    lines.push(`DTSTART:${utcStamp(e.starts_at)}`);
    lines.push(`DTEND:${utcStamp(e.ends_at)}`);
  }
  lines.push(`SUMMARY:${icsEsc(`${e.title} (${ministryName})`)}`);
  if (e.location) lines.push(`LOCATION:${icsEsc(e.location)}`);
  if (e.description) lines.push(`DESCRIPTION:${icsEsc(e.description)}`);
  lines.push(`STATUS:${cancelled ? "CANCELLED" : e.status === "proposta" ? "TENTATIVE" : "CONFIRMED"}`);
  lines.push("END:VEVENT", "END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}

function bodyFor(e: EventRow, kind: Kind, ministryName: string, senderName: string | null): string {
  const cancelled = kind === "cancelado" || kind === "apagado";
  const row = (k: string, v: string) =>
    `<tr><td style="padding:4px 12px 4px 0;color:#6b7280;vertical-align:top">${k}</td><td style="padding:4px 0">${v}</td></tr>`;
  const rows = [
    row("Ministério", html(ministryName)),
    row("Quando", html(when(e))),
    e.location ? row("Local", html(e.location)) : "",
    e.status === "proposta" && !cancelled ? row("Estado", "Proposta (ainda por confirmar)") : "",
  ].join("");
  const description = e.description
    ? `<p style="white-space:pre-wrap;margin:16px 0 0">${html(e.description)}</p>`
    : "";
  const addHint = cancelled
    ? "Se já tinhas este evento no teu calendário, abre o anexo para o marcar como cancelado."
    : "Abre o anexo <b>evento.ics</b> para o acrescentar ao teu calendário.";
  return `<!DOCTYPE html><html><body style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#1f2937;line-height:1.5">
<p style="margin:0 0 4px;color:#6b7280">${INTRO[kind]}${senderName ? ` por ${html(senderName)}` : ""}:</p>
<h2 style="margin:0 0 12px;font-size:20px${cancelled ? ";text-decoration:line-through" : ""}">${html(e.title)}</h2>
<table style="border-collapse:collapse;font-size:15px">${rows}</table>
${description}
<p style="margin:20px 0 0;font-size:14px;color:#4b5563">${addHint}</p>
<p style="margin:12px 0 0"><a href="${APP_URL}/" style="color:#4f46e5">Abrir o Calendário IEL</a></p>
<p style="margin:24px 0 0;font-size:12px;color:#9ca3af">Recebeste este email por fazeres parte do ministério ${html(ministryName)} na Igreja Evangélica de Lisboa.</p>
</body></html>`;
}

async function membersOf(db: ReturnType<typeof serviceClient>, ministryId: string): Promise<Member[]> {
  const { data, error } = await db
    .from("ministry_members")
    .select("person_id, people!inner(full_name, email, email_alt, active)")
    .eq("ministry_id", ministryId);
  if (error) throw new HttpError(500, error.message);
  const rows = (data ?? []) as unknown as {
    person_id: string;
    people: { full_name: string; email: string | null; email_alt: string | null; active: boolean };
  }[];
  return rows
    .filter((r) => r.people.active !== false)
    .map((r) => ({
      person_id: r.person_id,
      name: r.people.full_name,
      email: (r.people.email?.trim() || r.people.email_alt?.trim() || null)?.toLowerCase() ?? null,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "pt"));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return preflight(req);
  try {
    const identity = await requireIdentity(req);
    enforceRateLimit(identity.rateKey);
    const db = serviceClient();
    const url = new URL(req.url);

    if (req.method === "GET") {
      const ministryId = url.searchParams.get("ministry");
      if (!ministryId) throw new HttpError(400, "ministry is required");
      assertMinistryWrite(identity, ministryId);
      const members = await membersOf(db, ministryId);
      const eventId = url.searchParams.get("event");
      const before = new Set<string>();
      if (eventId) {
        const { data } = await db.from("event_notifications").select("person_id").eq("event_id", eventId);
        for (const r of data ?? []) if (r.person_id) before.add(r.person_id as string);
      }
      return jsonResponse(req, 200, {
        enabled: mailEnabled,
        recipients: members.map((m) => ({
          person_id: m.person_id,
          name: m.name,
          has_email: m.email !== null,
          notified_before: before.has(m.person_id),
        })),
      });
    }

    if (req.method === "POST") {
      const body = await readJson<NotifyInput>(req);
      if (!body.event_id) throw new HttpError(400, "event_id is required");
      if (!body.kind || !KINDS.includes(body.kind)) throw new HttpError(400, "invalid kind");
      const ids = [...new Set(body.person_ids ?? [])];
      if (ids.length === 0) throw new HttpError(400, "Escolhe pelo menos uma pessoa.");
      if (ids.length > MAX_RECIPIENTS) throw new HttpError(400, "Demasiadas pessoas.");

      const { data: event } = await db.from("events").select("*").eq("id", body.event_id).maybeSingle();
      if (!event) throw new HttpError(404, "event not found");
      const e = event as EventRow;
      assertMinistryWrite(identity, e.ministry_id);

      const members = await membersOf(db, e.ministry_id);
      const byId = new Map(members.map((m) => [m.person_id, m]));
      const chosen = ids.map((id) => byId.get(id)).filter((m): m is Member => m !== undefined);
      if (chosen.length !== ids.length) throw new HttpError(400, "Só se pode avisar membros deste ministério.");
      const withEmail = chosen.filter((m) => m.email);
      const withoutEmail = chosen.filter((m) => !m.email).map((m) => m.name);
      if (withEmail.length === 0) throw new HttpError(400, "Nenhuma das pessoas escolhidas tem email.");

      const { data: ministry } = await db.from("ministries").select("name").eq("id", e.ministry_id).single();
      const ministryName = (ministry?.name as string) ?? "";

      let replyTo: { name: string | null; address: string } | null = null;
      if (identity.personId) {
        const { data: me } = await db.from("people").select("email, email_alt").eq("id", identity.personId).maybeSingle();
        const address = (me?.email as string | null)?.trim() || (me?.email_alt as string | null)?.trim();
        if (address) replyTo = { name: identity.displayName, address };
      }

      const date = shortFmt.format(new Date(e.starts_at));
      await sendMail({
        bcc: [...new Set(withEmail.map((m) => m.email!))],
        subject: `${SUBJECT[body.kind]}: ${e.title} — ${date}`,
        html: bodyFor(e, body.kind, ministryName, identity.displayName),
        replyTo,
        attachment: { name: "evento.ics", contentType: "text/calendar; charset=utf-8", content: icsFor(e, body.kind, ministryName) },
      });

      await db.from("event_notifications").insert(
        withEmail.map((m) => ({
          event_id: e.id,
          event_title: e.title,
          person_id: m.person_id,
          kind: body.kind,
          sent_by: identity.personId,
        })),
      );
      await writeAudit(db, identity, {
        action: "create",
        entity: "event_notifications",
        entityId: e.id,
        after: { kind: body.kind, recipients: withEmail.length }, // no addresses in the log
        ministryId: e.ministry_id,
      });
      return jsonResponse(req, 200, { sent: withEmail.length, without_email: withoutEmail });
    }

    throw new HttpError(405, "method not allowed");
  } catch (err) {
    return errorResponse(req, err);
  }
});

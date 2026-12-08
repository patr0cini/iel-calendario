// Outgoing email through Microsoft 365 (Graph sendMail), from the church's own
// mailbox (MAIL_SENDER, e.g. calendario@iel.pt).
//
// Uses a dedicated Entra app with the *application* permission Mail.Send,
// restricted in Exchange to MAIL_SENDER only, so the secret below cannot send
// as anyone else. Secrets live in Supabase, never in the repository:
//   MAIL_CLIENT_ID, MAIL_CLIENT_SECRET, MAIL_SENDER (+ MS_TENANT_ID)

import { HttpError } from "./http.ts";

const TENANT = Deno.env.get("MS_TENANT_ID") ?? "";
const CLIENT_ID = Deno.env.get("MAIL_CLIENT_ID") ?? "";
const CLIENT_SECRET = Deno.env.get("MAIL_CLIENT_SECRET") ?? "";
export const MAIL_SENDER = Deno.env.get("MAIL_SENDER") ?? "";

export const mailEnabled = Boolean(TENANT && CLIENT_ID && CLIENT_SECRET && MAIL_SENDER);

let cached: { token: string; until: number } | null = null;

async function graphToken(): Promise<string> {
  if (cached && cached.until > Date.now() + 60_000) return cached.token;
  const res = await fetch(`https://login.microsoftonline.com/${TENANT}/oauth2/v2.0/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: CLIENT_ID,
      client_secret: CLIENT_SECRET.trim(),
      scope: "https://graph.microsoft.com/.default",
      grant_type: "client_credentials",
    }),
  });
  if (!res.ok) {
    // Entra's error codes (e.g. AADSTS7000215 = wrong secret value) — never the secret itself.
    const detail = await res.json().catch(() => ({}));
    // Shape only, never the value: a GUID here means the secret's ID was saved instead of its value.
    const looksLikeId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(CLIENT_SECRET.trim());
    console.error("graph token failed", res.status, `secret len=${CLIENT_SECRET.length} looksLikeId=${looksLikeId} padded=${CLIENT_SECRET !== CLIENT_SECRET.trim()}`, detail.error, detail.error_codes, String(detail.error_description ?? "").split("\r\n")[0]);
    throw new HttpError(502, "O Microsoft 365 recusou a autenticação do envio de emails.");
  }
  const data = await res.json();
  cached = { token: data.access_token, until: Date.now() + Number(data.expires_in ?? 3000) * 1000 };
  return cached.token;
}

export interface MailInput {
  /** Everyone goes in Bcc: recipients never see each other's addresses. */
  bcc: string[];
  subject: string;
  html: string;
  replyTo?: { name: string | null; address: string } | null;
  attachment?: { name: string; contentType: string; content: string } | null;
}

function toBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

/** One message, all recipients in Bcc (Exchange allows up to 500 per message). */
export async function sendMail(m: MailInput): Promise<void> {
  if (!mailEnabled) throw new HttpError(503, "O envio de emails ainda não está configurado.");
  const message = {
    subject: m.subject,
    body: { contentType: "HTML", content: m.html },
    toRecipients: [{ emailAddress: { address: MAIL_SENDER } }],
    bccRecipients: m.bcc.map((address) => ({ emailAddress: { address } })),
    ...(m.replyTo && { replyTo: [{ emailAddress: { name: m.replyTo.name ?? undefined, address: m.replyTo.address } }] }),
    ...(m.attachment && {
      attachments: [
        {
          "@odata.type": "#microsoft.graph.fileAttachment",
          name: m.attachment.name,
          contentType: m.attachment.contentType,
          contentBytes: toBase64(m.attachment.content),
        },
      ],
    }),
  };
  const res = await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(MAIL_SENDER)}/sendMail`, {
    method: "POST",
    headers: { Authorization: `Bearer ${await graphToken()}`, "Content-Type": "application/json" },
    body: JSON.stringify({ message, saveToSentItems: true }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    console.error("sendMail failed", res.status, detail.slice(0, 300));
    throw new HttpError(502, "O Microsoft 365 não aceitou o email.");
  }
}

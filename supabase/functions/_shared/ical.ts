// iCalendar (RFC 5545) helpers shared by the ICS feed and the event emails.

export const PRODID = "-//IEL Calendario//PT";
export const UID_DOMAIN = "iel-calendario";

// RFC 5545 text escaping.
export function esc(text: string): string {
  return text
    .replaceAll("\\", "\\\\")
    .replaceAll(";", "\\;")
    .replaceAll(",", "\\,")
    .replaceAll(/\r?\n/g, "\\n");
}

// RFC 5545 line folding: max 75 octets per line, continuation prefixed by space.
export function fold(line: string): string {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out: string[] = [];
  let current = "";
  let currentLen = 0;
  const limit = () => (out.length === 0 ? 75 : 74); // continuations start with a space
  for (const ch of line) {
    const chLen = new TextEncoder().encode(ch).length;
    if (currentLen + chLen > limit()) {
      out.push(current);
      current = "";
      currentLen = 0;
    }
    current += ch;
    currentLen += chLen;
  }
  if (current) out.push(current);
  return out.join("\r\n ");
}

export function utcStamp(iso: string): string {
  return new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

export function dateOnly(iso: string): string {
  return iso.slice(0, 10).replaceAll("-", "");
}

export function addDays(dateIso: string, days: number): string {
  const d = new Date(`${dateIso.slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const lisbonDayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Lisbon", year: "numeric", month: "2-digit", day: "2-digit" });
const lisbonTimeFmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Lisbon", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** The calendar day (YYYY-MM-DD) of an instant, in Lisbon. */
export function lisbonDate(iso: string): string {
  return lisbonDayFmt.format(new Date(iso));
}

/**
 * First and last day of an all-day event. Stored instants vary (Lisbon
 * midnight, UTC midnight, an exclusive end at the next midnight), so read
 * them as Lisbon days and drop an end that falls exactly on a later midnight.
 */
export function allDayRange(startsAt: string, endsAt: string): { first: string; last: string } {
  const first = lisbonDate(startsAt);
  let last = lisbonDate(endsAt);
  if (last > first && lisbonTimeFmt.format(new Date(endsAt)) === "00:00") last = addDays(last, -1);
  return { first, last: last < first ? first : last };
}

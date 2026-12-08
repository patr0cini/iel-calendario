import { useEffect, useState } from "react";

import { apiFetch } from "../lib/api";

export interface NotifyRecipient {
  person_id: string;
  name: string;
  has_email: boolean;
  notified_before: boolean;
}

interface NotifyPickerProps {
  ministryId: string;
  eventId?: string;
  /** The chosen people (empty = nobody). */
  value: string[];
  onChange: (personIds: string[]) => void;
}

type Mode = "none" | "all" | "pick";

// "Avisar por email": nobody (default), every member of the event's ministry,
// or a hand-picked few. When editing an event that was announced before, the
// people told last time come pre-selected so they hear about the change.
export function NotifyPicker({ ministryId, eventId, value, onChange }: NotifyPickerProps) {
  const [recipients, setRecipients] = useState<NotifyRecipient[] | null>(null);
  const [enabled, setEnabled] = useState(true);
  const [failed, setFailed] = useState(false);
  const [mode, setMode] = useState<Mode>("none");

  useEffect(() => {
    if (!ministryId) return;
    let cancelled = false;
    setRecipients(null);
    setFailed(false);
    const q = `/event-notify?ministry=${encodeURIComponent(ministryId)}${eventId ? `&event=${encodeURIComponent(eventId)}` : ""}`;
    apiFetch<{ enabled: boolean; recipients: NotifyRecipient[] }>(q)
      .then((r) => {
        if (cancelled) return;
        setEnabled(r.enabled);
        setRecipients(r.recipients);
        const before = r.recipients.filter((p) => p.notified_before && p.has_email).map((p) => p.person_id);
        if (before.length > 0) {
          setMode("pick");
          onChange(before);
        } else {
          setMode("none");
          onChange([]);
        }
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
    // onChange is a state setter from the parent; reload only when the target changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ministryId, eventId]);

  if (failed) return null; // no permission on this ministry or offline: just don't offer it
  if (!recipients) return <p className="text-xs text-zinc-400">A carregar quem avisar…</p>;
  if (!enabled) return <p className="text-xs text-zinc-400">Os avisos por email ainda não estão configurados.</p>;
  if (recipients.length === 0) return <p className="text-xs text-zinc-400">Este ministério ainda não tem membros para avisar.</p>;

  const withEmail = recipients.filter((p) => p.has_email);
  const choose = (m: Mode) => {
    setMode(m);
    if (m === "none") onChange([]);
    if (m === "all") onChange(withEmail.map((p) => p.person_id));
    if (m === "pick") onChange(value.length > 0 ? value : []);
  };
  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);

  const pill = (m: Mode, label: string) => (
    <button
      type="button"
      onClick={() => choose(m)}
      className={
        "rounded-full border px-3 py-1 text-xs font-medium transition-colors " +
        (mode === m
          ? "border-indigo-600 bg-indigo-600 text-white"
          : "border-zinc-900/10 text-zinc-600 hover:bg-zinc-900/5 dark:border-white/15 dark:text-zinc-300 dark:hover:bg-white/10")
      }
      aria-pressed={mode === m}
    >
      {label}
    </button>
  );

  return (
    <div>
      <div className="flex flex-wrap gap-1.5">
        {pill("none", "Ninguém")}
        {pill("all", `Todos (${withEmail.length})`)}
        {pill("pick", "Escolher")}
      </div>

      {mode === "pick" && (
        <ul className="mt-2 max-h-48 space-y-0.5 overflow-y-auto rounded-lg border border-zinc-900/10 p-2 dark:border-white/15">
          {recipients.map((p) => (
            <li key={p.person_id}>
              <label className={"flex items-center gap-2 rounded px-1 py-0.5 text-sm " + (p.has_email ? "" : "opacity-50")}>
                <input
                  type="checkbox"
                  className="h-4 w-4"
                  disabled={!p.has_email}
                  checked={value.includes(p.person_id)}
                  onChange={() => toggle(p.person_id)}
                />
                <span className="flex-1">{p.name}</span>
                {!p.has_email && <span className="text-[11px] text-zinc-400">sem email</span>}
                {p.has_email && p.notified_before && <span className="text-[11px] text-zinc-400">avisado antes</span>}
              </label>
            </li>
          ))}
        </ul>
      )}

      {value.length > 0 && (
        <p className="mt-1.5 text-xs text-zinc-500">
          Ao guardar, {value.length === 1 ? "1 pessoa recebe" : `${value.length} pessoas recebem`} um email com o
          evento para acrescentar ao calendário.
        </p>
      )}
    </div>
  );
}

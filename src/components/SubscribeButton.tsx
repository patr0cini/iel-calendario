import { useEffect, useState } from "react";

import { apiFetch } from "../lib/api";
import { useSession } from "../session/SessionProvider";

// Personal calendar subscription: one secret link per person (the server
// signs it, so it can be shown again on another phone). The calendar app
// fetches it now and then; it is read-only by nature.
const FUNCTIONS_URL = import.meta.env.VITE_FUNCTIONS_URL;

export function SubscribeButton() {
  const session = useSession();
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState("mine");
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const personal = session.personName !== null;

  useEffect(() => {
    if (!open || !personal || token) return;
    let cancelled = false;
    apiFetch<{ token: string }>("/feeds")
      .then((r) => !cancelled && setToken(r.token))
      .catch((e: unknown) => !cancelled && setError(e instanceof Error ? e.message : "Não foi possível obter o link."));
    return () => {
      cancelled = true;
    };
  }, [open, personal, token]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const calName =
    choice === "mine"
      ? "IEL — As minhas escalas"
      : choice === "all"
        ? "Calendário IEL"
        : `IEL — ${session.ministries.find((m) => m.slug === choice)?.name ?? ""}`;
  const https = token ? `${FUNCTIONS_URL}/ics?feed=${encodeURIComponent(token)}&ministry=${encodeURIComponent(choice)}` : "";
  const webcal = https.replace(/^https?:\/\//, "webcal://");
  const google = `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(webcal)}`;
  const outlook = `https://outlook.office.com/calendar/0/addfromweb?url=${encodeURIComponent(https)}&name=${encodeURIComponent(calName)}`;

  const copy = async () => {
    await navigator.clipboard.writeText(https);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const reset = async () => {
    if (!window.confirm("Os calendários que já subscreveste deixam de atualizar e terás de os subscrever outra vez. Continuar?")) return;
    setBusy(true);
    try {
      const r = await apiFetch<{ token: string }>("/feeds/reset", { method: "POST" });
      setToken(r.token);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível gerar um novo link.");
    } finally {
      setBusy(false);
    }
  };

  const linkBtn =
    "flex items-center justify-center rounded-lg border border-zinc-900/10 px-3 py-2 text-sm font-medium hover:bg-zinc-900/5 dark:border-white/15 dark:hover:bg-white/10";

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="btn-outline w-full px-3 py-1.5 text-sm">
        📅 Subscrever no telemóvel
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4"
          onClick={() => setOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Subscrever o calendário"
        >
          <div
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-6 shadow-xl dark:bg-zinc-900 sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-start justify-between gap-4">
              <h2 className="text-lg font-semibold">Subscrever o calendário</h2>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="text-black/40 hover:text-black dark:text-white/40 dark:hover:text-white"
                aria-label="Fechar"
              >
                ✕
              </button>
            </div>

            {!personal ? (
              <p className="text-sm text-zinc-600 dark:text-zinc-300">
                Para teres o teu link pessoal, sai e entra com a tua conta <b>Microsoft</b> ou <b>Google</b>.
              </p>
            ) : (
              <div className="space-y-4 text-sm">
                <p className="text-zinc-600 dark:text-zinc-300">
                  O calendário aparece no telemóvel ao lado dos teus e atualiza-se sozinho. É só para ver: as
                  alterações fazem-se aqui na app.
                </p>

                <label className="block text-xs font-medium text-zinc-500">
                  Que calendário?
                  <select value={choice} onChange={(e) => setChoice(e.target.value)} className="input-base mt-1 block w-full">
                    <option value="mine">As minhas escalas</option>
                    <option value="all">Tudo (todos os ministérios e cultos)</option>
                    {session.ministries.map((m) => (
                      <option key={m.id} value={m.slug}>
                        {m.name} (e cultos)
                      </option>
                    ))}
                  </select>
                </label>

                {error ? (
                  <p className="text-red-600">{error}</p>
                ) : !token ? (
                  <p className="text-zinc-500">A preparar o link…</p>
                ) : (
                  <>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <a href={webcal} className={linkBtn}>
                        iPhone · iPad · Mac
                      </a>
                      <a href={google} target="_blank" rel="noreferrer" className={linkBtn}>
                        Android · Google Calendar
                      </a>
                      <a href={outlook} target="_blank" rel="noreferrer" className={linkBtn}>
                        Outlook
                      </a>
                      <button type="button" onClick={copy} className={linkBtn}>
                        {copied ? "Copiado ✓" : "Copiar link"}
                      </button>
                    </div>

                    <div className="space-y-2 rounded-lg bg-zinc-900/[0.03] p-3 text-xs leading-relaxed text-zinc-600 dark:bg-white/5 dark:text-zinc-300">
                      <p>
                        <b>iPhone:</b> abre esta página no iPhone, toca em «iPhone · iPad · Mac» e depois em
                        «Subscrever».
                      </p>
                      <p>
                        <b>Android:</b> toca em «Android · Google Calendar» e confirma «Adicionar». Na app Google
                        Calendar, em Definições, ativa a sincronização do novo calendário. A Google só vai buscar
                        alterações de algumas em algumas horas; para ser mais rápido, instala a app gratuita{" "}
                        <b>ICSx⁵</b> e cola lá o link («Copiar link»).
                      </p>
                      <p>O link é só teu: não o partilhes. Se o perderes, gera um novo.</p>
                    </div>

                    <button
                      type="button"
                      onClick={reset}
                      disabled={busy}
                      className="text-xs font-medium text-zinc-400 underline hover:text-zinc-700 dark:hover:text-zinc-200"
                    >
                      Gerar novo link (os antigos deixam de funcionar)
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}

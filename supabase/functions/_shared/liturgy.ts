// The Sunday liturgy outline. Shared by the API, the app and the public share
// page so all three tell the same story.
//
// Order (2026-12-08): Boas vindas · Louvor · Leitura bíblica · Adoração
//        · Oração · Pregação [· Ceia, only on communion Sundays] · Louvor
//        · Oferta · Anúncios · Despedida

export type MomentKey =
  | "boas_vindas"
  | "leitura"
  | "oracao"
  | "oferta"
  | "anuncios"
  | "despedida";

/** Moments backed by a `service_moments` row (person in charge + note). */
export const MOMENT_KEYS: MomentKey[] = [
  "boas_vindas",
  "leitura",
  "oracao",
  "oferta",
  "anuncios",
  "despedida",
];

export const MOMENT_LABEL: Record<MomentKey, string> = {
  boas_vindas: "Boas vindas",
  leitura: "Leitura bíblica",
  oracao: "Oração",
  oferta: "Oferta",
  anuncios: "Anúncios",
  despedida: "Despedida",
};

/** Song moments (DB enum) grouped into the worship blocks. */
export const SONGS_BEFORE = ["abertura"]; // Louvor, after the welcome
export const SONGS_WORSHIP = ["adoracao"]; // Adoração, after the reading
export const SONGS_COMMUNION = ["ceia"];
export const SONGS_AFTER = ["final", "outro"];

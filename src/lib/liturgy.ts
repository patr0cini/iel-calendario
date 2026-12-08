import type { MomentKey, Song } from "./types";

// The Sunday liturgy outline (revised 2026-12-08). Kept in one place so the
// page, the print sheet and the public share page agree.
//
// Boas vindas · Louvor · Leitura bíblica · Adoração · Oração · Pregação
// [· Ceia, only on communion Sundays] · Louvor · Oferta · Anúncios · Despedida

export const MOMENT_LABEL: Record<MomentKey, string> = {
  boas_vindas: "Boas vindas",
  leitura: "Leitura bíblica",
  oracao: "Oração",
  oferta: "Oferta",
  anuncios: "Anúncios",
  despedida: "Despedida",
};

/** Song moments (DB enum) grouped into the worship blocks. */
const SONGS_BEFORE = ["abertura"];
const SONGS_WORSHIP = ["adoracao"];
const SONGS_COMMUNION = ["ceia"];
const SONGS_AFTER = ["final", "outro"];

export const songsBefore = (songs: Song[]) => songs.filter((s) => SONGS_BEFORE.includes(s.moment));
export const songsWorship = (songs: Song[]) => songs.filter((s) => SONGS_WORSHIP.includes(s.moment));
export const songsCommunion = (songs: Song[]) => songs.filter((s) => SONGS_COMMUNION.includes(s.moment));
export const songsAfter = (songs: Song[]) => songs.filter((s) => SONGS_AFTER.includes(s.moment));

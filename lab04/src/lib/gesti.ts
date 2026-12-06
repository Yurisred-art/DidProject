// gesti.ts: da 21 landmark a un gesto. Solo funzioni pure, nessun React:
// si possono provare da sole e riusare nel lab 5.

export type Punto = { x: number; y: number; z: number }
export type Gesto = 'nessuno' | 'palmo' | 'pugno' | 'indice' | 'pizzico'

// Indici dei landmark: 0 polso, 4 punta pollice, 5 base indice
const PUNTE = [8, 12, 16, 20]   // indice, medio, anulare, mignolo
const PIP   = [6, 10, 14, 18]   // articolazione intermedia di ciascun dito

export const SOGLIE = {
  dito:     { on: 1.22, off: 1.12 },   // esteso 1.30-1.36, piegato fino a 1.05
  pizzico:  { on: 0.28, off: 0.38 },   // pizzico 0.19, ma il pugno può arrivare a 0.20: serve anche `libere`
  libere:    { on: 1.15, off: 1.08 },  // altre dita (media): chiuse fino a 1.04, aperte da 1.22 (pizzico) e 1.35 (palmo)
  contrasto: { on: 0.25, off: 0.16 },  // indice − max(altre): pugno morbido ≤ 0.18, indice puntato ≥ 0.31
  indiceMin: 1.10,                     // l'indice puntato deve comunque essere almeno un po' esteso (pugno ≤ 1.05)
  durataMs: 120,
}

const PROPORZIONE = 640 / 480   // x e y sono normalizzati su larghezza e altezza: li riporto alla stessa scala
function distanza(a: Punto, b: Punto): number {
  return Math.hypot(
    (a.x - b.x) * PROPORZIONE,
    a.y - b.y,
    (a.z - b.z) * PROPORZIONE,
  )
}

// Doppia soglia. Funziona in entrambe le direzioni: se on > off il segnale è "alto = attivo",
// se on < off (pizzico) è "basso = attivo".
export function isteresi(prec: boolean, v: number, on: number, off: number): boolean {
  if (on > off) return prec ? v > off : v > on
  return prec ? v < off : v < on
}

export type StatoMano = { dita: boolean[]; pizzico: boolean; libere: boolean; puntato: boolean }
export const statoIniziale: StatoMano = {
  dita: [false, false, false, false], pizzico: false, libere: false, puntato: false,
}

// Le misure grezze: 4 estensioni (indice, medio, anulare, mignolo), il rapporto del pizzico,
// la media delle tre dita diverse dall'indice e il contrasto dell'indice rispetto alle altre.
export function misure(p: Punto[]) {
  const dita = PUNTE.map((punta, i) => distanza(p[0], p[punta]) / distanza(p[0], p[PIP[i]]))
  return {
    dita,
    pizzico: distanza(p[4], p[8]) / distanza(p[0], p[5]),
    libere: (dita[1] + dita[2] + dita[3]) / 3,
    contrasto: dita[0] - Math.max(dita[1], dita[2], dita[3]),
  }
}

export function aggiorna(p: Punto[], prec: StatoMano): StatoMano {
  const m = misure(p)
  const dita = m.dita.map((e, i) => isteresi(prec.dita[i], e, SOGLIE.dito.on, SOGLIE.dito.off))
  const pizzico = isteresi(prec.pizzico, m.pizzico, SOGLIE.pizzico.on, SOGLIE.pizzico.off)
  const libere = isteresi(prec.libere, m.libere, SOGLIE.libere.on, SOGLIE.libere.off)
  const puntato = isteresi(prec.puntato, m.contrasto, SOGLIE.contrasto.on, SOGLIE.contrasto.off)
    && m.dita[0] > SOGLIE.indiceMin
  return { dita, pizzico, libere, puntato }
}

export function classifica(s: StatoMano): Gesto {
  if (s.pizzico && s.libere) return 'pizzico'          // contatto pollice-indice, altre dita aperte
  if (s.libere) return s.dita[0] ? 'palmo' : 'nessuno' // altre aperte: palmo se anche l'indice è esteso
  return s.puntato ? 'indice' : 'pugno'                // altre chiuse: indice se spicca sulle altre, altrimenti pugno
}

// Durata minima: un gesto diventa quello attuale solo se resta lo stesso per `durataMs`.
export type Persistenza = { corrente: Gesto; candidato: Gesto; da: number }
export const persistenzaIniziale: Persistenza = { corrente: 'nessuno', candidato: 'nessuno', da: 0 }

export function conDurata(prec: Persistenza, osservato: Gesto, t: number, durataMs: number): Persistenza {
  if (osservato === prec.corrente) return { ...prec, candidato: osservato, da: t }
  if (osservato !== prec.candidato) return { ...prec, candidato: osservato, da: t }
  if (t - prec.da >= durataMs) return { corrente: osservato, candidato: osservato, da: t }
  return prec
}
// protocollo.ts — livello "pacchetto": costruzione, verifica e ricostruzione dal flusso.
// Formato:  FF FF ID LEN ISTR [parametri...] CHK        (richiesta)
//           FF FF ID LEN STATO [dati...] CHK            (risposta)

export const INTESTAZIONE = 0xff;
export const ID_DIFFUSIONE = 254;

export const ISTR = { PING: 0x01, LETTURA: 0x02, SCRITTURA: 0x03 } as const;

// Registri usati nel laboratorio (esempi delle slide)
export const REG_POSIZIONE_OBIETTIVO = 42; // 0x2A, 2 byte
export const REG_POSIZIONE_CORRENTE = 56; // 0x38, 2 byte
export const POSIZIONE_MAX = 4095;

export interface Pacchetto {
  id: number;
  len: number;
  /** ISTR nelle richieste, STATO nelle risposte */
  codice: number;
  /** parametri (richiesta) o dati (risposta), senza checksum */
  parametri: number[];
  /** byte completi, intestazione e checksum compresi */
  raw: number[];
}

/** Somma modulo 256 + complemento a uno. L'intestazione FF FF è esclusa. */
export function checksum(bytes: number[]): number {
  const somma = bytes.reduce((a, b) => a + b, 0);
  return ~somma & 0xff;
}

// ---------- costruzione ----------

export function costruisciPacchetto(
  id: number,
  istruzione: number,
  parametri: number[] = [],
): Uint8Array {
  if (!Number.isInteger(id) || id < 1 || (id > 5 && id !== ID_DIFFUSIONE)) {
    throw new RangeError(`ID non valido: ${id} (ammessi 1..5 oppure 254)`);
  }
  if (parametri.some((p) => !Number.isInteger(p) || p < 0 || p > 255)) {
    throw new RangeError("I parametri devono essere interi fra 0 e 255");
  }
  const len = parametri.length + 2; // istruzione + parametri + checksum
  const corpo = [id, len, istruzione, ...parametri];
  return new Uint8Array([INTESTAZIONE, INTESTAZIONE, ...corpo, checksum(corpo)]);
}

export const pacchettoPing = (id: number) => costruisciPacchetto(id, ISTR.PING);

export const pacchettoLettura = (id: number, indirizzo: number, nByte: number) =>
  costruisciPacchetto(id, ISTR.LETTURA, [indirizzo, nByte]);

export const pacchettoScrittura = (id: number, indirizzo: number, dati: number[]) =>
  costruisciPacchetto(id, ISTR.SCRITTURA, [indirizzo, ...dati]);

// ---------- little-endian ----------

/** 3000 -> [0xB8, 0x0B]: prima il byte basso, poi l'alto */
export function aDueByte(valore: number): [number, number] {
  return [valore & 0xff, (valore >> 8) & 0xff];
}

/** [0xF4, 0x0B] -> 3060 */
export function daDueByte(basso: number, alto: number): number {
  return (alto << 8) | basso;
}

export const pacchettoScritturaPosizione = (id: number, posizione: number) => {
  if (!Number.isInteger(posizione) || posizione < 0 || posizione > POSIZIONE_MAX) {
    throw new RangeError(`Posizione fuori intervallo: ${posizione} (0..${POSIZIONE_MAX})`);
  }
  return pacchettoScrittura(id, REG_POSIZIONE_OBIETTIVO, aDueByte(posizione));
};

export const pacchettoLetturaPosizione = (id: number) =>
  pacchettoLettura(id, REG_POSIZIONE_CORRENTE, 2);

// ---------- verifica ----------

export type EsitoVerifica = { ok: true; pacchetto: Pacchetto } | { ok: false; errore: string };

/** Controlla struttura completa di un pacchetto già isolato. */
export function verificaPacchetto(raw: ArrayLike<number>): EsitoVerifica {
  const b = Array.from(raw);
  if (b.length < 6) return { ok: false, errore: `troppo corto (${b.length} byte, minimo 6)` };
  if (b[0] !== INTESTAZIONE || b[1] !== INTESTAZIONE) {
    return { ok: false, errore: "intestazione FF FF mancante" };
  }
  const [, , id, len] = b;
  if (len < 2) return { ok: false, errore: `LEN non valido: ${len}` };
  if (b.length !== 4 + len) {
    return { ok: false, errore: `lunghezza incoerente: LEN=${len} ma i byte sono ${b.length}` };
  }
  if (id < 1 || (id > 5 && id !== ID_DIFFUSIONE)) {
    return { ok: false, errore: `ID non valido: ${id}` };
  }
  const atteso = checksum(b.slice(2, -1));
  const ricevuto = b[b.length - 1];
  if (atteso !== ricevuto) {
    return {
      ok: false,
      errore: `checksum errato: atteso ${esa(atteso)}, ricevuto ${esa(ricevuto)}`,
    };
  }
  return {
    ok: true,
    pacchetto: { id, len, codice: b[4], parametri: b.slice(5, -1), raw: b },
  };
}

// ---------- ricostruzione dal flusso ----------

/**
 * Accumula i byte in arrivo (spezzati a caso) ed estrae i pacchetti completi e validi.
 * Se trova un falso pacchetto (checksum errato) avanza di un byte e si risincronizza.
 */
export class ParserPacchetti {
  private buf: number[] = [];
  /** byte scartati durante la sincronizzazione (utile per la diagnostica) */
  scartati = 0;

  push(nuoviByte: ArrayLike<number>): Pacchetto[] {
    for (let i = 0; i < nuoviByte.length; i++) this.buf.push(nuoviByte[i]);
    const pronti: Pacchetto[] = [];

    while (this.buf.length >= 4) {
      if (this.buf[0] !== INTESTAZIONE || this.buf[1] !== INTESTAZIONE) {
        this.scarta();
        continue;
      }
      const len = this.buf[3];
      if (len < 2) {
        this.scarta(); // LEN impossibile: falsa intestazione
        continue;
      }
      const totale = 4 + len;
      if (this.buf.length < totale) break; // pacchetto incompleto: attesa

      const esito = verificaPacchetto(this.buf.slice(0, totale));
      if (esito.ok) {
        pronti.push(esito.pacchetto);
        this.buf.splice(0, totale);
      } else {
        this.scarta(); // falso pacchetto: si avanza di un byte
      }
    }
    return pronti;
  }

  reset() {
    this.buf = [];
  }

  private scarta() {
    this.buf.shift();
    this.scartati++;
  }
}

// ---------- utilità ----------

const esa = (n: number) => n.toString(16).toUpperCase().padStart(2, "0");

export const inEsadecimale = (bytes: ArrayLike<number>) =>
  Array.from(bytes, (n) => esa(n)).join(" ");

/** Confronta la costruzione con gli esempi delle slide; restituisce le righe che non tornano. */
export function autoTest(): string[] {
  const casi: [string, Uint8Array, string][] = [
    ["ping servo 1", pacchettoPing(1), "FF FF 01 02 01 FB"],
    ["lettura posizione", pacchettoLetturaPosizione(1), "FF FF 01 04 02 38 02 BE"],
    ["scrittura 2048", pacchettoScritturaPosizione(1, 2048), "FF FF 01 05 03 2A 00 08 C4"],
  ];
  const errori = casi
    .filter(([, p, atteso]) => inEsadecimale(p) !== atteso)
    .map(([nome, p, atteso]) => `${nome}: ottenuto ${inEsadecimale(p)}, atteso ${atteso}`);

  const risposta = [0xff, 0xff, 0x01, 0x04, 0x00, 0xf4, 0x0b, 0xfb];
  const v = verificaPacchetto(risposta);
  if (!v.ok || daDueByte(v.pacchetto.parametri[0], v.pacchetto.parametri[1]) !== 3060) {
    errori.push("risposta di lettura: 3060 atteso");
  }
  return errori;
}

// servo.ts — accesso alla porta seriale (Web Serial) e comandi ad alto livello.
// Richiede i tipi del browser:  npm i -D @types/w3c-web-serial

import {
  ParserPacchetti,
  daDueByte,
  inEsadecimale,
  pacchettoLetturaPosizione,
  pacchettoPing,
  pacchettoScritturaPosizione,
  type Pacchetto,
} from "./protocollo";

export const BAUD_RATE = 1_000_000;

export class ErroreTimeout extends Error {}

export interface RispostaServo {
  id: number;
  /** byte di stato: 0 = nessuna anomalia */
  stato: number;
  dati: number[];
}

export interface OpzioniMovimento {
  /** distanza dall'obiettivo entro cui la posizione si considera raggiunta */
  tolleranza?: number;
  timeoutMs?: number;
  intervalloMs?: number;
}

const pausa = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export class BusServo {
  onLog: (messaggio: string) => void = () => {};

  private porta?: SerialPort;
  private scrittore?: WritableStreamDefaultWriter<Uint8Array>;
  private lettore?: ReadableStreamDefaultReader<Uint8Array>;
  private cicloLettura?: Promise<void>;
  private parser = new ParserPacchetti();

  private inAttesa?: { id: number; resolve: (p: Pacchetto) => void; timer: number };
  /** Il bus è half-duplex: una sola richiesta alla volta. */
  private coda: Promise<unknown> = Promise.resolve();

  get connesso() {
    return this.porta !== undefined;
  }

  // ---------- porta ----------

  /** Da chiamare direttamente dentro il gestore di un clic (gesto dell'utente). */
  async connetti() {
    if (this.porta) return;
    const porta = await navigator.serial.requestPort();
    await porta.open({ baudRate: BAUD_RATE });
    this.porta = porta;
    this.scrittore = porta.writable!.getWriter();
    this.lettore = porta.readable!.getReader();
    this.parser.reset();
    this.cicloLettura = this.leggiFinoAllaFine(this.lettore);
    this.onLog("porta aperta");
  }

  /** Chiusura nell'ordine giusto: stop lettura, rilascio lock, chiusura porta. */
  async chiudi() {
    const { porta, scrittore, lettore, cicloLettura } = this;
    if (!porta) return;
    this.porta = this.scrittore = this.lettore = this.cicloLettura = undefined;
    this.annullaAttesa();

    try {
      await lettore?.cancel(); // fa terminare il ciclo di lettura
      await cicloLettura; // il ciclo rilascia il lock del lettore
      scrittore?.releaseLock();
      await porta.close();
      this.onLog("porta chiusa");
    } catch (e) {
      this.onLog(`errore in chiusura: ${e}`);
    }
  }

  private async leggiFinoAllaFine(lettore: ReadableStreamDefaultReader<Uint8Array>) {
    try {
      while (true) {
        const { value, done } = await lettore.read();
        if (done) break;
        if (!value) continue;
        for (const p of this.parser.push(value)) this.consegna(p);
      }
    } catch (e) {
      this.onLog(`errore di lettura: ${e}`);
    } finally {
      lettore.releaseLock();
    }
  }

  private consegna(p: Pacchetto) {
    if (this.inAttesa && this.inAttesa.id === p.id) {
      const { resolve, timer } = this.inAttesa;
      clearTimeout(timer);
      this.inAttesa = undefined;
      resolve(p);
    } else {
      this.onLog(`pacchetto non atteso ignorato: ${inEsadecimale(p.raw)}`);
    }
  }

  private annullaAttesa() {
    if (this.inAttesa) clearTimeout(this.inAttesa.timer);
    this.inAttesa = undefined;
  }

  // ---------- richiesta / risposta ----------

  private richiesta(bytes: Uint8Array, id: number, timeoutMs = 100): Promise<RispostaServo> {
    const esegui = async (): Promise<RispostaServo> => {
      if (!this.scrittore) throw new Error("porta non aperta");

      const risposta = new Promise<Pacchetto>((resolve, reject) => {
        const timer = window.setTimeout(() => {
          this.inAttesa = undefined;
          reject(new ErroreTimeout(`nessuna risposta dal servo ${id} entro ${timeoutMs} ms`));
        }, timeoutMs);
        this.inAttesa = { id, resolve, timer };
      });

      this.onLog(`TX ${inEsadecimale(bytes)}`);
      try {
        await this.scrittore.write(bytes);
      } catch (e) {
        this.annullaAttesa();
        throw e;
      }

      const p = await risposta;
      this.onLog(`RX ${inEsadecimale(p.raw)}`);
      if (p.codice !== 0) {
        this.onLog(`ATTENZIONE: servo ${id} segnala stato 0x${p.codice.toString(16)}`);
      }
      return { id: p.id, stato: p.codice, dati: p.parametri };
    };

    const r = this.coda.then(esegui, esegui);
    this.coda = r.catch(() => {});
    return r;
  }

  // ---------- comandi ----------

  async ping(id: number): Promise<RispostaServo> {
    return this.richiesta(pacchettoPing(id), id);
  }

  async leggiPosizione(id: number): Promise<number> {
    const r = await this.richiesta(pacchettoLetturaPosizione(id), id);
    if (r.dati.length !== 2) {
      throw new Error(`risposta di lettura con ${r.dati.length} byte di dati invece di 2`);
    }
    return daDueByte(r.dati[0], r.dati[1]);
  }

  async scriviPosizione(id: number, posizione: number): Promise<RispostaServo> {
    return this.richiesta(pacchettoScritturaPosizione(id, posizione), id);
  }

  /** Scrive l'obiettivo e rilegge la posizione finché non è raggiunta (o scade il tempo). */
  async muoviA(id: number, obiettivo: number, opz: OpzioniMovimento = {}) {
    const { tolleranza = 10, timeoutMs = 3000, intervalloMs = 50 } = opz;
    await this.scriviPosizione(id, obiettivo);

    const fine = performance.now() + timeoutMs;
    let posizione = await this.leggiPosizione(id);
    while (Math.abs(posizione - obiettivo) > tolleranza && performance.now() < fine) {
      await pausa(intervalloMs);
      posizione = await this.leggiPosizione(id);
    }
    return { obiettivo, posizione, raggiunta: Math.abs(posizione - obiettivo) <= tolleranza };
  }

  /** Percorre le posizioni in ordine, aspettando ogni volta che vengano raggiunte. */
  async eseguiSequenza(
    id: number,
    posizioni: number[],
    opz: OpzioniMovimento = {},
    pausaFraPassiMs = 300,
  ) {
    const esiti = [];
    for (const [i, obiettivo] of posizioni.entries()) {
      const esito = await this.muoviA(id, obiettivo, opz);
      this.onLog(
        `passo ${i + 1}/${posizioni.length}: obiettivo ${obiettivo}, raggiunta ${esito.posizione}` +
          (esito.raggiunta ? "" : " (NON raggiunta)"),
      );
      esiti.push(esito);
      await pausa(pausaFraPassiMs);
    }
    return esiti;
  }
}

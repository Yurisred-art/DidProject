import { useEffect, useRef, useState } from "react";
import { BusServo } from "./servo";
import { POSIZIONE_MAX, autoTest } from "./protocollo";
import "./App.css";

const SEQUENZA = [1024, 2048, 3072, 2048];

function App() {
  const bus = useRef(new BusServo()).current;
  const [connesso, setConnesso] = useState(false);
  const [id, setId] = useState(1);
  const [posizione, setPosizione] = useState(2048);
  const [occupato, setOccupato] = useState(false);
  const [righe, setRighe] = useState<string[]>([]);

  const log = (m: string) => setRighe((r) => [...r.slice(-199), m]);

  useEffect(() => {
    bus.onLog = log;
    const errori = autoTest();
    log(errori.length ? `AUTOTEST FALLITO: ${errori.join(" | ")}` : "autotest protocollo: ok");

    // Chiusura ordinata anche quando la pagina viene ricaricata o chiusa
    const alCaricamento = () => void bus.chiudi();
    window.addEventListener("pagehide", alCaricamento);
    return () => {
      window.removeEventListener("pagehide", alCaricamento);
      void bus.chiudi();
    };
  }, [bus]);

  // Esegue un'azione, mostra gli errori nel log e impedisce clic sovrapposti
  const esegui = async (azione: () => Promise<unknown>) => {
    setOccupato(true);
    try {
      await azione();
    } catch (e) {
      log(`ERRORE: ${e instanceof Error ? e.message : e}`);
    } finally {
      setOccupato(false);
    }
  };

  const connetti = () =>
    // requestPort() parte subito, dentro il gestore del clic
    esegui(async () => {
      await bus.connetti();
      setConnesso(true);
    });

  const chiudi = () =>
    esegui(async () => {
      await bus.chiudi();
      setConnesso(false);
    });

  const ping = () =>
    esegui(async () => {
      const r = await bus.ping(id);
      log(`ping servo ${r.id}: stato ${r.stato}`);
    });

  const leggi = () =>
    esegui(async () => log(`posizione servo ${id}: ${await bus.leggiPosizione(id)}`));

  const scrivi = () =>
    esegui(async () => {
      const r = await bus.scriviPosizione(id, posizione);
      log(`scritta posizione ${posizione}: stato ${r.stato}`);
    });

  const sequenza = () => esegui(() => bus.eseguiSequenza(id, SEQUENZA));

  return (
    <main>
      <h1>Laboratorio L1: servo</h1>

      <p>
        <button onClick={connetti} disabled={connesso || occupato}>
          Connetti
        </button>{" "}
        <button onClick={chiudi} disabled={!connesso || occupato}>
          Chiudi porta
        </button>
      </p>

      <p>
        <label>
          ID servo{" "}
          <input
            type="number"
            min={1}
            max={5}
            value={id}
            onChange={(e) => setId(Number(e.target.value))}
          />
        </label>{" "}
        <label>
          Posizione{" "}
          <input
            type="number"
            min={0}
            max={POSIZIONE_MAX}
            value={posizione}
            onChange={(e) => setPosizione(Number(e.target.value))}
          />
        </label>
      </p>

      <p>
        <button onClick={ping} disabled={!connesso || occupato}>
          Ping
        </button>{" "}
        <button onClick={leggi} disabled={!connesso || occupato}>
          Leggi posizione
        </button>{" "}
        <button onClick={scrivi} disabled={!connesso || occupato}>
          Scrivi posizione
        </button>{" "}
        <button onClick={sequenza} disabled={!connesso || occupato}>
          Esegui sequenza ({SEQUENZA.join(", ")})
        </button>
      </p>

      <pre style={{ textAlign: "left", maxHeight: 320, overflow: "auto" }}>
        {righe.join("\n")}
      </pre>
    </main>
  );
}

export default App;

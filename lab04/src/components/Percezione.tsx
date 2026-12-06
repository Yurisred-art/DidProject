// Percezione.tsx: la pagina della parte A. Il pulsante cambia solo lo stato; il resto sta nell'hook.
// Struttura della lezione 7 (slide 34); video e canvas stanno in un contenitore riflesso.

import { useRef, useState } from 'react'
import { useWebcam } from '../hooks/useWebcam'
import { useMano } from '../hooks/useMano'                         // nuovo

export function Percezione() {
  const video = useRef<HTMLVideoElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)                   // nuovo
  const [attivo, setAttivo] = useState(false)
  const errore = useWebcam(video, attivo)
  const mano = useMano(video, canvas, attivo)                      // nuovo
  return (
    <div>
      <button onClick={() => setAttivo(a => !a)}>
        {attivo ? 'Ferma la webcam' : 'Avvia la webcam'}
      </button>
      <p>                                                          {/* nuovo */}
        {mano.errore ? `Modello non caricato: ${mano.errore}`
          : mano.pronto ? `Modello pronto (${mano.delegato}), inferenza ${mano.ms.toFixed(1)} ms`
          : 'Caricamento del modello…'}
      </p>

      <p>Gesto: <strong>{mano.gesto}</strong></p>

      {mano.valori && (
        <p>
          dita (indice, medio, anulare, mignolo): {mano.valori.dita.map(v => v.toFixed(2)).join(' · ')}
          {' '}| pizzico: {mano.valori.pizzico.toFixed(2)}
          {' '}| altre: {mano.valori.libere.toFixed(2)}
          {' '}| contrasto: {mano.valori.contrasto.toFixed(2)}
        </p>
      )}

      <div className="specchio">
        <video ref={video} autoPlay muted playsInline />
        <canvas ref={canvas} width={640} height={480} />           {/* ref aggiunto */}
      </div>
      {errore && <p role="alert">Webcam non disponibile: {errore}</p>}
    </div>
  )
}
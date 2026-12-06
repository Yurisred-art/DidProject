// useMano.ts: crea l'HandLandmarker una volta e, quando la webcam è attiva,
// lo esegue su ogni fotogramma nuovo disegnando lo scheletro sul canvas
// e riconoscendo il gesto.

import { useEffect, useRef, useState, type RefObject } from 'react'
import { DrawingUtils, FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision'
import {
  aggiorna, classifica, conDurata, misure, persistenzaIniziale, SOGLIE, statoIniziale,
  type Gesto,
} from '../lib/gesti'

export function useMano(
  video: RefObject<HTMLVideoElement | null>,
  canvas: RefObject<HTMLCanvasElement | null>,
  attivo: boolean,
) {
  const modello = useRef<HandLandmarker | null>(null)   // ref: non deve causare render
  const [pronto, setPronto] = useState(false)
  const [delegato, setDelegato] = useState<'GPU' | 'CPU' | null>(null)
  const [ms, setMs] = useState(0)                        // tempo medio di inferenza
  const [errore, setErrore] = useState<string | null>(null)
  const [gesto, setGesto] = useState<Gesto>('nessuno')
  const [valori, setValori] = useState<ReturnType<typeof misure> | null>(null)   // solo per la taratura

  // Effetto 1: creazione del modello, una sola volta
  useEffect(() => {
    let annullato = false
    async function crea() {
      const runtime = await FilesetResolver.forVisionTasks('/wasm')
      const opzioni = (delegate: 'GPU' | 'CPU') => ({
        baseOptions: { modelAssetPath: '/modelli/hand_landmarker.task', delegate },
        runningMode: 'VIDEO' as const,
        numHands: 1,
      })
      let usato: 'GPU' | 'CPU' = 'GPU'
      let hl: HandLandmarker
      try {
        hl = await HandLandmarker.createFromOptions(runtime, opzioni('GPU'))
      } catch {
        usato = 'CPU'                                    // ripiego se la GPU non c'è
        hl = await HandLandmarker.createFromOptions(runtime, opzioni('CPU'))
      }
      if (annullato) { hl.close(); return }              // StrictMode: primo giro annullato
      modello.current = hl
      setDelegato(usato)
      setPronto(true)
    }
    crea().catch(e => setErrore(String(e)))
    return () => {
      annullato = true
      modello.current?.close()
      modello.current = null
      setPronto(false)
    }
  }, [])

  // Effetto 2: il ciclo di riconoscimento, solo con webcam attiva e modello pronto
  useEffect(() => {
    if (!attivo || !pronto) return
    const v = video.current!
    const c = canvas.current!
    const ctx = c.getContext('2d')!
    const disegno = new DrawingUtils(ctx)
    let id = 0
    let ultimo = -1
    let somma = 0
    let n = 0
    let k = 0                                  // contatore per la taratura
    let stato = statoIniziale                  // stato delle dita (isteresi)
    let pers = persistenzaIniziale             // durata minima del gesto
    let mostrato: Gesto = 'nessuno'            // ultimo gesto messo nello stato di React

    const ciclo = () => {
      id = requestAnimationFrame(ciclo)
      if (v.readyState < 2 || v.currentTime === ultimo) return   // nessun fotogramma nuovo
      ultimo = v.currentTime
      const t0 = performance.now()
      const risultato = modello.current!.detectForVideo(v, t0)
      somma += performance.now() - t0
      n++
      ctx.clearRect(0, 0, c.width, c.height)
      for (const punti of risultato.landmarks) {
        disegno.drawConnectors(punti, HandLandmarker.HAND_CONNECTIONS, { color: '#00e5ff', lineWidth: 3 })
        disegno.drawLandmarks(punti, { color: '#ffffff', radius: 3 })
      }

      let osservato: Gesto = 'nessuno'
      if (risultato.landmarks.length > 0) {
        stato = aggiorna(risultato.landmarks[0], stato)
        osservato = classifica(stato)
        if (++k % 5 === 0) setValori(misure(risultato.landmarks[0]))   // solo per la taratura
      } else {
        stato = statoIniziale                           // mano sparita: riparto da zero
      }
      pers = conDurata(pers, osservato, t0, SOGLIE.durataMs)
      if (pers.corrente !== mostrato) { mostrato = pers.corrente; setGesto(mostrato) }   // in React solo al cambio

      if (n === 30) { setMs(somma / n); somma = 0; n = 0 }      // aggiorno la pagina ogni 30 frame
    }
    id = requestAnimationFrame(ciclo)
    return () => {
      cancelAnimationFrame(id)
      ctx.clearRect(0, 0, c.width, c.height)
      setGesto('nessuno')
    }
  }, [attivo, pronto, video, canvas])

  return { pronto, delegato, ms, errore, gesto, valori }
}
// useWebcam.ts: acquisisce la webcam quando `attivo` è vero e la rilascia quando torna falso
// o il componente scompare. Il flusso è una risorsa esterna: sta in un effetto con pulizia.
// Il codice è quello della lezione 7 (slide 5 e 9).

import { useEffect, useState, type RefObject } from 'react'

const vincoli: MediaStreamConstraints = {
  video: {
    width:      { ideal: 640 },
    height:     { ideal: 480 },
    frameRate:  { ideal: 30 },
    facingMode: 'user',
  },
  audio: false,
}

export function useWebcam(video: RefObject<HTMLVideoElement | null>, attivo: boolean) {
  const [errore, setErrore] = useState<string | null>(null)
  useEffect(() => {
    if (!attivo) return            // nessun flusso finché l'utente non lo chiede
    let annullato = false
    let flusso: MediaStream | undefined
    navigator.mediaDevices.getUserMedia(vincoli).then(f => {
      if (annullato) { f.getTracks().forEach(t => t.stop()); return }
      flusso = f; video.current!.srcObject = f
    }).catch(e => setErrore((e as DOMException).name))
    return () => {
      annullato = true
      flusso?.getTracks().forEach(t => t.stop())
      if (video.current) video.current.srcObject = null   // aggiunta: toglie l'ultimo fotogramma
    }
  }, [attivo, video])
  return errore
}
// PannelloLinea.tsx: gestione della linea seriale, invio di byte esadecimali, temperatura.

import { useState } from 'react'
import type { ServoApi } from '../hooks/useServo'

export function PannelloLinea({ servo, bloccato }: { servo: ServoApi; bloccato: boolean }) {
  const { aperta, occupato, tempAttiva, aggiungi } = servo
  const [testo, setTesto] = useState('')               // campo esadecimale

  /** Converte il campo esadecimale in byte (spazi, virgole o "0x" ammessi) e li invia. */
  const invia = () => {
    let daInviare: number[]
    try {
      const token = testo.trim().split(/[\s,;]+/).filter(Boolean)
      if (token.length === 0) throw new Error('Inserisci almeno un byte')
      daInviare = token.map(t => {
        const p = t.replace(/^0x/i, '')
        if (!/^[0-9a-f]{1,2}$/i.test(p)) throw new Error(`Byte non valido: "${t}"`)
        return parseInt(p, 16)
      })
    } catch (e) {
      aggiungi([{ testo: 'Errore: ' + (e as Error).message, errore: true }])
      return
    }
    servo.eseguiComando(daInviare)
  }

  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
        <button onClick={servo.apri} disabled={aperta}>Apri linea</button>
        <button onClick={servo.chiudi} disabled={!aperta || occupato}>Chiudi linea</button>
        <span>Linea: {aperta ? 'aperta' : 'chiusa'}</span>
        <button onClick={servo.commutaTemperatura} disabled={!aperta}>
          Temperatura: {tempAttiva ? 'ON' : 'OFF'}
        </button>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
        <input
          value={testo}
          onChange={e => setTesto(e.target.value)}
          placeholder="FF FF 01 02 01 FB"
          style={{ width: 300, fontFamily: 'monospace' }}
          disabled={bloccato}
        />
        <button onClick={invia} disabled={bloccato}>Invia</button>
        <button onClick={servo.svuotaLog}>Clear</button>
      </div>
    </>
  )
}

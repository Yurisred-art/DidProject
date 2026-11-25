// SchedaServo.tsx: comandi di un singolo servo (ping, posizione, croce, temperatura).
// Non conosce il protocollo: usa solo ciò che espone useServo.

import { useState } from 'react'
import type { ServoApi } from '../hooks/useServo'
import { POS_MAX } from '../driver/sts3215'

// posizioni prefissate della croce (0 = giù, 4096 = giro intero)
const POS = { giu: 0, sinistra: 1024, su: 2048, destra: 3072 }

type Props = { servo: ServoApi; id: number; bloccato: boolean }

export function SchedaServo({ servo, id, bloccato }: Props) {
  const { aperta, tempAttiva, telemetria, aggiungi } = servo
  const [decimale, setDecimale] = useState('')         // campo posizione decimale
  const temp = telemetria[id]?.temp ?? null

  /** Controlla il valore decimale (0-4095) e porta il servo in quella posizione. */
  const vai = () => {
    const v = decimale.trim()
    if (!/^\d+$/.test(v) || Number(v) > POS_MAX) {
      aggiungi([{ testo: `Errore: inserisci un intero tra 0 e ${POS_MAX}`, errore: true }])
      return
    }
    servo.vaiA(id, Number(v))
  }

  return (
    <fieldset style={{ marginBottom: 12, textAlign: 'left' }}>
      <legend>Servo {id}</legend>

      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
        <button onClick={() => servo.ping(id)} disabled={bloccato}>Ping</button>
        <input
          value={decimale}
          onChange={e => setDecimale(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && !bloccato && vai()}
          placeholder={`Posizione (0-${POS_MAX})`}
          style={{ width: 150, fontFamily: 'monospace' }}
          disabled={bloccato}
        />
        <button onClick={vai} disabled={bloccato}>Vai</button>
        <span style={{ fontFamily: 'monospace' }}>
          {tempAttiva && aperta ? (temp !== null ? `${temp}°` : '--°') : ''}
        </span>
      </div>

      {/* croce direzionale: posizioni prefissate */}
      <div style={{
        display: 'grid', gridTemplateColumns: 'repeat(3, 64px)', gridTemplateRows: 'repeat(3, 48px)',
        gap: 6, alignItems: 'center', justifyItems: 'center',
      }}>
        <button style={{ gridColumn: 2, gridRow: 1 }} title={`Posizione ${POS.su}`}
          onClick={() => servo.vaiA(id, POS.su)} disabled={bloccato}>▲</button>
        <button style={{ gridColumn: 1, gridRow: 2 }} title={`Posizione ${POS.sinistra}`}
          onClick={() => servo.vaiA(id, POS.sinistra)} disabled={bloccato}>◀</button>
        <button style={{ gridColumn: 3, gridRow: 2 }} title={`Posizione ${POS.destra}`}
          onClick={() => servo.vaiA(id, POS.destra)} disabled={bloccato}>▶</button>
        <button style={{ gridColumn: 2, gridRow: 3 }} title={`Posizione ${POS.giu}`}
          onClick={() => servo.vaiA(id, POS.giu)} disabled={bloccato}>▼</button>
      </div>
    </fieldset>
  )
}

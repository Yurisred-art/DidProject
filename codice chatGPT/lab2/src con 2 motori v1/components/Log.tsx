// Log.tsx: log in colonna a sinistra, più recente in alto; gli errori sono in rosso.

import type { ServoApi } from '../hooks/useServo'

export function Log({ log }: { log: ServoApi['log'] }) {
  return (
    <div style={{ marginTop: 16, textAlign: 'left', fontFamily: 'monospace' }}>
      {log.map(v => (
        <div key={v.id} style={{ color: v.errore ? 'red' : undefined, marginBottom: 4 }}>
          {v.testo}
        </div>
      ))}
    </div>
  )
}

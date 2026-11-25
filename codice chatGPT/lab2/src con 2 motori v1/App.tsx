import './App.css'
import { useServo } from './hooks/useServo'
import { useTraiettoria } from './hooks/useTraiettoria'
import { SERVI } from './config'
import { PannelloLinea } from './components/PannelloLinea'
import { SchedaServo } from './components/SchedaServo'
import { PannelloTraiettoria } from './components/PannelloTraiettoria'
import { Log } from './components/Log'

function App() {
  const servo = useServo()
  const traiettoria = useTraiettoria(servo)

  // i controlli sono disabilitati a linea chiusa, durante un comando o durante una traiettoria
  const bloccato = !servo.aperta || servo.occupato || traiettoria.inMoto

  return (
    <>
      <PannelloLinea servo={servo} bloccato={bloccato} />
      {SERVI.map(id => <SchedaServo key={id} servo={servo} id={id} bloccato={bloccato} />)}
      <PannelloTraiettoria bloccato={bloccato} {...traiettoria} />
      <Log log={servo.log} />
    </>
  )
}

export default App

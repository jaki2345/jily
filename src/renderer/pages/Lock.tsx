import { useState } from 'react';
import { inv } from '../api';
import { I } from '../components/ui';
export default function Lock({ onOk }: { onOk: () => void }) {
  const [pin, setPin] = useState(''); const [bad, setBad] = useState(false);
  const go = async () => { if (await inv('lock:verify', pin)) onOk(); else { setBad(true); setPin(''); } };
  return (<div className="overlayfull" style={{ zIndex: 80 }}><div className="wizard" style={{ textAlign: 'center' }}><div className="orb"><I.lock size={26} /></div><h1>Locked</h1>
    <div className="row center"><input type="password" autoFocus value={pin} placeholder="PIN" onChange={(e) => { setPin(e.target.value); setBad(false); }} onKeyDown={(e) => e.key === 'Enter' && go()} style={{ maxWidth: 200, textAlign: 'center' }} /><button onClick={go}>Unlock</button></div>{bad && <small className="warn">Wrong PIN</small>}</div></div>);
}

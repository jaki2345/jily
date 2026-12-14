import { useEffect, useState } from 'react';
import { inv } from '../api';
import { I } from './ui';

/** Full-size screenshot of a remembered moment, with a button that jumps back to that app. */
export default function ShotViewer({ id, onClose }: { id: number; onClose: () => void }) {
  const [img, setImg] = useState<string | null>(null); const [text, setText] = useState(''); const [msg, setMsg] = useState('');
  useEffect(() => { void inv('shot:full', id).then(setImg); void inv('event:text', id).then(setText); const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [id]); // eslint-disable-line
  return (<div className="lightbox" onClick={onClose}><div onClick={(e) => e.stopPropagation()} style={{ maxWidth: 1000, textAlign: 'center' }}>
    {img ? <img src={img} /> : <div className="muted">{img === null ? 'Screenshot not available (it may have been cleaned up).' : 'Loading…'}</div>}
    {text && <div className="srcdetail" style={{ textAlign: 'start', maxHeight: 90, overflow: 'auto' }}><b>Text on screen:</b> {text}</div>}
    <div className="bar2"><button onClick={async () => setMsg((await inv('event:focus', id)) ? 'Switched to the app.' : 'Could not find that window (it may be closed).')}><I.next size={14} />Go to that app</button><button className="ghost" onClick={() => inv('shot:open', id)}><I.image size={14} />Open in viewer</button><button className="ghost" onClick={onClose}><I.close size={14} />Close</button></div><small className="muted">{msg}</small></div></div>);
}

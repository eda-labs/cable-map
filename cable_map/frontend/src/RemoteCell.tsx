import InputBase from '@mui/material/InputBase';
import { edgeRemote, useEdgeRemote } from './edge-remote';

// Edge-link freetext (remote node / remote port) — editable in the drawer, plain text in print.
// `fallback` is the value EDA reports; as the placeholder it shows while nothing is typed.
export default function RemoteCell({ nodeId, port, field, placeholder, editable, fallback = '' }:
  { nodeId: string; port: string; field: 'node' | 'port'; placeholder: string; editable: boolean; fallback?: string }) {
  const typed = useEdgeRemote(nodeId, port, field);
  if (!editable) return <>{typed || fallback}</>;
  return (
    <InputBase value={typed} onChange={(e) => edgeRemote.set(nodeId, port, field, e.target.value)}
      placeholder={fallback || placeholder} fullWidth
      sx={{ font: 'inherit', '& input': { p: 0, height: 'auto' }, '& input::placeholder': { opacity: fallback ? 1 : 0.6 } }} />
  );
}

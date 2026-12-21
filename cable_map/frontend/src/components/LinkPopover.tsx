import { Fragment, useEffect, useMemo, useRef, type Ref } from 'react';
import type { Edge as RFEdge, Node as RFNode } from '@xyflow/react';
import Box from '@mui/material/Box';
import Divider from '@mui/material/Divider';
import Paper from '@mui/material/Paper';
import Popper, { type PopperProps } from '@mui/material/Popper';
import Typography from '@mui/material/Typography';
import { CABLE_LABEL, OVERLAY_LABEL, linkDetails, type LinkEnd } from '../graph';
import type { LldpStatus } from '../domain/topology/contract';
import { LINK_STATE_COLOR, type LinkState } from '../domain/topology/linkState';
import { linkHover, useLinkHoverId } from '../stores/linkHover';

type PopperInstance = NonNullable<PopperProps['popperRef']> extends Ref<infer Instance> ? Instance : never;

const OFFSET = [{ name: 'offset', options: { offset: [14, 14] } }];
const POINTER_ANCHOR = {
  getBoundingClientRect: () => {
    const { x, y } = linkHover.position();
    return new DOMRect(x, y, 0, 0);
  },
};

const COLUMNS = ['Node', 'Port', 'Port state', 'LLDP'];
const LLDP_TEXT: Record<LldpStatus, [text: string, color: string]> = {
  ok: [OVERLAY_LABEL.ok, 'success.main'],
  present: [OVERLAY_LABEL.present, 'warning.main'],
  mismatch: [OVERLAY_LABEL.mismatch, 'error.main'],
  none: ['No LLDP neighbor', 'text.secondary'],
};

function State({ state }: { state: LinkState }) {
  return <Box component="span" sx={{ color: LINK_STATE_COLOR[state], fontWeight: 600 }}>{state[0].toUpperCase() + state.slice(1)}</Box>;
}

function End({ end }: { end: LinkEnd }) {
  const [lldpText, lldpColor] = LLDP_TEXT[end.lldp ?? 'none'];
  return (
    <>
      <Box component="span" sx={{ fontWeight: 700 }}>{end.node}</Box>
      <span>{end.port}</span>
      {end.state ? <State state={end.state} /> : <span />}
      {end.state ? <Box component="span" sx={{ color: lldpColor }}>{lldpText}</Box> : <span />}
      {end.desc && <Box component="span" sx={{ gridColumn: '1 / -1', color: 'text.secondary', mt: -0.25 }}>{end.desc}</Box>}
    </>
  );
}

// Details of the cable under the pointer: both ends of every member, with their state and LLDP result.
export default function LinkPopover({ nodes, edges }: { nodes: RFNode[]; edges: RFEdge[] }) {
  const id = useLinkHoverId();
  const details = useMemo(() => (id ? linkDetails(id, nodes, edges) : null), [id, nodes, edges]);
  const popper = useRef<PopperInstance>(null);
  useEffect(() => linkHover.onMove(() => { void popper.current?.update(); }), []);
  if (!details) return null;
  const count = details.members.length;

  return (
    <Popper
      open
      anchorEl={POINTER_ANCHOR}
      popperRef={popper}
      placement="bottom-start"
      modifiers={OFFSET}
      sx={{ pointerEvents: 'none', zIndex: 'tooltip' }}
    >
      <Paper elevation={6} sx={{ px: 1.5, py: 1, border: 1, borderColor: 'divider', backgroundImage: 'none' }} data-testid="link-popover">
        <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 3, mb: 0.5 }}>
          <Typography variant="caption" sx={{ fontWeight: 700 }}>
            {CABLE_LABEL[details.kind]}{details.lag ? ` · ${details.lag}` : ''}{count > 1 ? ` · ${count} members` : ''}
          </Typography>
          <Typography variant="caption">
            <Box component="span" sx={{ color: 'text.secondary', mr: 0.75 }}>Link state</Box>
            <State state={details.state} />
          </Typography>
        </Box>
        <Typography variant="caption" component="div" sx={{ display: 'grid', gridTemplateColumns: 'repeat(4, auto)', columnGap: 1.5, rowGap: 0.25, whiteSpace: 'nowrap' }}>
          {COLUMNS.map((column) => (
            <Box component="span" key={column} sx={{ color: 'text.secondary', fontSize: '0.92em' }}>{column}</Box>
          ))}
          {details.members.map(([a, b], i) => (
            <Fragment key={`${a.node}:${a.port}`}>
              {i > 0 && <Divider sx={{ gridColumn: '1 / -1', my: 0.25 }} />}
              <End end={a} />
              <End end={b} />
            </Fragment>
          ))}
        </Typography>
      </Paper>
    </Popper>
  );
}

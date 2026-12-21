import { useState } from 'react';
import { Panel } from '@xyflow/react';
import Box from '@mui/material/Box';
import Grow from '@mui/material/Grow';
import IconButton from '@mui/material/IconButton';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import CloseIcon from '@mui/icons-material/CloseOutlined';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import {
  CABLE_COLOR, CABLE_LABEL, OVERLAY_COLOR, OVERLAY_LABEL, overlayDashed, type CableKind, type OverlayStatus,
} from '../graph';
import { useLldp } from '../lldp';

const LEGEND = (['isl', 'edge', 'lag', 'mlag'] satisfies CableKind[])
  .map((kind): [string, string, boolean?] => [CABLE_LABEL[kind], CABLE_COLOR[kind]]);
const OVERLAY_LEGEND = (['ok', 'present', 'mismatch', 'degraded', 'down', 'none'] satisfies OverlayStatus[])
  .map((status): [string, string, boolean?] => [OVERLAY_LABEL[status], OVERLAY_COLOR[status], overlayDashed(status)]);

export default function CanvasLegend() {
  const [legendOpen, setLegendOpen] = useState(true);
  const lldpOn = useLldp();
  return (
    <Panel position="bottom-left">
      {/* both states grow/shrink from the bottom-left corner (transformOrigin); the expanded
          box drives the footprint, the collapsed icon is absolute so it adds no layout */}
      <Box sx={{ position: 'relative' }}>
        <Grow in={legendOpen} style={{ transformOrigin: 'bottom left' }} unmountOnExit>
          <Box sx={{ position: 'relative', bgcolor: 'background.paper', border: 1, borderColor: 'divider', borderRadius: 1.5, pl: 1.5, pr: 3.5, py: 1, boxShadow: 2 }}>
            <Tooltip title="Hide legend">
              <IconButton size="small" onClick={() => setLegendOpen(false)} sx={{ position: 'absolute', top: 2, right: 2, p: 0.25 }}>
                <CloseIcon sx={{ fontSize: 14, color: 'text.secondary' }} />
              </IconButton>
            </Tooltip>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', columnGap: 2, rowGap: 0.5, mb: 0.75 }}>
              {(lldpOn ? OVERLAY_LEGEND : LEGEND).map(([label, swatch, dashed]) => (
                <Box key={label} sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                  {dashed
                    ? <Box sx={{ width: 16, borderTop: `3px dashed ${swatch}` }} />
                    : <Box sx={{ width: 14, height: 6, borderRadius: 2, bgcolor: swatch }} />}
                  <Typography variant="caption" sx={{ color: 'text.primary', fontWeight: 500 }}>{label}</Typography>
                </Box>
              ))}
            </Box>
            {lldpOn ? (
              <Box sx={{ display: 'flex', flexDirection: 'column' }}>
                <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                  Match / Mismatch: LLDP neighbor vs configured remote
                </Typography>
                <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                  Present: LLDP neighbor seen, not checked
                </Typography>
              </Box>
            ) : (
              <Box sx={{ display: 'flex', flexDirection: 'column' }}>
                <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                  Select a node to highlight its connections
                </Typography>
                <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                  Double click on a node to see the front-panel layout
                </Typography>
              </Box>
            )}
          </Box>
        </Grow>
        <Grow in={!legendOpen} style={{ transformOrigin: 'bottom left' }} unmountOnExit>
          <Box sx={{ position: 'absolute', bottom: 0, left: 0 }}>
            <Tooltip title="Show legend">
              <IconButton size="small" onClick={() => setLegendOpen(true)}
                sx={{ bgcolor: 'background.paper', border: 1, borderColor: 'divider', boxShadow: 2, '&:hover': { bgcolor: 'background.paper' } }}>
                <InfoOutlinedIcon sx={{ fontSize: 18, color: 'text.secondary' }} />
              </IconButton>
            </Tooltip>
          </Box>
        </Grow>
      </Box>
    </Panel>
  );
}

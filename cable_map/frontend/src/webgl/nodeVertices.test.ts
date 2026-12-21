import type { Node as RFNode } from '@xyflow/react';
import { describe, expect, it, vi } from 'vitest';
import type { EndpointData } from '../graph';
import type { NodePalette } from './color';
import { buildNodeVertices } from './nodeVertices';

vi.mock('./color', () => ({}));

const palette = new Proxy({}, { get: () => [1, 0, 0, 1] }) as NodePalette;
const chip = (state: EndpointData['state']): RFNode => ({
  id: 'ep', type: 'endpoint', position: { x: 0, y: 0 }, width: 112, height: 22,
  data: { label: 'srv', full: 'srv', kind: 'edge', members: 1, leaves: ['leaf1'], remotePort: 'eth0', lldp: 'mismatch', state } satisfies EndpointData,
});

describe('buildNodeVertices', () => {
  it('leaves the colour strip off a down chip, so it does not read as a mismatch', () => {
    const size = (state: EndpointData['state'], overlayOn: boolean) => buildNodeVertices([chip(state)], palette, overlayOn).length;
    expect(size('down', true)).toBeLessThan(size('up', true));
    expect(size('down', false)).toBe(size('up', false));
  });
});

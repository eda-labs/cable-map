import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Cell } from 'write-excel-file/browser';
import type { Topology } from './domain/topology/contract';
import { edgeRemote } from './edge-remote';
import { exportXlsx } from './xlsx';

const mocks = vi.hoisted(() => ({
  toFile: vi.fn(),
  writeXlsxFile: vi.fn(),
}));

vi.mock('write-excel-file/browser', () => ({ default: mocks.writeXlsxFile }));

describe('exportXlsx', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-07-28T14:35:22.000Z'));
    mocks.toFile.mockReset().mockResolvedValue(undefined);
    mocks.writeXlsxFile.mockReset().mockResolvedValue({ toFile: mocks.toFile });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('includes member operational state and a UTC timestamp in the filename', async () => {
    const topo: Topology = {
      nodes: [{
        name: 'leaf1',
        platform: '7220 IXR-D3L',
        os: 'srl',
        role: 'leaf',
        table: [{
          label: 'ethernet-1-1',
          desc: 'uplink',
          remoteNode: 'spine1',
          remotePort: 'ethernet-1-1',
          type: 'interSwitch',
          operationalState: 'Down',
          lldpStatus: 'ok',
          lldpPeer: 'spine1 ethernet-1-1',
        }],
      }],
      links: [],
      lags: {},
      labels: {},
    };

    await exportXlsx(topo, ['leaf1']);

    const sheets = mocks.writeXlsxFile.mock.calls[0]?.[0] as Array<{ data: Cell[][] }>;
    const header = sheets[0]?.data[0] as Array<{ value: string }>;
    expect(header.map((cell) => cell.value)).toEqual([
      'Port', 'Type', 'LAG', 'Remote node', 'Remote port', 'Description',
      'Operational state', 'LLDP neighbor', 'LLDP',
    ]);
    expect(sheets[0]?.data[1]?.[6]).toBe('Down');
    expect(mocks.toFile).toHaveBeenCalledWith('cable-map_2026-07-28_14-35-22Z.xlsx');
  });

  it('fills an edge row from its known far end unless the user typed one', async () => {
    const edge = { desc: '', type: 'edge', lldpStatus: 'ok' as const };
    const topo: Topology = {
      nodes: [{
        name: 'leaf1',
        platform: '7220 IXR-D3L',
        os: 'srl',
        role: 'leaf',
        table: [
          { ...edge, label: 'ethernet-1-3', remoteNode: 'server-a', remotePort: 'ens1f0' },
          { ...edge, label: 'ethernet-1-4', remoteNode: 'server-b', remotePort: 'eth0' },
          { ...edge, label: 'ethernet-1-5', remoteNode: '', remotePort: '', peer: 'rack7' },
        ],
      }],
      links: [],
      lags: {},
      labels: {},
    };
    edgeRemote.set('leaf1', 'ethernet-1-4', 'node', 'db-01');

    await exportXlsx(topo, ['leaf1']);

    const sheets = mocks.writeXlsxFile.mock.calls[0]?.[0] as Array<{ data: Cell[][] }>;
    const remotes = sheets[0]?.data.slice(1).map((row) => [row[3], row[4]]);
    expect(remotes).toEqual([['server-a', 'ens1f0'], ['db-01', 'eth0'], ['rack7', null]]);
  });
});

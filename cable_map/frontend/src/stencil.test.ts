import { describe, expect, it } from 'vitest';
import { frontPanelPlatforms, hasFrontPanelMeta } from './domain/ports/frontPanelMeta';
import { stencilFor } from './stencil';

describe('stencilFor', () => {
  it('uses the platform name when it names a stencil', () => {
    expect(stencilFor('7220 IXR-H5-64O')).toBe('7220 IXR-H5-64O');
  });

  it('maps the 512-logical-port H5-64O variant onto the shared H5-64O faceplate', () => {
    expect(stencilFor('7220 IXR-H5-64O-512')).toBe('7220 IXR-H5-64O');
  });

  it('maps the SR Linux 24.10 chassis names onto the stencils of their 25.3 renames', () => {
    expect(stencilFor('7220 IXR-H4-32')).toBe('7220 IXR-H4-32D');
    expect(stencilFor('7220 IXR-H5-64')).toBe('7220 IXR-H5-64D');
  });

  it('maps the 7250 IXR-X3 onto the X3b faceplate without capturing the X3B name', () => {
    expect(stencilFor('7250 IXR-X3')).toBe('7250 IXR-X3b');
    expect(stencilFor('7250 IXR-X3B')).toBe('7250 IXR-X3b');
  });

  it('aliases only onto stencils that exist', () => {
    for (const platform of ['7220 IXR-H5-64O-512', '7220 IXR-H4-32', '7220 IXR-H5-64', '7250 IXR-X3']) {
      expect(hasFrontPanelMeta(stencilFor(platform))).toBe(true);
    }
  });

  it('keeps look-alike names with a different port layout off the neighbouring stencil', () => {
    expect(stencilFor('7730 SXR-1-32D')).toBe('7730 SXR-1-32D');
    expect(stencilFor('7250 IXR-X1')).toBe('7250 IXR-X1');
  });

  it('resolves EDA platform names that differ from the stencil name only in letter case', () => {
    expect(stencilFor('7250 IXR-X1B')).toBe('7250 IXR-X1b');
    expect(stencilFor('7250 IXR-X3B')).toBe('7250 IXR-X3b');
    expect(stencilFor('7730 SXR-1d-32D')).toBe('7730 SXR-1D-32D');
    expect(stencilFor('7730 SXR-1x-44S')).toBe('7730 SXR-1X-44S');
  });

  it('has no two stencils whose names differ only in letter case', () => {
    const names = frontPanelPlatforms().map((name) => name.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
  });

  it('leaves a platform without a stencil unchanged', () => {
    expect(stencilFor('7220 IXR-H6-64')).toBe('7220 IXR-H6-64');
  });
});

import { describe, expect, it } from 'vitest';
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import type { StyleSpecification } from 'maplibre-gl';
import positron from './fixtures/openfreemap-positron.json';
import { neonify } from './mapStyle';

describe('neonify', () => {
  const style = neonify(positron as unknown as StyleSpecification);
  it('produces a valid MapLibre style', () => {
    expect(validateStyleMin(style as never)).toEqual([]);
  });
  it('turns the city dark', () => {
    const bg = style.layers.find((l) => l.type === 'background') as unknown as { paint: Record<string, string> };
    expect(bg.paint['background-color']).toBe('#0a0919');
    const water = style.layers.find((l) => l.type === 'fill' && l.id.includes('water')) as unknown as { paint: Record<string, string> };
    expect(water.paint['fill-color']).toBe('#0a1a35');
  });
});

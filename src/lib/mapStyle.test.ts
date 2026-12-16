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
    expect(bg.paint['background-color']).toBe('#1a1336');
    const water = style.layers.find((l) => l.type === 'fill' && l.id.includes('water')) as unknown as { paint: Record<string, string> };
    expect(water.paint['fill-color']).toBe('#1f2a63');
  });
});

describe('the city by day', () => {
  const day = neonify(positron as unknown as StyleSpecification, 'light');
  it('is a valid style too', () => {
    expect(validateStyleMin(day as never)).toEqual([]);
  });
  it('has daylight ground and water, dark labels on a light halo', () => {
    const bg = day.layers.find((l) => l.type === 'background') as unknown as { paint: Record<string, string> };
    expect(bg.paint['background-color']).toBe('#f1ecf8');
    const water = day.layers.find((l) => l.type === 'fill' && l.id.includes('water')) as unknown as { paint: Record<string, string> };
    expect(water.paint['fill-color']).toBe('#b9d8f2');
    const label = day.layers.find((l) => l.type === 'symbol') as unknown as { paint: Record<string, string | number> };
    expect(label.paint['text-halo-color']).toBe('#f8f4fd');
  });
  it('keeps the same layers as the night city, only repainted', () => {
    const night = neonify(positron as unknown as StyleSpecification);
    expect(day.layers.map((l) => l.id)).toEqual(night.layers.map((l) => l.id));
  });
});

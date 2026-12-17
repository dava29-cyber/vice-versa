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

describe('quieter streets', () => {
  type Paint = Record<string, unknown>;
  const paintOf = (s: StyleSpecification, id: string) => (s.layers.find((l) => l.id === id) as unknown as { paint: Paint }).paint;
  /** a value, or the branch of a ['match', ['get','class'], …] expression that a road class takes */
  const forClass = (v: unknown, cls: string): unknown => {
    if (!Array.isArray(v) || v[0] !== 'match') return v;
    for (let i = 2; i < v.length - 1; i += 2) {
      const keys = Array.isArray(v[i]) ? v[i] : [v[i]];
      if (keys.includes(cls)) return v[i + 1];
    }
    return v[v.length - 1];
  };
  const lum = (hex: string) => {
    const f = (i: number) => { const x = parseInt(hex.slice(i, i + 2), 16) / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f(1) + 0.7152 * f(3) + 0.0722 * f(5);
  };
  for (const light of ['dark', 'light'] as const) {
    const s = neonify(positron as unknown as StyleSpecification, light);
    it(`${light}: minor streets are fainter than secondary, secondary fainter than major`, () => {
      const minor = paintOf(s, 'highway_minor')['line-opacity'] as number;
      const major = paintOf(s, 'highway_major_inner');
      const secondary = forClass(major['line-opacity'], 'secondary') as number;
      const primary = forClass(major['line-opacity'], 'primary') as number;
      expect(minor).toBeLessThan(secondary);
      expect(secondary).toBeLessThan(primary);
      expect(paintOf(s, 'highway_path')['line-opacity'] as number).toBeLessThanOrEqual(minor);
      expect(forClass(major['line-color'], 'tertiary')).not.toBe(forClass(major['line-color'], 'primary'));
    });
  }
  it('night minor streets are nearly the ground colour', () => {
    expect(lum(paintOf(neonify(positron as unknown as StyleSpecification), 'highway_minor')['line-color'] as string)).toBeLessThan(0.05);
  });
});

import type { StyleSpecification, LayerSpecification } from 'maplibre-gl';
import { tr } from '../i18n';

/** Free OpenStreetMap vector tiles, no API key. We restyle them into a neon night city. */
const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';

/** The city by night (default) and by day: same streets, same pink arteries, different light. */
interface Palette {
  bg: string; water: string; park: string; building: string; buildingEdge: string; airport: string; ice: string; extrusion: string;
  waterway: string; boundary: string; rail: string; motorway: string; major: string; secondary: string; minor: string; path: string;
  label: string; waterLabel: string; roadLabel: string; otherLabel: string; halo: string; iconOpacity: number;
  /** street hierarchy: side streets and paths recede, secondary arteries sit between them and the main ones */
  minorOpacity: number; pathOpacity: number; secondaryOpacity: number; majorOpacity: number;
}
const NIGHT: Palette = {
  bg: '#1a1336', water: '#1f2a63', park: '#1b2b45', building: '#2a2150', buildingEdge: '#2a2552', airport: '#211a45', ice: '#262a4a', extrusion: '#2f2558',
  waterway: '#33508f', boundary: '#6a4a9c', rail: '#3c3466', motorway: '#ff8ec4', major: '#d77bb0', secondary: '#8a6bc0', minor: '#2e2858', path: '#3a3368',
  label: '#fff4fb', waterLabel: '#8fb6ff', roadLabel: '#9f94cc', otherLabel: '#c6bce6', halo: '#1a1336', iconOpacity: 0.55,
  minorOpacity: 0.55, pathOpacity: 0.4, secondaryOpacity: 0.7, majorOpacity: 0.85,
};
const DAY: Palette = {
  bg: '#f1ecf8', water: '#b9d8f2', park: '#d7ecd9', building: '#e6ddf3', buildingEdge: '#d6c9ea', airport: '#ebe4f5', ice: '#eef2fa', extrusion: '#ddd2ee',
  waterway: '#8fbde6', boundary: '#a98bd6', rail: '#c9bde0', motorway: '#ff7fb8', major: '#f39bc4', secondary: '#d9c8ee', minor: '#faf7fd', path: '#ddd2ee',
  label: '#2a1f4d', waterLabel: '#3f6fa3', roadLabel: '#6c6290', otherLabel: '#4f4578', halo: '#f8f4fd', iconOpacity: 0.7,
  minorOpacity: 0.85, pathOpacity: 0.6, secondaryOpacity: 0.9, majorOpacity: 0.95,
};
export type MapLight = 'dark' | 'light';
const PALETTE: Record<MapLight, Palette> = { dark: NIGHT, light: DAY };

const fallback = (c: Palette): StyleSpecification => ({
  version: 8,
  sources: {},
  layers: [{ id: 'background', type: 'background', paint: { 'background-color': c.bg } }],
});

const has = (id: string, ...words: string[]) => words.some((w) => id.includes(w));

function fillColor(id: string, c: Palette): string {
  if (has(id, 'water', 'ocean', 'sea')) return c.water;
  if (has(id, 'park', 'wood', 'grass', 'forest', 'landcover', 'garden', 'golf', 'cemetery')) return c.park;
  if (has(id, 'building')) return c.building;
  if (has(id, 'aeroway', 'airport')) return c.airport;
  if (has(id, 'ice', 'glacier')) return c.ice;
  return c.bg;
}

type Paintable = string | number | unknown[];
/** The main-road layers carry primary, secondary, tertiary and trunk together: split them by road class. */
const byClass = (secondary: Paintable, major: Paintable): Paintable => ['match', ['get', 'class'], ['secondary', 'tertiary'], secondary, major];

function lineStyle(id: string, c: Palette): { color: Paintable; opacity?: Paintable } {
  if (has(id, 'waterway', 'river', 'stream')) return { color: c.waterway };
  if (has(id, 'boundary', 'admin')) return { color: c.boundary, opacity: 0.6 };
  if (has(id, 'rail', 'transit')) return { color: c.rail, opacity: 0.8 };
  if (has(id, 'casing')) return { color: c.bg };
  if (has(id, 'motorway', 'trunk')) return { color: c.motorway, opacity: 0.85 };
  if (has(id, 'major', 'primary')) return { color: byClass(c.secondary, c.major), opacity: byClass(c.secondaryOpacity, c.majorOpacity) };
  if (has(id, 'secondary', 'tertiary')) return { color: c.secondary, opacity: c.secondaryOpacity };
  if (has(id, 'aeroway', 'runway', 'taxiway')) return { color: c.path };
  if (has(id, 'path', 'track', 'pedestrian', 'footway', 'cycle')) return { color: c.path, opacity: c.pathOpacity };
  return { color: c.minor, opacity: c.minorOpacity };
}

function textColor(id: string, c: Palette): string {
  if (has(id, 'place', 'city', 'town', 'country', 'state')) return c.label;
  if (has(id, 'water')) return c.waterLabel;
  if (has(id, 'road', 'highway', 'street', 'transportation')) return c.roadLabel;
  return c.otherLabel;
}

export function neonify(style: StyleSpecification, light: MapLight = 'dark'): StyleSpecification {
  const c = PALETTE[light];
  const layers = style.layers.map((layer): LayerSpecification => {
    const l = structuredClone(layer) as LayerSpecification & { paint?: Record<string, unknown> };
    const id = l.id.toLowerCase();
    l.paint ??= {};
    const paint = l.paint as Record<string, unknown>;
    switch (l.type) {
      case 'background':
        paint['background-color'] = c.bg;
        break;
      case 'fill':
        paint['fill-color'] = fillColor(id, c);
        delete paint['fill-pattern'];
        if (has(id, 'building')) paint['fill-outline-color'] = c.buildingEdge;
        else delete paint['fill-outline-color'];
        break;
      case 'fill-extrusion':
        paint['fill-extrusion-color'] = c.extrusion;
        break;
      case 'line': {
        const s = lineStyle(id, c);
        paint['line-color'] = s.color;
        if (s.opacity != null) paint['line-opacity'] = s.opacity;
        break;
      }
      case 'symbol':
        paint['text-color'] = textColor(id, c);
        paint['text-halo-color'] = c.halo;
        paint['text-halo-width'] = 1.4;
        paint['icon-opacity'] = c.iconOpacity;
        break;
    }
    return l;
  });
  return { ...style, layers };
}

let base: Promise<StyleSpecification | null> | null = null;
/** The street data is fetched once; each theme repaints it. */
export async function loadNeonStyle(light: MapLight = 'dark'): Promise<StyleSpecification> {
  base ??= fetch(STYLE_URL).then((r) => (r.ok ? (r.json() as Promise<StyleSpecification>) : null)).catch(() => null);
  const style = await base;
  if (!style) { base = null; return fallback(PALETTE[light]); }
  return neonify(style, light);
}

export interface PlaceResult { name: string; detail: string; lat: number; lng: number }

/** Place search via Photon (free OpenStreetMap geocoder). */
export async function searchPlaces(q: string, near?: { lat: number; lng: number } | null): Promise<PlaceResult[]> {
  const bias = near ? `&lat=${near.lat}&lon=${near.lng}` : '';
  const res = await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=6${bias}`);
  if (!res.ok) return [];
  const data = await res.json();
  return (data.features ?? []).map((f: { properties: Record<string, string>; geometry: { coordinates: [number, number] } }) => ({
    name: f.properties.name ?? f.properties.street ?? tr().map.unnamed,
    detail: [f.properties.street, f.properties.city, f.properties.country].filter(Boolean).join(', '),
    lng: f.geometry.coordinates[0],
    lat: f.geometry.coordinates[1],
  }));
}

export async function reverseName(lat: number, lng: number): Promise<string> {
  try {
    const res = await fetch(`https://photon.komoot.io/reverse?lat=${lat}&lon=${lng}&limit=1`);
    const data = await res.json();
    const p = data.features?.[0]?.properties;
    return p ? p.name ?? [p.housenumber, p.street].filter(Boolean).join(' ') ?? tr().composer.droppedPin : tr().composer.droppedPin;
  } catch {
    return tr().composer.droppedPin;
  }
}

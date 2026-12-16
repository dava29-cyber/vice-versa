import type { StyleSpecification, LayerSpecification } from 'maplibre-gl';
import { tr } from '../i18n';

/** Free OpenStreetMap vector tiles, no API key. We restyle them into a neon night city. */
const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';

const FALLBACK: StyleSpecification = {
  version: 8,
  sources: {},
  layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#1a1336' } }],
};

const has = (id: string, ...words: string[]) => words.some((w) => id.includes(w));

function fillColor(id: string): string {
  if (has(id, 'water', 'ocean', 'sea')) return '#1f2a63';
  if (has(id, 'park', 'wood', 'grass', 'forest', 'landcover', 'garden', 'golf', 'cemetery')) return '#1b2b45';
  if (has(id, 'building')) return '#2a2150';
  if (has(id, 'aeroway', 'airport')) return '#211a45';
  if (has(id, 'ice', 'glacier')) return '#262a4a';
  return '#1a1336';
}

function lineStyle(id: string): { color: string; opacity?: number } {
  if (has(id, 'waterway', 'river', 'stream')) return { color: '#33508f' };
  if (has(id, 'boundary', 'admin')) return { color: '#6a4a9c', opacity: 0.6 };
  if (has(id, 'rail', 'transit')) return { color: '#3c3466', opacity: 0.8 };
  if (has(id, 'casing')) return { color: '#1a1336' };
  if (has(id, 'motorway', 'trunk')) return { color: '#ff8ec4', opacity: 0.85 };
  if (has(id, 'major', 'primary')) return { color: '#d77bb0', opacity: 0.85 };
  if (has(id, 'secondary', 'tertiary')) return { color: '#8a6bc0', opacity: 0.85 };
  if (has(id, 'aeroway', 'runway', 'taxiway')) return { color: '#3a3368' };
  if (has(id, 'path', 'track', 'pedestrian', 'footway', 'cycle')) return { color: '#3a3368', opacity: 0.7 };
  return { color: '#3d3470' };
}

function textColor(id: string): string {
  if (has(id, 'place', 'city', 'town', 'country', 'state')) return '#fff4fb';
  if (has(id, 'water')) return '#8fb6ff';
  if (has(id, 'road', 'highway', 'street', 'transportation')) return '#b3a8dc';
  return '#c6bce6';
}

export function neonify(style: StyleSpecification): StyleSpecification {
  const layers = style.layers.map((layer): LayerSpecification => {
    const l = structuredClone(layer) as LayerSpecification & { paint?: Record<string, unknown> };
    const id = l.id.toLowerCase();
    l.paint ??= {};
    const paint = l.paint as Record<string, unknown>;
    switch (l.type) {
      case 'background':
        paint['background-color'] = '#1a1336';
        break;
      case 'fill':
        paint['fill-color'] = fillColor(id);
        delete paint['fill-pattern'];
        if (has(id, 'building')) paint['fill-outline-color'] = '#2a2552';
        else delete paint['fill-outline-color'];
        break;
      case 'fill-extrusion':
        paint['fill-extrusion-color'] = '#2f2558';
        break;
      case 'line': {
        const s = lineStyle(id);
        paint['line-color'] = s.color;
        if (s.opacity != null) paint['line-opacity'] = s.opacity;
        break;
      }
      case 'symbol':
        paint['text-color'] = textColor(id);
        paint['text-halo-color'] = '#1a1336';
        paint['text-halo-width'] = 1.4;
        paint['icon-opacity'] = 0.55;
        break;
    }
    return l;
  });
  return { ...style, layers };
}

export async function loadNeonStyle(): Promise<StyleSpecification> {
  try {
    const res = await fetch(STYLE_URL);
    if (!res.ok) throw new Error(String(res.status));
    return neonify((await res.json()) as StyleSpecification);
  } catch {
    return FALLBACK;
  }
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

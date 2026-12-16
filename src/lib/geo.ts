import { fmtNum } from '../i18n/format';
export interface LatLng { lat: number; lng: number }

export function distanceM(a: LatLng, b: LatLng): number {
  const R = 6371000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** "120 m" / "1.2 km" (120 м / 1,2 км). */
export function formatDistance(m: number): string {
  if (m < 1000) return fmtNum(Math.round(m / 10) * 10, { style: 'unit', unit: 'meter' });
  const digits = m < 10000 ? 1 : 0;
  return fmtNum(m / 1000, { style: 'unit', unit: 'kilometer', minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function directionsUrl(lat: number, lng: number, name = ''): string {
  const q = name ? `&q=${encodeURIComponent(name)}` : '';
  return `https://maps.apple.com/?daddr=${lat},${lng}${q}`;
}

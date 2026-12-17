// Verified outside sources for places, prices and opening hours. None is connected: V has no live data and the
// system prompt tells it so, so it never names a venue, price or address as fact.
//
// To add one later (each needs the owner's approval, and its own terms and costs checked):
//   1. implement PlaceSource for it (a free, official API: e.g. the city's open data, or a map provider);
//   2. return it from placeSources() when its key is set;
//   3. the server then offers V a `find_places` tool and passes results back with their source and date,
//      and the app shows the source under V's answer.
// Paid web search is not used without the owner's explicit permission.

export interface Place {
  name: string;
  address: string;
  kind: string;
  /** where the fact comes from, shown to the person */
  source: string;
  /** when the source last confirmed it */
  checkedAt: string;
  url?: string;
  priceLevel?: 1 | 2 | 3 | 4;
  openNow?: boolean;
}

export interface PlaceQuery { what: string; near: { lat: number; lng: number } | null; budgetUsd?: number }

export interface PlaceSource {
  id: string;
  /** the terms say we may show and keep these results */
  termsChecked: boolean;
  search(q: PlaceQuery, signal: AbortSignal): Promise<Place[]>;
}

/** Sources V may use. Empty: nothing is connected yet. */
export function placeSources(_env: Record<string, string | undefined>): PlaceSource[] {
  return [];
}

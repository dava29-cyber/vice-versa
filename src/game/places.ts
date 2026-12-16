import type { PlaceKind } from './types';
import { tr } from '../i18n';

export const PLACE_KINDS: { id: PlaceKind; label: string; icon: string }[] = [
  { id: 'home', icon: 'home', get label() { return tr().place.home; } },
  { id: 'work', icon: 'briefcase', get label() { return tr().place.work; } },
  { id: 'gym', icon: 'dumbbell', get label() { return tr().place.gym; } },
  { id: 'hobby', icon: 'palette', get label() { return tr().place.hobby; } },
  { id: 'food', icon: 'utensils', get label() { return tr().place.food; } },
  { id: 'other', icon: 'pin', get label() { return tr().place.other; } },
];

export const placeIcon = (k: PlaceKind) => PLACE_KINDS.find((x) => x.id === k)?.icon ?? 'pin';

import type { PlaceKind } from './types';

export const PLACE_KINDS: { id: PlaceKind; label: string; icon: string }[] = [
  { id: 'home', label: 'Home', icon: 'home' },
  { id: 'work', label: 'Work', icon: 'briefcase' },
  { id: 'gym', label: 'Gym', icon: 'dumbbell' },
  { id: 'hobby', label: 'Hobby', icon: 'palette' },
  { id: 'food', label: 'Food', icon: 'utensils' },
  { id: 'other', label: 'Other', icon: 'pin' },
];

export const placeIcon = (k: PlaceKind) => PLACE_KINDS.find((x) => x.id === k)?.icon ?? 'pin';

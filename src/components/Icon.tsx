import {
  Heart, Wine, Compass, Zap, ShoppingBag, Gem, Clapperboard, BadgeCheck, Crown, Eye, Camera, Send,
  CalendarCheck, Flame, Banknote, Star, Trophy, Gift, Hand, Coffee, Film, Utensils, Sparkles, Car,
  Map, ListChecks, BarChart3, Smartphone, Plus, X, Check, ChevronRight, MapPin, Clock, Lock, Navigation,
  LocateFixed, Dice5, Users, Camera as Cam, Bell, Volume2, VolumeX, LogOut, Copy, Trash2, RefreshCw,
  Search, Target, Shield, Music, Pizza, Plane, Bath, Ticket, Landmark, PiggyBank, House, Briefcase, Dumbbell, Palette, Pencil, Languages, Download, Sun, Moon,
  Repeat, Tag, Wallet, Receipt, Archive, TriangleAlert, PawPrint, BookOpen, Baby, Shirt, HeartPulse, Wifi, GraduationCap, Gamepad2,
  ShoppingCart, ClipboardList, Circle, CircleCheck, Scale, EyeOff, Settings, MessageCircle,
  ChevronLeft, Paperclip, CheckCheck, Reply, Square, Ellipsis, AtSign,
  type LucideProps,
} from 'lucide-react';
import type { ComponentType } from 'react';

const ICONS: Record<string, ComponentType<LucideProps>> = {
  heart: Heart, wine: Wine, compass: Compass, zap: Zap, bag: ShoppingBag, gem: Gem,
  clapperboard: Clapperboard, badge: BadgeCheck, crown: Crown, eye: Eye, 'eye-off': EyeOff, settings: Settings, chat: MessageCircle, camera: Camera, send: Send,
  calendar: CalendarCheck, flame: Flame, cash: Banknote, star: Star, trophy: Trophy, gift: Gift,
  hand: Hand, coffee: Coffee, film: Film, utensils: Utensils, sparkles: Sparkles, car: Car,
  map: Map, jobs: ListChecks, stats: BarChart3, phone: Smartphone, plus: Plus, x: X, check: Check,
  chevron: ChevronRight, pin: MapPin, clock: Clock, lock: Lock, nav: Navigation, locate: LocateFixed,
  dice: Dice5, users: Users, cam: Cam, bell: Bell, sound: Volume2, mute: VolumeX, logout: LogOut,
  copy: Copy, trash: Trash2, refresh: RefreshCw, search: Search, target: Target, shield: Shield,
  music: Music, pizza: Pizza, plane: Plane, bath: Bath, ticket: Ticket, bank: Landmark, piggy: PiggyBank,
  home: House, briefcase: Briefcase, dumbbell: Dumbbell, palette: Palette, edit: Pencil, lang: Languages, download: Download, sun: Sun, moon: Moon,
  repeat: Repeat, tag: Tag, wallet: Wallet, receipt: Receipt, archive: Archive, alert: TriangleAlert, paw: PawPrint, book: BookOpen,
  baby: Baby, shirt: Shirt, health: HeartPulse, wifi: Wifi, school: GraduationCap, game: Gamepad2,
  back: ChevronLeft, clip: Paperclip, 'check-check': CheckCheck, reply: Reply, stop: Square, more: Ellipsis, at: AtSign,
  cart: ShoppingCart, list: ClipboardList, circle: Circle, 'circle-check': CircleCheck, scale: Scale,
};

/** Icons a couple can give their own money category. */
export const CATEGORY_ICONS = ['tag', 'heart', 'paw', 'baby', 'health', 'shirt', 'book', 'school', 'game', 'wifi', 'gift', 'coffee', 'utensils', 'car', 'plane', 'music', 'ticket', 'dumbbell', 'home', 'sparkles'];

export const SHOP_ICONS = ['gift', 'hand', 'coffee', 'film', 'utensils', 'sparkles', 'car', 'heart', 'music', 'pizza', 'plane', 'bath', 'ticket', 'wine'];

export function Icon({ name, size = 20, ...rest }: { name: string; size?: number } & LucideProps) {
  const C = ICONS[name] ?? Gift;
  return <C size={size} strokeWidth={2.2} {...rest} />;
}

// Набір іконок категорій (Lucide). Тримаємо явний список, щоб у збірку не потрапили всі 1 500 іконок.
import {
  Baby, Beer, Bike, BookOpen, Briefcase, Bus, Camera, Car, Cat, Cigarette, Circle, Coffee, Dog, Dumbbell, Ellipsis,
  Flower2, Fuel, Gamepad2, Gem, Gift, GraduationCap, Hammer, HeartPulse, House, Landmark, Music, Package,
  PartyPopper, PiggyBank, Pill, Pizza, Plane, Repeat, Scissors, Shield, Shirt, ShoppingBasket, Smartphone, Sofa,
  Soup, Sparkles, Ticket, Train, TrendingUp, Utensils, Wifi, Wine, Wrench, Zap,
  type LucideIcon,
} from "lucide-react";

export const ICONS: Record<string, LucideIcon> = {
  "shopping-basket": ShoppingBasket, utensils: Utensils, soup: Soup, coffee: Coffee, pizza: Pizza, beer: Beer,
  house: House, sofa: Sofa, hammer: Hammer, zap: Zap, wifi: Wifi,
  bus: Bus, car: Car, fuel: Fuel, train: Train, bike: Bike, wrench: Wrench, plane: Plane,
  "heart-pulse": HeartPulse, pill: Pill, dumbbell: Dumbbell, sparkles: Sparkles, scissors: Scissors, shirt: Shirt,
  "party-popper": PartyPopper, "gamepad-2": Gamepad2, music: Music, ticket: Ticket, camera: Camera,
  repeat: Repeat, smartphone: Smartphone, gift: Gift, "flower-2": Flower2, cat: Cat, dog: Dog, baby: Baby,
  gem: Gem, "graduation-cap": GraduationCap, "book-open": BookOpen, briefcase: Briefcase,
  shield: Shield, package: Package, wine: Wine, cigarette: Cigarette, ellipsis: Ellipsis,
  "piggy-bank": PiggyBank, landmark: Landmark, "trending-up": TrendingUp, circle: Circle,
};

export function CategoryIcon({ name, color, size = 20 }: { name: string; color: string; size?: number }) {
  const Icon = ICONS[name] ?? Circle;
  return (
    <span className="cat-icon" style={{ background: `${color}1F`, color, width: size * 2, height: size * 2 }}>
      <Icon size={size} strokeWidth={1.75} />
    </span>
  );
}

import {
  CarFront,
  ContactRound,
  IdCard,
  Sprout,
  Vote,
  Fingerprint,
  CreditCard,
  ShoppingBasket,
  Zap,
  Smartphone,
  Tv,
  FileCheck2,
  type LucideIcon,
} from "lucide-react";
const icons: Record<string, LucideIcon> = {
  car: CarFront,
  id: ContactRound,
  licence: IdCard,
  farmer: Sprout,
  voter: Vote,
  fingerprint: Fingerprint,
  credit: CreditCard,
  ration: ShoppingBasket,
  electricity: Zap,
  mobile: Smartphone,
  dth: Tv,
};
export function ServiceIcon({ icon, size = 23 }: { icon: string; size?: number }) {
  const Icon = icons[icon] || FileCheck2;
  return <Icon size={size} strokeWidth={1.7} />;
}

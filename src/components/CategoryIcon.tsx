import {
  Award,
  Backpack,
  Banknote,
  BedDouble,
  BookOpen,
  Briefcase,
  Building2,
  Bus,
  CircleDollarSign,
  Film,
  GraduationCap,
  HeartPulse,
  Home,
  Landmark,
  Laptop,
  Package,
  PiggyBank,
  Repeat,
  RotateCcw,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Store,
  TrendingUp,
  Users,
  Utensils,
  Wallet,
  Zap,
  type LucideProps,
} from 'lucide-react';
import type { TransactionCategory } from '../types/expense';

interface CategoryIconProps extends LucideProps {
  category: TransactionCategory;
}

export function CategoryIcon({ category, ...props }: CategoryIconProps) {
  switch (category) {
    case 'Food':
      return <Utensils {...props} />;
    case 'Groceries':
      return <ShoppingCart {...props} />;
    case 'Housing & Rent':
      return <Home {...props} />;
    case 'Hostel':
      return <BedDouble {...props} />;
    case 'Utilities & Bills':
      return <Zap {...props} />;
    case 'Shopping':
      return <ShoppingBag {...props} />;
    case 'Books & Stationery':
      return <BookOpen {...props} />;
    case 'Education & Learning':
      return <GraduationCap {...props} />;
    case 'Travel & Transport':
      return <Bus {...props} />;
    case 'Personal Care':
      return <Sparkles {...props} />;
    case 'Entertainment':
      return <Film {...props} />;
    case 'Essentials / Basics':
      return <Backpack {...props} />;
    case 'Medical':
      return <HeartPulse {...props} />;
    case 'Subscriptions':
      return <Repeat {...props} />;
    case 'Business & Operations':
      return <Building2 {...props} />;
    case 'Tax & Insurance':
      return <ShieldCheck {...props} />;
    case 'Investing':
      return <TrendingUp {...props} />;
    case 'Others':
      return <Package {...props} />;
    case 'Salary':
      return <Landmark {...props} />;
    case 'Business Revenue':
      return <Store {...props} />;
    case 'Freelance & Consulting':
      return <Laptop {...props} />;
    case 'Pocket Money':
      return <Wallet {...props} />;
    case 'Allowance':
      return <Banknote {...props} />;
    case 'Scholarship':
      return <Award {...props} />;
    case 'Part-time Income':
      return <Briefcase {...props} />;
    case 'Rental & Dividends':
      return <PiggyBank {...props} />;
    case 'Family Contribution':
      return <Users {...props} />;
    case 'Refunds':
      return <RotateCcw {...props} />;
    case 'Other Income':
      return <CircleDollarSign {...props} />;
  }
}

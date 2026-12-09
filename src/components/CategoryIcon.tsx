import {
  ArrowLeftRight,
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
  Hammer,
  HeartHandshake,
  HeartPulse,
  Home,
  Landmark,
  Laptop,
  Megaphone,
  Package,
  PiggyBank,
  Receipt,
  Repeat,
  RotateCcw,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Store,
  Tag,
  TrendingUp,
  Trophy,
  UserCheck,
  Users,
  Utensils,
  Wallet,
  Wrench,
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
    case 'Home & Maintenance':
      return <Hammer {...props} />;
    case 'Family & Kids':
      return <HeartHandshake {...props} />;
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
    case 'Purchase':
      return <Receipt {...props} />;
    case 'Business & Operations':
      return <Building2 {...props} />;
    case 'Payroll & Contractors':
      return <UserCheck {...props} />;
    case 'Supplies & Equipment':
      return <Wrench {...props} />;
    case 'Marketing & Ads':
      return <Megaphone {...props} />;
    case 'Tax & Insurance':
      return <ShieldCheck {...props} />;
    case 'Investing':
      return <TrendingUp {...props} />;
    case 'Others':
      return <Package {...props} />;
    case 'Salary':
      return <Landmark {...props} />;
    case 'Bonus & Commission':
      return <Trophy {...props} />;
    case 'Business Income':
    case 'Business Revenue':
      return <Store {...props} />;
    case 'Sales':
      return <TrendingUp {...props} />;
    case 'Client Retainer':
      return <Briefcase {...props} />;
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
    case 'Household Budget':
      return <Home {...props} />;
    case 'Family Contribution':
      return <Users {...props} />;
    case 'Refunds':
      return <RotateCcw {...props} />;
    case 'Other Income':
      return <CircleDollarSign {...props} />;
    case 'Contri & Settlement':
    case 'Account Transfer':
      return <ArrowLeftRight {...props} />;
    default:
      return <Tag {...props} />;
  }
}

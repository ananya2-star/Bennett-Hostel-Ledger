import type { Timestamp } from 'firebase/firestore';

export const TRANSACTION_TYPES = ['expense', 'income'] as const;
export type TransactionType = (typeof TRANSACTION_TYPES)[number];

export const PAYMENT_METHODS = ['Cash', 'Online'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const LEDGER_PROFILES = [
  'student',
  'professional',
  'household',
  'business',
] as const;
export type LedgerProfile = (typeof LEDGER_PROFILES)[number];

export const EXPENSE_CATEGORIES = [
  'Food',
  'Groceries',
  'Housing & Rent',
  'Hostel',
  'Utilities & Bills',
  'Shopping',
  'Books & Stationery',
  'Education & Learning',
  'Travel & Transport',
  'Personal Care',
  'Entertainment',
  'Essentials / Basics',
  'Medical',
  'Subscriptions',
  'Business & Operations',
  'Tax & Insurance',
  'Investing',
  'Others',
] as const;

export const INCOME_CATEGORIES = [
  'Salary',
  'Business Revenue',
  'Freelance & Consulting',
  'Pocket Money',
  'Allowance',
  'Scholarship',
  'Part-time Income',
  'Rental & Dividends',
  'Family Contribution',
  'Refunds',
  'Other Income',
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];
export type IncomeCategory = (typeof INCOME_CATEGORIES)[number];
export type TransactionCategory = ExpenseCategory | IncomeCategory;

export interface LedgerProfileMeta {
  id: LedgerProfile;
  label: string;
  tagline: string;
  expenseCategories: readonly ExpenseCategory[];
  incomeCategories: readonly IncomeCategory[];
  defaultExpenseCategory: ExpenseCategory;
  defaultIncomeCategory: IncomeCategory;
}

export const LEDGER_PROFILE_META: Record<LedgerProfile, LedgerProfileMeta> = {
  student: {
    id: 'student',
    label: 'Student',
    tagline: 'Campus meals, hostel & pocket money',
    expenseCategories: [
      'Food',
      'Hostel',
      'Books & Stationery',
      'Travel & Transport',
      'Essentials / Basics',
      'Entertainment',
      'Shopping',
      'Subscriptions',
      'Personal Care',
      'Medical',
      'Investing',
      'Others',
    ],
    incomeCategories: [
      'Pocket Money',
      'Allowance',
      'Scholarship',
      'Part-time Income',
      'Refunds',
      'Other Income',
    ],
    defaultExpenseCategory: 'Food',
    defaultIncomeCategory: 'Pocket Money',
  },
  professional: {
    id: 'professional',
    label: 'Professional',
    tagline: 'Salary, rent, commute & investments',
    expenseCategories: [
      'Housing & Rent',
      'Food',
      'Groceries',
      'Utilities & Bills',
      'Travel & Transport',
      'Subscriptions',
      'Shopping',
      'Personal Care',
      'Entertainment',
      'Medical',
      'Tax & Insurance',
      'Investing',
      'Others',
    ],
    incomeCategories: [
      'Salary',
      'Freelance & Consulting',
      'Rental & Dividends',
      'Part-time Income',
      'Refunds',
      'Other Income',
    ],
    defaultExpenseCategory: 'Food',
    defaultIncomeCategory: 'Salary',
  },
  household: {
    id: 'household',
    label: 'Household',
    tagline: 'Groceries, utilities, family & home',
    expenseCategories: [
      'Groceries',
      'Housing & Rent',
      'Utilities & Bills',
      'Food',
      'Essentials / Basics',
      'Medical',
      'Education & Learning',
      'Travel & Transport',
      'Personal Care',
      'Shopping',
      'Tax & Insurance',
      'Others',
    ],
    incomeCategories: [
      'Salary',
      'Family Contribution',
      'Rental & Dividends',
      'Allowance',
      'Refunds',
      'Other Income',
    ],
    defaultExpenseCategory: 'Groceries',
    defaultIncomeCategory: 'Family Contribution',
  },
  business: {
    id: 'business',
    label: 'Business',
    tagline: 'Revenue, operations, payroll & taxes',
    expenseCategories: [
      'Business & Operations',
      'Housing & Rent',
      'Utilities & Bills',
      'Travel & Transport',
      'Subscriptions',
      'Tax & Insurance',
      'Shopping',
      'Food',
      'Investing',
      'Others',
    ],
    incomeCategories: [
      'Business Revenue',
      'Freelance & Consulting',
      'Rental & Dividends',
      'Refunds',
      'Other Income',
    ],
    defaultExpenseCategory: 'Business & Operations',
    defaultIncomeCategory: 'Business Revenue',
  },
};

export interface ExpenseRecord {
  id: string;
  userId: string;
  type: TransactionType;
  paymentMethod: PaymentMethod | null;
  onlineAccount?: string;
  date: string; // YYYY-MM-DD
  monthKey: string; // YYYY-MM
  category: TransactionCategory;
  customCategory?: string;
  amount: number;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface MonthlyBudgetRecord {
  userId: string;
  monthKey: string; // YYYY-MM
  amount: number;
  alertThresholdPct?: number;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export type ThemePreference = 'light' | 'dark';

export interface UserPreferences {
  theme?: ThemePreference;
  deviceAlertsEnabled?: boolean;
  lastSelectedMonth?: string;
  ledgerProfile?: LedgerProfile;
  usesMultipleOnlineAccounts?: boolean;
  onlineAccounts?: string[];
}

export interface CategoryMeta {
  id: TransactionCategory;
  label: string;
  shortLabel: string;
  barColor: string;
  darkBarColor: string;
  progressColor: string;
  iconBg: string;
  iconText: string;
}

export const CATEGORY_META: Record<TransactionCategory, CategoryMeta> = {
  Food: {
    id: 'Food',
    label: 'Food',
    shortLabel: 'Food',
    barColor: '#1E6B4B',
    darkBarColor: '#52B788',
    progressColor: 'bg-[#1E6B4B] dark:bg-[#52B788]',
    iconBg: 'bg-[#E3F5EB] dark:bg-[#1B3529]',
    iconText: 'text-[#1E6B4B] dark:text-[#8EE0B4]',
  },
  Groceries: {
    id: 'Groceries',
    label: 'Groceries',
    shortLabel: 'Grocery',
    barColor: '#2D8659',
    darkBarColor: '#6AD19E',
    progressColor: 'bg-[#2D8659] dark:bg-[#6AD19E]',
    iconBg: 'bg-[#E5F7EE] dark:bg-[#1D392B]',
    iconText: 'text-[#236B47] dark:text-[#92E5BA]',
  },
  'Housing & Rent': {
    id: 'Housing & Rent',
    label: 'Housing & Rent',
    shortLabel: 'Rent',
    barColor: '#2C5E8A',
    darkBarColor: '#76B0E0',
    progressColor: 'bg-[#2C5E8A] dark:bg-[#76B0E0]',
    iconBg: 'bg-[#E5F0FB] dark:bg-[#1E2E3E]',
    iconText: 'text-[#2C5E8A] dark:text-[#98C5EB]',
  },
  Hostel: {
    id: 'Hostel',
    label: 'Hostel',
    shortLabel: 'Hostel',
    barColor: '#2D6A4F',
    darkBarColor: '#74C69D',
    progressColor: 'bg-[#2D6A4F] dark:bg-[#74C69D]',
    iconBg: 'bg-[#E7F4EC] dark:bg-[#1F352A]',
    iconText: 'text-[#2D6A4F] dark:text-[#A3D9BD]',
  },
  'Utilities & Bills': {
    id: 'Utilities & Bills',
    label: 'Utilities & Bills',
    shortLabel: 'Bills',
    barColor: '#D9822B',
    darkBarColor: '#F3B368',
    progressColor: 'bg-[#D9822B] dark:bg-[#F3B368]',
    iconBg: 'bg-[#FFF1DF] dark:bg-[#382917]',
    iconText: 'text-[#A85F18] dark:text-[#F6C486]',
  },
  Shopping: {
    id: 'Shopping',
    label: 'Shopping',
    shortLabel: 'Shop',
    barColor: '#7C5E99',
    darkBarColor: '#B596D4',
    progressColor: 'bg-[#7C5E99] dark:bg-[#B596D4]',
    iconBg: 'bg-[#F2ECFA] dark:bg-[#2C2336]',
    iconText: 'text-[#63487E] dark:text-[#CAAEE6]',
  },
  'Books & Stationery': {
    id: 'Books & Stationery',
    label: 'Books & Stationery',
    shortLabel: 'Books',
    barColor: '#3D5A6C',
    darkBarColor: '#7EA1B7',
    progressColor: 'bg-[#3D5A6C] dark:bg-[#7EA1B7]',
    iconBg: 'bg-[#EBF0F3] dark:bg-[#212E36]',
    iconText: 'text-[#3D5A6C] dark:text-[#9CBBD0]',
  },
  'Education & Learning': {
    id: 'Education & Learning',
    label: 'Education & Learning',
    shortLabel: 'Study',
    barColor: '#456990',
    darkBarColor: '#88AED6',
    progressColor: 'bg-[#456990] dark:bg-[#88AED6]',
    iconBg: 'bg-[#EAF1F8] dark:bg-[#202D3A]',
    iconText: 'text-[#365577] dark:text-[#A2C3E6]',
  },
  'Travel & Transport': {
    id: 'Travel & Transport',
    label: 'Travel & Transport',
    shortLabel: 'Travel',
    barColor: '#2B7A78',
    darkBarColor: '#6FC4C1',
    progressColor: 'bg-[#2B7A78] dark:bg-[#6FC4C1]',
    iconBg: 'bg-[#E3F4F3] dark:bg-[#1B3433]',
    iconText: 'text-[#20615F] dark:text-[#8CD6D4]',
  },
  'Personal Care': {
    id: 'Personal Care',
    label: 'Personal Care',
    shortLabel: 'Care',
    barColor: '#B86B43',
    darkBarColor: '#E59F7A',
    progressColor: 'bg-[#B86B43] dark:bg-[#E59F7A]',
    iconBg: 'bg-[#FBEDE6] dark:bg-[#35241B]',
    iconText: 'text-[#965230] dark:text-[#EEB596]',
  },
  Entertainment: {
    id: 'Entertainment',
    label: 'Entertainment',
    shortLabel: 'Fun',
    barColor: '#C45B6E',
    darkBarColor: '#EA91A1',
    progressColor: 'bg-[#C45B6E] dark:bg-[#EA91A1]',
    iconBg: 'bg-[#FCEBEF] dark:bg-[#382026]',
    iconText: 'text-[#9F4354] dark:text-[#F0ACB9]',
  },
  'Essentials / Basics': {
    id: 'Essentials / Basics',
    label: 'Essentials / Basics',
    shortLabel: 'Basics',
    barColor: '#4F6D5E',
    darkBarColor: '#7FA18F',
    progressColor: 'bg-[#4F6D5E] dark:bg-[#7FA18F]',
    iconBg: 'bg-[#EBF1EE] dark:bg-[#223029]',
    iconText: 'text-[#415C4E] dark:text-[#9CBBAE]',
  },
  Medical: {
    id: 'Medical',
    label: 'Medical',
    shortLabel: 'Medical',
    barColor: '#C04444',
    darkBarColor: '#E57C7C',
    progressColor: 'bg-[#C04444] dark:bg-[#E57C7C]',
    iconBg: 'bg-[#FCEAEA] dark:bg-[#381E1E]',
    iconText: 'text-[#9E3434] dark:text-[#EE9B9B]',
  },
  Subscriptions: {
    id: 'Subscriptions',
    label: 'Subscriptions',
    shortLabel: 'Subs',
    barColor: '#5B6478',
    darkBarColor: '#8E99B2',
    progressColor: 'bg-[#5B6478] dark:bg-[#8E99B2]',
    iconBg: 'bg-[#EDEFF3] dark:bg-[#242832]',
    iconText: 'text-[#4B5366] dark:text-[#AAB5CC]',
  },
  'Business & Operations': {
    id: 'Business & Operations',
    label: 'Business & Operations',
    shortLabel: 'Ops',
    barColor: '#3A506B',
    darkBarColor: '#7FA0C4',
    progressColor: 'bg-[#3A506B] dark:bg-[#7FA0C4]',
    iconBg: 'bg-[#E9EFF5] dark:bg-[#1E2936]',
    iconText: 'text-[#2D4057] dark:text-[#9BB9DB]',
  },
  'Tax & Insurance': {
    id: 'Tax & Insurance',
    label: 'Tax & Insurance',
    shortLabel: 'Tax',
    barColor: '#8A6A2E',
    darkBarColor: '#D6B16A',
    progressColor: 'bg-[#8A6A2E] dark:bg-[#D6B16A]',
    iconBg: 'bg-[#FBF3DF] dark:bg-[#332A19]',
    iconText: 'text-[#6E5320] dark:text-[#E5C585]',
  },
  Investing: {
    id: 'Investing',
    label: 'Investing',
    shortLabel: 'Invest',
    barColor: '#264E3B',
    darkBarColor: '#5EA884',
    progressColor: 'bg-[#264E3B] dark:bg-[#5EA884]',
    iconBg: 'bg-[#E5EFEA] dark:bg-[#1B3126]',
    iconText: 'text-[#1F4432] dark:text-[#8DC9AA]',
  },
  Others: {
    id: 'Others',
    label: 'Others',
    shortLabel: 'Others',
    barColor: '#6C726E',
    darkBarColor: '#9DA5A0',
    progressColor: 'bg-[#6C726E] dark:bg-[#9DA5A0]',
    iconBg: 'bg-[#EFECE6] dark:bg-[#282D2A]',
    iconText: 'text-[#555B57] dark:text-[#B8C0BB]',
  },
  Salary: {
    id: 'Salary',
    label: 'Salary',
    shortLabel: 'Salary',
    barColor: '#1E6B4B',
    darkBarColor: '#52B788',
    progressColor: 'bg-[#1E6B4B] dark:bg-[#52B788]',
    iconBg: 'bg-[#E3F5EB] dark:bg-[#1B3529]',
    iconText: 'text-[#1E6B4B] dark:text-[#8EE0B4]',
  },
  'Business Revenue': {
    id: 'Business Revenue',
    label: 'Business Revenue',
    shortLabel: 'Revenue',
    barColor: '#2D6A4F',
    darkBarColor: '#74C69D',
    progressColor: 'bg-[#2D6A4F] dark:bg-[#74C69D]',
    iconBg: 'bg-[#E7F4EC] dark:bg-[#1F352A]',
    iconText: 'text-[#2D6A4F] dark:text-[#A3D9BD]',
  },
  'Freelance & Consulting': {
    id: 'Freelance & Consulting',
    label: 'Freelance & Consulting',
    shortLabel: 'Freelance',
    barColor: '#2C5E8A',
    darkBarColor: '#76B0E0',
    progressColor: 'bg-[#2C5E8A] dark:bg-[#76B0E0]',
    iconBg: 'bg-[#E5F0FB] dark:bg-[#1E2E3E]',
    iconText: 'text-[#2C5E8A] dark:text-[#98C5EB]',
  },
  'Pocket Money': {
    id: 'Pocket Money',
    label: 'Pocket Money',
    shortLabel: 'Pocket',
    barColor: '#1E6B4B',
    darkBarColor: '#52B788',
    progressColor: 'bg-[#1E6B4B] dark:bg-[#52B788]',
    iconBg: 'bg-[#E3F5EB] dark:bg-[#1B3529]',
    iconText: 'text-[#1E6B4B] dark:text-[#95D5B2]',
  },
  Allowance: {
    id: 'Allowance',
    label: 'Allowance',
    shortLabel: 'Allow.',
    barColor: '#2D6A4F',
    darkBarColor: '#74C69D',
    progressColor: 'bg-[#2D6A4F] dark:bg-[#74C69D]',
    iconBg: 'bg-[#E8F1EC] dark:bg-[#1F352A]',
    iconText: 'text-[#2D6A4F] dark:text-[#A3D9BD]',
  },
  Scholarship: {
    id: 'Scholarship',
    label: 'Scholarship',
    shortLabel: 'Scholar',
    barColor: '#3D5A6C',
    darkBarColor: '#7EA1B7',
    progressColor: 'bg-[#3D5A6C] dark:bg-[#7EA1B7]',
    iconBg: 'bg-[#EBF0F3] dark:bg-[#212E36]',
    iconText: 'text-[#3D5A6C] dark:text-[#9CBBD0]',
  },
  'Part-time Income': {
    id: 'Part-time Income',
    label: 'Part-time Income',
    shortLabel: 'Part-time',
    barColor: '#2B7A78',
    darkBarColor: '#6FC4C1',
    progressColor: 'bg-[#2B7A78] dark:bg-[#6FC4C1]',
    iconBg: 'bg-[#E3F4F3] dark:bg-[#1B3433]',
    iconText: 'text-[#20615F] dark:text-[#8CD6D4]',
  },
  'Rental & Dividends': {
    id: 'Rental & Dividends',
    label: 'Rental & Dividends',
    shortLabel: 'Passive',
    barColor: '#5E7C3B',
    darkBarColor: '#9CC172',
    progressColor: 'bg-[#5E7C3B] dark:bg-[#9CC172]',
    iconBg: 'bg-[#EFF6E6] dark:bg-[#26321B]',
    iconText: 'text-[#4B662C] dark:text-[#B4D48D]',
  },
  'Family Contribution': {
    id: 'Family Contribution',
    label: 'Family Contribution',
    shortLabel: 'Family',
    barColor: '#B86B43',
    darkBarColor: '#E59F7A',
    progressColor: 'bg-[#B86B43] dark:bg-[#E59F7A]',
    iconBg: 'bg-[#FBEDE6] dark:bg-[#35241B]',
    iconText: 'text-[#965230] dark:text-[#EEB596]',
  },
  Refunds: {
    id: 'Refunds',
    label: 'Refunds',
    shortLabel: 'Refunds',
    barColor: '#D9822B',
    darkBarColor: '#F3B368',
    progressColor: 'bg-[#D9822B] dark:bg-[#F3B368]',
    iconBg: 'bg-[#FFF1DF] dark:bg-[#382917]',
    iconText: 'text-[#A85F18] dark:text-[#F6C486]',
  },
  'Other Income': {
    id: 'Other Income',
    label: 'Other Income',
    shortLabel: 'Other',
    barColor: '#6C726E',
    darkBarColor: '#9DA5A0',
    progressColor: 'bg-[#6C726E] dark:bg-[#9DA5A0]',
    iconBg: 'bg-[#EFECE6] dark:bg-[#282D2A]',
    iconText: 'text-[#555B57] dark:text-[#B8C0BB]',
  },
};

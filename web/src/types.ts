export type Status = { authenticated: boolean; registered: boolean; demo: boolean; csrf: string };
export type Account = { id: string; name: string; balance: number; gift: boolean; cash: boolean };
export type Category = {
  id: string;
  name: string;
  group: string;
  fixed: boolean;
  income: boolean;
  budget: number;
  spent: number;
  left: number;
  pace: number;
};
export type Bill = {
  id: string;
  name: string;
  amount: number;
  date: string;
  account: string;
  categoryId: string;
  status: 'Paid' | 'Due' | 'Over';
  monthly: number;
  yearly: number;
  note: string;
};
export type Draft = {
  kind: 'expense' | 'transfer' | 'income';
  amount: number;
  accountId: string;
  toAccountId?: string;
  categoryId?: string;
  merchant: string;
  date: string;
  note?: string;
  curve?: boolean;
};
export type Row = Draft & {
  id: string;
  account: string;
  category: string;
  toAccount?: string;
  source: string;
  undone: boolean;
  canUndo: boolean;
  pending: boolean;
};
export type Proposal = { proposalId: string; preview: string; duplicate: boolean; draft: Draft };
export type Boot = {
  today: string;
  demo: boolean;
  accounts: Account[];
  categories: Category[];
  merchants: { name: string; categoryId: string; accountId: string }[];
  inboxCount: number;
  // Set by the gateway when only some screens are live: read only, and these routes are not available yet.
  readOnly?: boolean;
  notLive?: string[];
};
export type Overview = {
  month: string;
  spent: number;
  budget: number;
  left: number;
  reserved: number;
  safeToday: number;
  daysLeft: number;
  pace: number;
  income: number;
  billsPaid: number;
  billsDue: number;
  saved: number;
  goal: number;
  previous: number;
  streaks: { noTakeaway: number; underSafe: number };
  categories: Category[];
  accounts: Account[];
  inboxCount: number;
  recapMonth: string;
};
export type Transactions = {
  rows: Row[];
  total: number;
  count: number;
  previous: number;
  offset: number;
  limit: number;
};
export type Breakdown = { name: string; amount: number };
export type CategoryDetail = {
  category: Category;
  merchants: Breakdown[];
  methods: Breakdown[];
  history: { month: string; amount: number }[];
  rows: Row[];
};
export type Mover = { id: string; name: string; amount: number; previous: number; delta: number };
export type Report = {
  reserved: number;
  start: string;
  end: string;
  previousStart: string;
  previousEnd: string;
  lastYearStart: string;
  lastYearEnd: string;
  total: number;
  previous: number;
  lastYear: number;
  income?: number;
  incomePrevious?: number;
  incomeLastYear?: number;
  series: {
    date: string;
    amount: number;
    previous: number;
    lastYear: number;
    income?: number;
    incomePrevious?: number;
    incomeLastYear?: number;
  }[];
  movers: Mover[];
  categories: Category[];
};
export type Recap = {
  month: string;
  spent: number;
  income: number;
  saved: number;
  billsPaid: number;
  savingsRate: number;
  merchants: Breakdown[];
  movers: Mover[];
};
export type Route =
  | 'home'
  | 'activity'
  | 'trends'
  | 'pots'
  | 'networth'
  | 'budgets'
  | 'inbox'
  | 'bills'
  | 'subscriptions'
  | 'giftcards'
  | 'recap'
  | 'income'
  | 'category'
  | 'streaks'
  | 'settings'
  | 'drafts'
  | 'accounts';
export type Filters = {
  categoryId?: string;
  accountId?: string;
  q?: string;
  month?: string;
  kind?: string;
};
export type Go = (route: Route, filters?: Filters) => void;
export type StartEntry = (draft?: Partial<Draft>, id?: string) => void;

// Типи, спільні для інтерфейсу і сервера.

export interface User {
  id: string;
  login: string;
  name: string;
}

export interface CategoryGroup {
  id: number;
  name: string;
  color: string;
}

export interface Category {
  id: number;
  name: string;
  groupId: number;
  type: "expense" | "saving";
  icon: string;
  archived: boolean;
}

export interface Expense {
  id: string;
  userId: string;
  date: string; // YYYY-MM-DD
  amount: number; // цілі гривні
  categoryId: number | null;
  comment: string;
  tags: string[];
  compensated: boolean;
  source: "manual" | "mono" | "import";
  status: "confirmed" | "pending" | "rejected";
  merchant?: string | null; // опис операції з Моно
  mcc?: number | null;
  operationAmount?: number | null; // у валюті операції
  currencyCode?: number | null; // ISO 4217, 980 = грн
}

export interface MonoAccount {
  id: string;
  type: string;
  currencyCode: number;
  pan: string;
}

export interface MonoStatus {
  connected: boolean;
  clientName?: string;
  accounts?: MonoAccount[];
  selected?: string[];
  webhookSetAt?: string | null;
  lastEventAt?: string | null;
}

export interface BackfillResult {
  added: number;
  known: number; // уже були в застосунку
  skipped: string[]; // такі самі сума і дата вже записані
  doubtful: string[]; // додано з позначкою «можливо дубль»
}

export type ExpenseInput = Pick<Expense, "date" | "amount" | "categoryId" | "comment" | "tags" | "compensated">;

export type Who = "me" | "partner" | "all";

/** Аналітика: місяць → категорія (-1 = без категорії) → гривні. */
export interface AnalyticsData {
  months: Record<string, Record<number, number>>;
  spendDays: Record<string, number>; // днів, коли були витрати
  limits: Record<string, Record<number, number>>;
}

/** Бюджет місяця: ключ — id категорії (-1 = без категорії), значення — гривні. */
export interface BudgetMonth {
  month: string;
  limits: Record<number, number>;
  spent: Record<number, number>;
  avg3: Record<number, number>;
}

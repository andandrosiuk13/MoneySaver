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
}

export type ExpenseInput = Pick<Expense, "date" | "amount" | "categoryId" | "comment" | "tags" | "compensated">;

export type Who = "me" | "partner" | "all";

/** Бюджет місяця: ключ — id категорії (-1 = без категорії), значення — гривні. */
export interface BudgetMonth {
  month: string;
  limits: Record<number, number>;
  spent: Record<number, number>;
  avg3: Record<number, number>;
}

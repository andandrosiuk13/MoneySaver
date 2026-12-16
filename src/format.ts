// Форматування сум і дат українською.

const money = new Intl.NumberFormat("uk-UA", { maximumFractionDigits: 0 });
export const formatUah = (n: number) => `${money.format(n)} ₴`;

export const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export const shiftIso = (iso: string, days: number) => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const dayFmt = new Intl.DateTimeFormat("uk-UA", { day: "numeric", month: "long", weekday: "short" });
export function dayLabel(iso: string) {
  const today = todayIso();
  if (iso === today) return "Сьогодні";
  if (iso === shiftIso(today, -1)) return "Вчора";
  return dayFmt.format(new Date(`${iso}T12:00:00`));
}

const monthFmt = new Intl.DateTimeFormat("uk-UA", { month: "long", year: "numeric" });
export const monthLabel = (ym: string) => {
  const s = monthFmt.format(new Date(`${ym}-15T12:00:00`)).replace(/\s*р\.$/, "");
  return s.charAt(0).toUpperCase() + s.slice(1);
};

export function monthRange(ym: string) {
  const [y, m] = ym.split("-").map(Number);
  const last = new Date(y, m, 0).getDate();
  return { from: `${ym}-01`, to: `${ym}-${String(last).padStart(2, "0")}` };
}

export function shiftMonth(ym: string, delta: number) {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** «3 витрати», «5 витрат», «1 витрата». */
export function plural(n: number, one: string, few: string, many: string) {
  const n10 = n % 10, n100 = n % 100;
  if (n10 === 1 && n100 !== 11) return one;
  if (n10 >= 2 && n10 <= 4 && (n100 < 12 || n100 > 14)) return few;
  return many;
}

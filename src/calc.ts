// Простий калькулятор для поля суми: + − × ÷, кома або крапка, без eval.

export const OPS = "+−×÷";

/** Обчислює вираз на кшталт «120+45×2». Повертає null, якщо вираз неповний. */
export function evaluate(expr: string): number | null {
  const tokens = expr.replace(/\s/g, "").replace(/,/g, ".").match(/\d*\.?\d+|[+−×÷*/-]/g);
  if (!tokens || tokens.join("") !== expr.replace(/\s/g, "").replace(/,/g, ".")) return null;
  const nums: number[] = [];
  const ops: string[] = [];
  const prec = (o: string) => ("×÷*/".includes(o) ? 2 : 1);
  const apply = () => {
    const b = nums.pop()!, a = nums.pop()!, o = ops.pop()!;
    nums.push(o === "+" ? a + b : "−-".includes(o) ? a - b : "×*".includes(o) ? a * b : a / b);
  };
  let expectNum = true;
  for (const t of tokens) {
    if (/\d/.test(t)) {
      if (!expectNum) return null;
      nums.push(Number(t));
      expectNum = false;
    } else {
      if (expectNum) return null;
      while (ops.length && prec(ops[ops.length - 1]) >= prec(t)) apply();
      ops.push(t);
      expectNum = true;
    }
  }
  if (expectNum) return null;
  while (ops.length) apply();
  const v = nums[0];
  return Number.isFinite(v) ? v : null;
}

/** Додає натиснуту клавішу до виразу, не даючи ввести два оператори поспіль. */
export function press(expr: string, key: string): string {
  if (key === "⌫") return expr.slice(0, -1);
  if (key === "C") return "";
  const last = expr.slice(-1);
  if (OPS.includes(key)) {
    if (!expr) return expr;
    return OPS.includes(last) || last === "," ? expr.slice(0, -1) + key : expr + key;
  }
  if (key === ",") {
    const part = expr.split(/[+−×÷]/).pop() ?? "";
    if (part.includes(",")) return expr;
    return expr + (part ? "," : "0,");
  }
  if (expr.length >= 40) return expr;
  return expr + key;
}

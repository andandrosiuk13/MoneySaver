// Web Push без вмісту: сервер лише «будить» пристрій, а текст service worker бере з /api/inbox.
// Тому суми й назви магазинів не проходять через сервери Apple чи Google.
export interface PushEnv {
  DB: D1Database;
  VAPID_JWK?: string; // приватний ключ P-256 у форматі JWK
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });
const fail = (status: number, error: string) => json({ error }, status);

// лише відомі push-служби, щоб сервер не ходив на довільні адреси
const HOSTS = /(^|\.)(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/;

const b64url = (u: Uint8Array) => btoa(String.fromCharCode(...u)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const text = (s: string) => new TextEncoder().encode(s);

function publicKey(env: PushEnv) {
  const jwk = JSON.parse(env.VAPID_JWK!) as { x: string; y: string };
  return b64url(new Uint8Array([4, ...unb64url(jwk.x), ...unb64url(jwk.y)]));
}

async function authHeader(env: PushEnv, endpoint: string, subject: string) {
  const key = await crypto.subtle.importKey(
    "jwk", JSON.parse(env.VAPID_JWK!), { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"],
  );
  const head = b64url(text(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = b64url(
    text(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject })),
  );
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, text(`${head}.${claims}`));
  return `vapid t=${head}.${claims}.${b64url(new Uint8Array(sig))}, k=${publicKey(env)}`;
}

/** Надсилає сповіщення на всі пристрої користувача; мертві підписки прибирає. Повертає кількість успішних. */
export async function notifyUser(env: PushEnv, userId: string, origin: string): Promise<number> {
  if (!env.VAPID_JWK) return 0;
  const { results } = await env.DB.prepare("SELECT endpoint FROM push_subscriptions WHERE user_id = ?")
    .bind(userId)
    .all<{ endpoint: string }>();
  const sent = await Promise.all(
    results.map(async ({ endpoint }) => {
      try {
        const res = await fetch(endpoint, {
          method: "POST",
          headers: { Authorization: await authHeader(env, endpoint, origin), TTL: "86400", Urgency: "high" },
        });
        if (res.status === 404 || res.status === 410) {
          await env.DB.prepare("DELETE FROM push_subscriptions WHERE endpoint = ?").bind(endpoint).run();
        } else if (!res.ok) console.error("push", res.status, (await res.text()).slice(0, 200));
        return res.ok;
      } catch (e) {
        console.error("push", e);
        return false;
      }
    }),
  );
  return sent.filter(Boolean).length;
}

export function pushKey(env: PushEnv) {
  return env.VAPID_JWK ? json({ key: publicKey(env) }) : fail(503, "Сповіщення ще не налаштовано на сервері");
}

async function readEndpoint(req: Request): Promise<string | null> {
  const body = (await req.json().catch(() => null)) as { endpoint?: string } | null;
  try {
    const url = new URL(String(body?.endpoint ?? ""));
    return url.protocol === "https:" && !url.port && HOSTS.test(url.hostname) && url.href.length < 2000 ? url.href : null;
  } catch {
    return null;
  }
}

export async function pushSubscribe(req: Request, env: PushEnv, userId: string) {
  const endpoint = await readEndpoint(req);
  if (!endpoint) return fail(400, "Цей браузер не підтримує сповіщення");
  await env.DB.prepare(
    "INSERT INTO push_subscriptions (endpoint, user_id) VALUES (?, ?) ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id",
  )
    .bind(endpoint, userId)
    .run();
  return json({ ok: true });
}

export async function pushUnsubscribe(req: Request, env: PushEnv, userId: string) {
  const endpoint = await readEndpoint(req);
  if (endpoint) {
    await env.DB.prepare("DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?").bind(endpoint, userId).run();
  }
  return json({ ok: true });
}

export async function pushTest(req: Request, env: PushEnv, userId: string) {
  const sent = await notifyUser(env, userId, new URL(req.url).origin);
  return sent ? json({ ok: true, sent }) : fail(502, "Не вдалося надіслати. Вимкни сповіщення і ввімкни ще раз");
}

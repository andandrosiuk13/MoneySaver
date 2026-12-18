// Підписка цього пристрою на push-сповіщення.
import { api } from "./api";

export type PushState = "unsupported" | "install" | "denied" | "off" | "on";

const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent);
const standalone = () =>
  matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;

async function subscription() {
  const reg = await navigator.serviceWorker?.getRegistration();
  return (await reg?.pushManager?.getSubscription()) ?? null;
}

export async function pushState(): Promise<PushState> {
  // на iPhone сповіщення працюють лише у застосунку, доданому на екран «Додому»
  if (isIos() && !standalone()) return "install";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  return Notification.permission === "granted" && (await subscription()) ? "on" : "off";
}

export async function enablePush() {
  // дозвіл питаємо першим: iOS вимагає, щоб це було прямо після дотику
  if ((await Notification.requestPermission()) !== "granted") return;
  const { key } = await api.pushKey();
  const reg = await navigator.serviceWorker.ready;
  const raw = Uint8Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: raw });
  await api.pushSubscribe(sub.endpoint);
}

export async function disablePush() {
  const sub = await subscription();
  if (!sub) return;
  await api.pushUnsubscribe(sub.endpoint);
  await sub.unsubscribe();
}

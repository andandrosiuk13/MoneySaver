import type { LucideIcon } from "lucide-react";

export function Placeholder({ title, text, icon: Icon }: { title: string; text: string; icon: LucideIcon }) {
  return (
    <>
      <header className="screen-head">
        <h1>{title}</h1>
      </header>
      <div className="empty">
        <Icon size={40} strokeWidth={1.5} />
        <p>{text}</p>
      </div>
    </>
  );
}

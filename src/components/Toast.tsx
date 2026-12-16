import { useEffect } from "react";

export interface ToastData {
  message: string;
  undo?: () => Promise<unknown>;
  key: number;
}

export function Toast({ data, onDone, onUndone }: { data: ToastData; onDone: () => void; onUndone: () => void }) {
  useEffect(() => {
    const t = setTimeout(onDone, data.undo ? 5000 : 2500);
    return () => clearTimeout(t);
    // таймер привʼязаний лише до конкретного сповіщення
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.key]);

  return (
    <div className="toast" role="status">
      <span>{data.message}</span>
      {data.undo && (
        <button
          onClick={async () => {
            await data.undo!();
            onUndone();
            onDone();
          }}
        >
          Скасувати
        </button>
      )}
    </div>
  );
}

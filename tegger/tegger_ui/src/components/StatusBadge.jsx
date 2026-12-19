import React from "react";
import { cn } from "@/lib/utils";

const STATUS_STYLES = {
  "Активен": "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/25",
  "Авторизована": "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/25",
  "Cooldown": "bg-orange-500/15 text-orange-300 ring-1 ring-orange-500/25",
  "Остановлен": "bg-white/5 text-muted-foreground ring-1 ring-white/10",
  "Не настроен": "bg-white/5 text-muted-foreground ring-1 ring-white/10",
  "Ошибка": "bg-destructive/15 text-red-300 ring-1 ring-destructive/30",
  "Ошибка проверки": "bg-destructive/15 text-red-300 ring-1 ring-destructive/30",
  "Ошибка подключения": "bg-destructive/15 text-red-300 ring-1 ring-destructive/30",
  "Сессия отсутствует": "bg-amber-500/15 text-amber-200 ring-1 ring-amber-500/25",
  "Не авторизован": "bg-amber-500/15 text-amber-200 ring-1 ring-amber-500/25",
  "Не авторизована": "bg-amber-500/15 text-amber-200 ring-1 ring-amber-500/25",
  "Добавлен (не проверен)": "bg-sky-500/15 text-sky-200 ring-1 ring-sky-500/25",
  "Проверка": "bg-white/5 text-muted-foreground ring-1 ring-white/10",
  "Активна": "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/25",
  "Остановлена": "bg-white/5 text-muted-foreground ring-1 ring-white/10",
  "Завершена": "bg-primary/15 text-primary ring-1 ring-primary/25",
  "Готова к запуску": "bg-primary/15 text-primary ring-1 ring-primary/25",
  "Готов к запуску": "bg-primary/15 text-primary ring-1 ring-primary/25",
  "Отмечен": "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/25",
  "Ожидает": "bg-white/5 text-muted-foreground ring-1 ring-white/10",
  "Черновик": "bg-white/5 text-muted-foreground ring-1 ring-white/10",
  "Запуск": "bg-orange-500/15 text-orange-300 ring-1 ring-orange-500/25",
  "Останавливаем": "bg-orange-500/15 text-orange-300 ring-1 ring-orange-500/25",
  "Готово": "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/25",
};

export default function StatusBadge({ status, className, dot = false }) {
  const style = STATUS_STYLES[status] || "bg-white/5 text-muted-foreground ring-1 ring-white/10";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap",
        style,
        className
      )}
    >
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current opacity-70" />}
      {status}
    </span>
  );
}

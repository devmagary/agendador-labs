"use client";

import React from "react";
import { AlertCircle, CheckCircle2, Star } from "lucide-react";

export interface QuotaCardProps {
  used: number;
  total: number;
  label?: string;
  title?: string;
  periodLabel?: string;
  isOverLimit?: boolean;
  isCustomQuota?: boolean;
  labName?: string;
  helperText?: string;
  variant?: "full" | "compact" | "inline";
  className?: string;
}

export const QuotaCard: React.FC<QuotaCardProps> = ({
  used,
  total,
  label = "Cota Semanal",
  title,
  periodLabel,
  isOverLimit = false,
  isCustomQuota = false,
  labName,
  helperText,
  variant = "full",
  className = "",
}) => {
  const safeTotal = Math.max(1, total);
  const percentage = Math.min(100, Math.max(0, (used / safeTotal) * 100));
  const isExhausted = used >= total || isOverLimit;
  const isNearLimit = !isExhausted && (used >= total - 1 || percentage >= 80);
  const remaining = Math.max(0, total - used);

  const statusColor = isExhausted
    ? {
        text: "text-red-700 dark:text-red-300",
        bar: "bg-red-600 dark:bg-red-400",
        bg: "bg-red-50 dark:bg-red-950/50",
        border: "border-red-200 dark:border-red-800",
      }
    : isNearLimit
    ? {
        text: "text-amber-800 dark:text-amber-300",
        bar: "bg-amber-600 dark:bg-amber-400",
        bg: "bg-amber-50 dark:bg-amber-950/50",
        border: "border-amber-200 dark:border-amber-800",
      }
    : {
        text: "text-emerald-700 dark:text-emerald-300",
        bar: "bg-emerald-600 dark:bg-emerald-400",
        bg: "bg-emerald-50 dark:bg-emerald-950/50",
        border: "border-emerald-200 dark:border-emerald-800",
      };

  if (variant === "inline") {
    return (
      <div
        className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full border text-xs font-semibold transition-colors ${statusColor.bg} ${statusColor.border} ${className}`}
      >
        <span className="text-text-secondary">{label}:</span>
        <span className={statusColor.text}>
          {used}/{total}
        </span>
        {isCustomQuota && (
          <span className="text-[11px] px-1.5 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-800 dark:text-indigo-200 font-bold flex items-center gap-0.5">
            <Star className="w-2.5 h-2.5 fill-current" aria-hidden="true" />
          </span>
        )}
      </div>
    );
  }

  if (variant === "compact") {
    return (
      <div
        className={`bg-bg-surface rounded-xl p-4 border border-border-default transition-colors ${className}`}
      >
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-xs font-semibold text-text-secondary truncate">
              {label}
            </span>
            {isCustomQuota && (
              <span
                className="px-1.5 rounded-full text-[11px] font-bold bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200"
                title="Cota personalizada"
              >
                ★
              </span>
            )}
          </div>
          <span className={`text-xs font-bold tabular-nums ${statusColor.text}`}>
            {used} / {total}
          </span>
        </div>

        <div
          role="progressbar"
          aria-valuenow={used}
          aria-valuemin={0}
          aria-valuemax={safeTotal}
          aria-label={label}
          className="w-full bg-bg-secondary rounded-full h-2 overflow-hidden border border-border-default"
        >
          <div
            className={`h-full rounded-full transition-all duration-300 ${statusColor.bar}`}
            style={{ width: `${percentage}%` }}
          />
        </div>
      </div>
    );
  }

  return (
    <section
      className={`bg-bg-surface rounded-2xl p-5 border border-border-default transition-colors ${className}`}
    >
      <div className="flex flex-col sm:flex-row sm:flex-wrap items-start sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-text-muted">
              {label}
            </span>
            {isCustomQuota && (
              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-800 flex items-center gap-1">
                <Star className="w-3 h-3 fill-current" aria-hidden="true" />
                Cota Personalizada
              </span>
            )}
            {periodLabel && (
              <span className="text-xs font-medium text-text-muted">
                ({periodLabel})
              </span>
            )}
          </div>

          {title && (
            <h3 className="text-sm font-bold text-text-primary">{title}</h3>
          )}
        </div>

        <div className="flex flex-col sm:items-end gap-1.5 w-full sm:w-auto min-w-[220px]">
          <div className="flex items-center justify-between sm:justify-end gap-3 text-xs font-semibold">
            <span className="text-text-muted">Aulas Utilizadas:</span>
            <span className={`text-sm font-bold tabular-nums ${statusColor.text}`}>
              {used} / {total}
            </span>
          </div>

          <div
            role="progressbar"
            aria-valuenow={used}
            aria-valuemin={0}
            aria-valuemax={safeTotal}
            aria-label={label}
            className="w-full bg-bg-secondary rounded-full h-2.5 overflow-hidden border border-border-default"
          >
            <div
              className={`h-full rounded-full transition-all duration-300 ${statusColor.bar}`}
              style={{ width: `${percentage}%` }}
            />
          </div>

          {helperText ? (
            <p className="text-xs text-text-muted font-medium">{helperText}</p>
          ) : (
            <p
              className={`text-xs font-semibold flex items-center gap-1 ${
                isExhausted ? statusColor.text : "text-text-muted"
              }`}
            >
              {isExhausted ? (
                <>
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  Limite atingido para esta semana
                  {labName ? ` em ${labName}` : ""}
                </>
              ) : (
                <>
                  <CheckCircle2
                    className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0"
                    aria-hidden="true"
                  />
                  {remaining}{" "}
                  {remaining === 1 ? "aula disponível" : "aulas disponíveis"}
                </>
              )}
            </p>
          )}
        </div>
      </div>
    </section>
  );
};

export default QuotaCard;

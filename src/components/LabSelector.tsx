"use client";

import React from "react";
import { LABORATORIES, Laboratory } from "@/constants/laboratories";

export interface LabSelectorProps {
  selectedLab: string;
  onSelectLab: (labId: Laboratory) => void;
  counts?: Record<string, number>;
  variant?: "tabs" | "pills" | "cards";
  disabled?: boolean;
  className?: string;
  dataTourId?: string;
}

export const LabSelector: React.FC<LabSelectorProps> = ({
  selectedLab,
  onSelectLab,
  counts,
  variant = "tabs",
  disabled = false,
  className = "",
  dataTourId = "tour-labs",
}) => {
  if (variant === "cards") {
    return (
      <section
        data-tour-id={dataTourId}
        aria-label="Seleção de laboratório"
        className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 ${className}`}
      >
        {LABORATORIES.map((lab) => {
          const isSelected = selectedLab === lab.id;
          const Icon = lab.icon;
          const count = counts?.[lab.id];

          return (
            <button
              key={lab.id}
              type="button"
              aria-pressed={isSelected}
              disabled={disabled}
              onClick={() => onSelectLab(lab.id)}
              className={`min-h-[56px] p-3.5 rounded-xl border text-left transition-colors flex items-center gap-3 ${
                disabled ? "opacity-60 cursor-not-allowed" : "cursor-pointer"
              } ${
                isSelected
                  ? "bg-neutral-900 text-white border-neutral-900 dark:bg-neutral-100 dark:text-neutral-950 dark:border-neutral-100"
                  : "bg-bg-surface border-border-default text-text-primary hover:bg-bg-secondary hover:border-border-strong"
              }`}
            >
              <div
                className={`p-2 rounded-lg shrink-0 border ${
                  isSelected
                    ? "bg-white/15 border-white/20 text-white dark:bg-neutral-900/10 dark:border-neutral-900/20 dark:text-neutral-950"
                    : `${lab.color.badge}`
                }`}
              >
                <Icon className="w-4 h-4" aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-sm truncate flex items-center gap-1.5">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        isSelected ? "bg-current" : lab.color.dot
                      }`}
                      aria-hidden="true"
                    />
                    {lab.shortName}
                  </span>
                  {count !== undefined && (
                    <span
                      className={`text-xs px-2 py-0.5 rounded-full font-semibold ${
                        isSelected
                          ? "bg-white/20 text-white dark:bg-neutral-900/15 dark:text-neutral-950"
                          : "bg-bg-secondary text-text-secondary border border-border-default"
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </div>
                <p
                  className={`text-xs mt-0.5 line-clamp-1 ${
                    isSelected
                      ? "text-neutral-200 dark:text-neutral-700"
                      : "text-text-muted"
                  }`}
                >
                  {lab.name}
                </p>
              </div>
            </button>
          );
        })}
      </section>
    );
  }

  if (variant === "pills") {
    return (
      <div
        data-tour-id={dataTourId}
        role="group"
        aria-label="Seleção de laboratório"
        className={`flex flex-wrap items-center gap-1.5 p-1.5 bg-bg-secondary rounded-xl border border-border-default ${className}`}
      >
        {LABORATORIES.map((lab) => {
          const isSelected = selectedLab === lab.id;
          const Icon = lab.icon;
          const count = counts?.[lab.id];

          return (
            <button
              key={lab.id}
              type="button"
              aria-pressed={isSelected}
              disabled={disabled}
              onClick={() => onSelectLab(lab.id)}
              className={`min-h-[40px] py-1.5 px-3 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 ${
                disabled ? "opacity-60 cursor-not-allowed" : "cursor-pointer"
              } ${
                isSelected
                  ? "bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-950"
                  : "text-text-secondary hover:text-text-primary hover:bg-bg-surface"
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${lab.color.dot}`}
                aria-hidden="true"
              />
              <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{lab.shortName}</span>
              {count !== undefined && (
                <span
                  className={`text-[11px] px-1.5 py-0.2 rounded-full font-semibold ${
                    isSelected
                      ? "bg-white/20 text-white dark:bg-neutral-900/15 dark:text-neutral-950"
                      : "bg-bg-surface text-text-secondary border border-border-default"
                  }`}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>
    );
  }

  // Default: "tabs" variant
  return (
    <section
      data-tour-id={dataTourId}
      aria-label="Seleção de laboratório"
      className={`bg-bg-surface p-1.5 rounded-xl border border-border-default grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1.5 transition-colors ${className}`}
    >
      {LABORATORIES.map((lab) => {
        const isSelected = selectedLab === lab.id;
        const Icon = lab.icon;
        const count = counts?.[lab.id];

        return (
          <button
            key={lab.id}
            type="button"
            aria-pressed={isSelected}
            disabled={disabled}
            onClick={() => onSelectLab(lab.id)}
            className={`min-h-[44px] py-2 px-3 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-2 text-center border ${
              disabled ? "opacity-60 cursor-not-allowed" : "cursor-pointer"
            } ${
              isSelected
                ? "bg-neutral-900 text-white border-neutral-900 dark:bg-neutral-100 dark:text-neutral-950 dark:border-neutral-100"
                : "bg-transparent text-text-secondary border-transparent hover:bg-bg-secondary hover:border-border-default hover:text-text-primary"
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${lab.color.dot}`}
              aria-hidden="true"
            />
            <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{lab.shortName}</span>
            {count !== undefined && (
              <span
                className={`text-[11px] px-1.5 rounded-full font-semibold shrink-0 ${
                  isSelected
                    ? "bg-white/20 text-white dark:bg-neutral-900/15 dark:text-neutral-950"
                    : "bg-bg-secondary text-text-secondary border border-border-default"
                }`}
              >
                {count}
              </span>
            )}
          </button>
        );
      })}
    </section>
  );
};

export default LabSelector;

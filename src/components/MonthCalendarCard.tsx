"use client";

import { useMemo } from "react";
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight } from "lucide-react";
import {
  addMonths,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  isToday,
  isWeekend,
  startOfToday,
  startOfWeek,
  subMonths,
} from "date-fns";
import { ptBR } from "date-fns/locale";
import {
  getLabConfig,
  getLabDotClass,
  type Laboratory,
} from "@/constants/laboratories";
import {
  countDayLabSchedules,
  getCalendarGridDays,
  getDayAllLabsActivity,
  type CalendarViewMode,
  type ScheduleRecord,
} from "@/lib/schedule-overview";

export interface MonthCalendarCardProps {
  currentMonth: Date;
  selectedDate: Date;
  selectedLab: Laboratory;
  monthSchedules: ScheduleRecord[];
  hideWeekends?: boolean;
  disableWeekends?: boolean;
  viewMode?: CalendarViewMode;
  onSelectDate: (date: Date) => void;
  onChangeMonth: (month: Date) => void;
  dataTourId?: string;
  subtitle?: string;
  compact?: boolean;
}

export function MonthCalendarCard({
  currentMonth,
  selectedDate,
  selectedLab,
  monthSchedules,
  hideWeekends = false,
  disableWeekends = false,
  viewMode = "single-lab",
  onSelectDate,
  onChangeMonth,
  dataTourId,
  subtitle,
  compact = false,
}: MonthCalendarCardProps) {
  const calendarDays = useMemo(
    () => getCalendarGridDays(currentMonth, hideWeekends),
    [currentMonth, hideWeekends]
  );

  const selectedWeekBounds = useMemo(() => {
    const start = format(startOfWeek(selectedDate, { weekStartsOn: 1 }), "yyyy-MM-dd");
    const end = format(endOfWeek(selectedDate, { weekStartsOn: 1 }), "yyyy-MM-dd");
    return { start, end };
  }, [selectedDate]);

  const weekdayHeaders = hideWeekends
    ? ["Seg", "Ter", "Qua", "Qui", "Sex"]
    : ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

  return (
    <section
      data-tour-id={dataTourId}
      aria-label="Calendário mensal"
      className="bg-bg-surface border border-border-default rounded-2xl overflow-hidden transition-colors"
    >
      {/* Header */}
      <div className="px-4 sm:px-5 py-4 border-b border-border-default bg-bg-secondary/60 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="p-2 rounded-xl bg-bg-surface border border-border-default text-text-primary shrink-0">
            <CalendarIcon className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-text-primary capitalize leading-tight">
              {format(currentMonth, "MMMM 'de' yyyy", { locale: ptBR })}
            </h2>
            <p className="text-xs text-text-secondary truncate mt-0.5">
              {subtitle ??
                `Dia selecionado: ${format(selectedDate, "dd 'de' MMMM", {
                  locale: ptBR,
                })}`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              const today = startOfToday();
              onChangeMonth(today);
              onSelectDate(today);
            }}
            className="min-h-[44px] px-3.5 text-xs font-semibold text-text-primary bg-bg-surface hover:bg-bg-secondary border border-border-default rounded-xl transition-colors cursor-pointer"
          >
            Hoje
          </button>

          <div className="flex items-center bg-bg-surface border border-border-default rounded-xl overflow-hidden">
            <button
              type="button"
              onClick={() => onChangeMonth(subMonths(currentMonth, 1))}
              aria-label="Mês anterior"
              title="Mês anterior"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center hover:bg-bg-secondary text-text-primary transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="w-px h-5 bg-border-default" aria-hidden="true" />
            <button
              type="button"
              onClick={() => onChangeMonth(addMonths(currentMonth, 1))}
              aria-label="Próximo mês"
              title="Próximo mês"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center hover:bg-bg-secondary text-text-primary transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Calendar grid */}
      <div className="p-3 sm:p-4">
        <div
          className={`grid ${
            hideWeekends ? "grid-cols-5" : "grid-cols-7"
          } gap-1.5 mb-2 text-center`}
        >
          {weekdayHeaders.map((label) => (
            <div
              key={label}
              className="text-xs font-semibold uppercase tracking-wider text-text-secondary py-1"
            >
              {label}
            </div>
          ))}
        </div>

        <div
          className={`grid ${
            hideWeekends ? "grid-cols-5" : "grid-cols-7"
          } gap-1.5`}
        >
          {calendarDays.map((day) => {
            const dayStr = format(day, "yyyy-MM-dd");
            const isSelected = isSameDay(day, selectedDate);
            const isCurrentMonth = isSameMonth(day, currentMonth);
            const isCurrentDay = isToday(day);
            const isWeekendDay = isWeekend(day);
            const isDisabled = disableWeekends && isWeekendDay;
            const inSelectedWeek =
              viewMode === "overview-week" &&
              dayStr >= selectedWeekBounds.start &&
              dayStr <= selectedWeekBounds.end;

            const singleLabCount = countDayLabSchedules(
              monthSchedules,
              dayStr,
              selectedLab
            );
            const allLabsActivity =
              viewMode !== "single-lab"
                ? getDayAllLabsActivity(monthSchedules, dayStr)
                : null;

            const dayLabel = format(day, "EEEE, d 'de' MMMM", { locale: ptBR });
            const statusSummary =
              viewMode === "single-lab"
                ? `${singleLabCount} ${
                    singleLabCount === 1 ? "reserva" : "reservas"
                  } em ${getLabConfig(selectedLab).shortName}`
                : `${allLabsActivity?.totalReservations ?? 0} reservas no total`;

            return (
              <button
                key={dayStr}
                type="button"
                disabled={isDisabled}
                aria-pressed={isSelected}
                title={`${dayLabel} (${statusSummary})`}
                onClick={() => onSelectDate(day)}
                className={`relative flex flex-col justify-between p-1.5 sm:p-2 rounded-xl border transition-colors text-left ${
                  compact
                    ? "min-h-[46px] sm:min-h-[58px]"
                    : "min-h-[48px] sm:min-h-[68px]"
                } ${
                  isDisabled
                    ? "bg-bg-secondary/70 border-border-default/60 text-text-muted cursor-not-allowed"
                    : isSelected
                    ? "bg-text-primary border-text-primary text-text-inverse shadow-xs z-10 cursor-pointer"
                    : !isCurrentMonth
                    ? "bg-bg-secondary/40 border-transparent text-text-muted hover:border-border-default hover:bg-bg-secondary cursor-pointer"
                    : inSelectedWeek
                    ? "bg-bg-secondary border-border-strong text-text-primary hover:border-text-primary/50 cursor-pointer"
                    : isCurrentDay
                    ? "bg-bg-secondary border-border-strong text-text-primary hover:border-text-primary/60 cursor-pointer"
                    : "bg-bg-surface border-border-default text-text-primary hover:border-border-strong hover:bg-bg-secondary/70 cursor-pointer"
                }`}
              >
                <div className="w-full flex items-center justify-between gap-1">
                  <span
                    className={`text-xs sm:text-sm font-bold leading-none ${
                      isSelected
                        ? "text-text-inverse"
                        : isCurrentMonth
                        ? "text-text-primary"
                        : "text-text-muted"
                    }`}
                  >
                    {format(day, "d")}
                  </span>

                  {isCurrentDay && (
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md hidden sm:inline-block ${
                        isSelected
                          ? "bg-text-inverse text-text-primary"
                          : "bg-text-primary text-text-inverse"
                      }`}
                    >
                      Hoje
                    </span>
                  )}
                  {isCurrentDay && !isSelected && (
                    <span
                      className="sm:hidden w-1.5 h-1.5 rounded-full bg-text-primary"
                      aria-hidden="true"
                    />
                  )}
                </div>

                <span className="sr-only">
                  {` (${dayLabel} — ${statusSummary})`}
                </span>

                {/* Activity indicator */}
                <div
                  aria-hidden="true"
                  className="w-full flex items-center justify-center sm:justify-start mt-1 min-h-[16px]"
                >
                  {viewMode === "single-lab" ? (
                    singleLabCount > 0 ? (
                      <span
                        className={`inline-flex items-center gap-1 text-[11px] font-semibold leading-none ${
                          isSelected ? "text-text-inverse" : "text-text-secondary"
                        }`}
                      >
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            isSelected ? "bg-text-inverse" : getLabDotClass(selectedLab)
                          }`}
                        />
                        <span className="hidden sm:inline">
                          {singleLabCount} {singleLabCount === 1 ? "res." : "res."}
                        </span>
                      </span>
                    ) : null
                  ) : allLabsActivity && allLabsActivity.totalReservations > 0 ? (
                    <span className="inline-flex items-center gap-1 flex-wrap">
                      {allLabsActivity.activeLabs.slice(0, 4).map((lab) => (
                        <span
                          key={lab}
                          className={`w-1.5 h-1.5 rounded-full ${
                            isSelected ? "bg-text-inverse" : getLabDotClass(lab)
                          }`}
                        />
                      ))}
                      <span
                        className={`hidden sm:inline text-[11px] font-semibold leading-none ${
                          isSelected ? "text-text-inverse" : "text-text-secondary"
                        }`}
                      >
                        {allLabsActivity.totalReservations}
                      </span>
                    </span>
                  ) : null}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}

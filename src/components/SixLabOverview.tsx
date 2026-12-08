"use client";

import { useState } from "react";
import {
  Check,
  Clock,
  Layers,
  LayoutGrid,
  Plus,
  ShieldAlert,
  Tv,
  CalendarRange,
} from "lucide-react";
import { format, isSameDay } from "date-fns";
import { ptBR } from "date-fns/locale";
import {
  getLabConfig,
  getLabDotClass,
  type Laboratory,
} from "@/constants/laboratories";
import {
  CLASSES,
  ORDERED_LAB_IDS,
  SHIFTS,
  TOTAL_SLOTS_PER_LAB_DAY,
  findSlotOccupier,
  getWeekDays,
  isOwnReservation,
  type CalendarViewMode,
  type ScheduleRecord,
  type Shift,
} from "@/lib/schedule-overview";

export interface CalendarViewSwitcherProps {
  value: CalendarViewMode;
  onChange: (mode: CalendarViewMode) => void;
  className?: string;
}

export function CalendarViewSwitcher({
  value,
  onChange,
  className = "",
}: CalendarViewSwitcherProps) {
  const options: { id: CalendarViewMode; label: string; icon: typeof Layers }[] = [
    { id: "single-lab", label: "1 Laboratório", icon: LayoutGrid },
    { id: "overview-day", label: "Visão Geral (Dia)", icon: Layers },
    { id: "overview-week", label: "Visão Geral (Semana)", icon: CalendarRange },
  ];

  return (
    <div
      role="group"
      aria-label="Modo de visualização dos laboratórios"
      className={`inline-flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-bg-secondary border border-border-default ${className}`}
    >
      {options.map((opt) => {
        const active = value === opt.id;
        const Icon = opt.icon;
        return (
          <button
            key={opt.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(opt.id)}
            className={`min-h-[44px] px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              active
                ? "bg-bg-surface text-text-primary border border-border-default shadow-2xs"
                : "text-text-secondary hover:text-text-primary border border-transparent"
            }`}
          >
            <Icon className="w-3.5 h-3.5 shrink-0" />
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export interface SixLabOverviewProps {
  mode: "overview-day" | "overview-week";
  selectedDate: Date;
  monthSchedules: ScheduleRecord[];
  hideWeekends?: boolean;
  currentUser?: { uid?: string; name?: string; role?: string } | null;
  interactive?: boolean;
  onSelectLabSlot?: (params: {
    laboratory: Laboratory;
    date: Date;
    shift?: Shift;
    classHour?: number;
    occupier?: ScheduleRecord;
  }) => void;
  onSwitchToSingleLab?: (laboratory: Laboratory, date?: Date) => void;
}

type ShiftFilter = "Todos" | Shift;

export function SixLabOverview({
  mode,
  selectedDate,
  monthSchedules,
  hideWeekends = false,
  currentUser = null,
  interactive = false,
  onSelectLabSlot,
  onSwitchToSingleLab,
}: SixLabOverviewProps) {
  const [shiftFilter, setShiftFilter] = useState<ShiftFilter>("Todos");

  const visibleShifts: readonly Shift[] =
    shiftFilter === "Todos" ? SHIFTS : [shiftFilter];

  const dateStr = format(selectedDate, "yyyy-MM-dd");
  const weekDays = getWeekDays(selectedDate, hideWeekends);

  if (mode === "overview-week") {
    const firstDay = weekDays[0];
    const lastDay = weekDays[weekDays.length - 1];

    return (
      <section
        aria-label="Visão semanal dos 6 laboratórios"
        className="bg-bg-surface border border-border-default rounded-2xl overflow-hidden transition-colors"
      >
        <div className="px-4 sm:px-6 py-4 border-b border-border-default bg-bg-secondary/60 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-bg-surface border border-border-default text-text-primary">
              <CalendarRange className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-text-primary">
                Visão Semanal dos 6 Laboratórios
              </h2>
              <p className="text-xs text-text-secondary">
                Semana de {format(firstDay, "dd/MM", { locale: ptBR })} a{" "}
                {format(lastDay, "dd/MM", { locale: ptBR })} · Toque em qualquer célula para abrir o dia e laboratório
              </p>
            </div>
          </div>
        </div>

        {/* Desktop weekly matrix */}
        <div className="hidden md:block p-4 sm:p-5 overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-border-default">
                <th className="py-2.5 pr-3 text-xs font-semibold uppercase tracking-wider text-text-secondary w-44">
                  Laboratório
                </th>
                {weekDays.map((day) => {
                  const isActiveDay = isSameDay(day, selectedDate);
                  return (
                    <th
                      key={day.toISOString()}
                      className={`py-2.5 px-2 text-center text-xs font-semibold rounded-t-lg ${
                        isActiveDay
                          ? "bg-bg-secondary text-text-primary"
                          : "text-text-secondary"
                      }`}
                    >
                      <span className="capitalize block">
                        {format(day, "EEE", { locale: ptBR })}
                      </span>
                      <span className="text-[11px] font-medium text-text-muted">
                        {format(day, "dd/MM")}
                      </span>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-border-default">
              {ORDERED_LAB_IDS.map((labId) => {
                const lab = getLabConfig(labId);
                const LabIcon = lab.icon;
                return (
                  <tr key={labId} className="hover:bg-bg-secondary/30 transition-colors">
                    <td className="py-3 pr-3">
                      <button
                        type="button"
                        onClick={() => onSwitchToSingleLab?.(labId, selectedDate)}
                        className="inline-flex items-center gap-2 text-left text-xs font-semibold text-text-primary hover:underline cursor-pointer min-h-[36px]"
                      >
                        <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${getLabDotClass(labId)}`} />
                        <LabIcon className="w-4 h-4 text-text-secondary shrink-0" />
                        <span>{lab.shortName}</span>
                      </button>
                    </td>
                    {weekDays.map((day) => {
                      const dStr = format(day, "yyyy-MM-dd");
                      const dayLabSchedules = monthSchedules.filter(
                        (s) => s.date === dStr && s.laboratory === labId
                      );
                      const occupiedCount = dayLabSchedules.reduce(
                        (sum, s) => sum + (s.classHours?.length ?? 0),
                        0
                      );
                      const isActiveDay = isSameDay(day, selectedDate);

                      return (
                        <td
                          key={`${labId}-${dStr}`}
                          className={`p-1.5 text-center ${
                            isActiveDay ? "bg-bg-secondary/50" : ""
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              if (onSelectLabSlot) {
                                onSelectLabSlot({ laboratory: labId, date: day });
                              } else {
                                onSwitchToSingleLab?.(labId, day);
                              }
                            }}
                            aria-label={`${lab.shortName} em ${format(day, "dd/MM")}: ${occupiedCount} de ${TOTAL_SLOTS_PER_LAB_DAY} aulas ocupadas`}
                            className={`w-full min-h-[48px] px-2 py-1.5 rounded-xl border text-xs font-medium transition-colors cursor-pointer flex flex-col items-center justify-center gap-0.5 ${
                              occupiedCount > 0
                                ? "bg-amber-50 dark:bg-amber-950/60 border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 hover:border-amber-500"
                                : "bg-bg-surface border-border-default text-text-secondary hover:bg-bg-secondary hover:border-border-strong"
                            }`}
                          >
                            <span className="font-semibold">
                              {occupiedCount > 0 ? `${occupiedCount}/15` : "Livre"}
                            </span>
                            {occupiedCount > 0 && (
                              <span className="text-[11px] leading-none">
                                {dayLabSchedules.length}{" "}
                                {dayLabSchedules.length === 1 ? "res." : "res."}
                              </span>
                            )}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Mobile weekly cards */}
        <div className="md:hidden p-3 space-y-3">
          {weekDays.map((day) => {
            const dStr = format(day, "yyyy-MM-dd");
            const isActiveDay = isSameDay(day, selectedDate);

            return (
              <div
                key={dStr}
                className={`rounded-xl border p-3 space-y-2.5 ${
                  isActiveDay
                    ? "border-border-strong bg-bg-secondary/60"
                    : "border-border-default bg-bg-surface"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-text-primary capitalize">
                    {format(day, "EEEE, dd/MM", { locale: ptBR })}
                  </span>
                  {isActiveDay && (
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-text-primary text-text-inverse">
                      Selecionado
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {ORDERED_LAB_IDS.map((labId) => {
                    const lab = getLabConfig(labId);
                    const occupiedCount = monthSchedules
                      .filter((s) => s.date === dStr && s.laboratory === labId)
                      .reduce((sum, s) => sum + (s.classHours?.length ?? 0), 0);

                    return (
                      <button
                        key={`${dStr}-${labId}`}
                        type="button"
                        onClick={() => {
                          if (onSelectLabSlot) {
                            onSelectLabSlot({ laboratory: labId, date: day });
                          } else {
                            onSwitchToSingleLab?.(labId, day);
                          }
                        }}
                        className={`min-h-[46px] p-2.5 rounded-xl border text-left transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                          occupiedCount > 0
                            ? "bg-amber-50 dark:bg-amber-950/60 border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200"
                            : "bg-bg-surface border-border-default text-text-primary hover:bg-bg-secondary"
                        }`}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${getLabDotClass(labId)}`}
                          />
                          <span className="text-xs font-semibold truncate">
                            {lab.shortName}
                          </span>
                        </div>
                        <span className="text-xs font-semibold shrink-0">
                          {occupiedCount > 0 ? `${occupiedCount}/15` : "Livre"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    );
  }

  // Day Overview (6 Labs x 5 Classes across Shifts)
  return (
    <section
      aria-label="Visão geral dos 6 laboratórios no dia"
      className="bg-bg-surface border border-border-default rounded-2xl overflow-hidden transition-colors"
    >
      <div className="px-4 sm:px-6 py-4 border-b border-border-default bg-bg-secondary/60 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-bg-surface border border-border-default text-text-primary">
              <Layers className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-text-primary">
                Visão Geral dos 6 Laboratórios
              </h2>
              <p className="text-xs text-text-secondary capitalize">
                {format(selectedDate, "EEEE, dd 'de' MMMM", { locale: ptBR })}
              </p>
            </div>
          </div>

          {/* Accessible status legend */}
          <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-text-secondary">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full border border-border-strong bg-bg-surface" />
              Livre
            </span>
            {currentUser && (
              <span className="inline-flex items-center gap-1.5 text-amber-800 dark:text-amber-300">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                Seu horário
              </span>
            )}
            <span className="inline-flex items-center gap-1.5 text-red-700 dark:text-red-300">
              <span className="w-2.5 h-2.5 rounded-full bg-red-600" />
              Ocupado
            </span>
          </div>
        </div>

        {/* Shift Filter Pills */}
        <div
          role="group"
          aria-label="Filtrar por turno"
          className="flex flex-wrap items-center gap-2"
        >
          {(["Todos", ...SHIFTS] as ShiftFilter[]).map((shiftOption) => {
            const active = shiftFilter === shiftOption;
            return (
              <button
                key={shiftOption}
                type="button"
                aria-pressed={active}
                onClick={() => setShiftFilter(shiftOption)}
                className={`min-h-[44px] px-3.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                  active
                    ? "bg-text-primary text-text-inverse border-text-primary"
                    : "bg-bg-surface text-text-secondary border-border-default hover:text-text-primary hover:bg-bg-secondary"
                }`}
              >
                {shiftOption === "Todos" ? "Todos os turnos" : shiftOption}
              </button>
            );
          })}
        </div>
      </div>

      <div className="p-3 sm:p-5 space-y-6">
        {visibleShifts.map((shift) => (
          <div key={shift} className="space-y-3">
            <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-text-secondary border-b border-border-default pb-2">
              <Clock className="w-4 h-4 text-text-primary" />
              <span>Turno {shift}</span>
            </h3>

            {/* Desktop 6x5 Matrix */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr>
                    <th className="py-2 pr-3 text-xs font-semibold text-text-secondary w-44">
                      Laboratório
                    </th>
                    {CLASSES.map((classHour) => (
                      <th
                        key={classHour}
                        className="py-2 px-1.5 text-center text-xs font-semibold text-text-secondary"
                      >
                        Aula {classHour}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-default">
                  {ORDERED_LAB_IDS.map((labId) => {
                    const lab = getLabConfig(labId);
                    const LabIcon = lab.icon;

                    return (
                      <tr key={`${shift}-${labId}`}>
                        <td className="py-2 pr-3">
                          <button
                            type="button"
                            onClick={() => onSwitchToSingleLab?.(labId, selectedDate)}
                            className="inline-flex items-center gap-2 text-xs font-semibold text-text-primary hover:underline cursor-pointer min-h-[40px]"
                          >
                            <span
                              className={`w-2.5 h-2.5 rounded-full shrink-0 ${getLabDotClass(
                                labId
                              )}`}
                            />
                            <LabIcon className="w-4 h-4 text-text-secondary shrink-0" />
                            <span>{lab.shortName}</span>
                          </button>
                        </td>
                        {CLASSES.map((classHour) => {
                          const occupier = findSlotOccupier(monthSchedules, {
                            dateStr,
                            laboratory: labId,
                            shift,
                            classHour,
                          });
                          const isOccupied = Boolean(occupier);
                          const isMine = isOwnReservation(occupier, currentUser);
                          const canInteract =
                            interactive &&
                            (!isOccupied ||
                              isMine ||
                              currentUser?.role === "admin" ||
                              currentUser?.role === "secretario");

                          const cellClasses = isOccupied
                            ? isMine
                              ? "bg-amber-50 dark:bg-amber-950/60 border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200"
                              : "bg-red-50 dark:bg-red-950/60 border-red-200 dark:border-red-800 text-red-800 dark:text-red-200"
                            : "bg-bg-surface border-border-default text-text-secondary hover:bg-bg-secondary hover:border-border-strong";

                          if (!canInteract) {
                            return (
                              <td key={classHour} className="p-1">
                                <div
                                  className={`min-h-[52px] px-2 py-1.5 rounded-xl border flex flex-col items-center justify-center text-center ${cellClasses}`}
                                >
                                  {isOccupied ? (
                                    <>
                                      <span className="text-[11px] font-semibold line-clamp-1 max-w-[110px]">
                                        {occupier?.professorName}
                                      </span>
                                      {occupier?.hasTv && (
                                        <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold mt-0.5">
                                          <Tv className="w-3 h-3" /> TV
                                        </span>
                                      )}
                                    </>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 text-[11px] font-medium">
                                      <Check className="w-3 h-3" /> Livre
                                    </span>
                                  )}
                                </div>
                              </td>
                            );
                          }

                          return (
                            <td key={classHour} className="p-1">
                              <button
                                type="button"
                                onClick={() =>
                                  onSelectLabSlot?.({
                                    laboratory: labId,
                                    date: selectedDate,
                                    shift,
                                    classHour,
                                    occupier,
                                  })
                                }
                                className={`w-full min-h-[52px] px-2 py-1.5 rounded-xl border flex flex-col items-center justify-center text-center transition-colors cursor-pointer ${cellClasses} ${
                                  isMine ? "hover:border-red-400" : ""
                                }`}
                              >
                                {isOccupied ? (
                                  <>
                                    <span className="text-[11px] font-semibold line-clamp-1 max-w-[110px]">
                                      {isMine ? "Seu horário" : occupier?.professorName}
                                    </span>
                                    <span className="text-[10px] font-medium">
                                      {occupier?.hasTv ? "Com TV · Abrir" : "Abrir / Cancelar"}
                                    </span>
                                  </>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-text-primary">
                                    <Plus className="w-3.5 h-3.5" /> Livre
                                  </span>
                                )}
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile stacked lab cards (zero horizontal overflow) */}
            <div className="md:hidden space-y-2.5">
              {ORDERED_LAB_IDS.map((labId) => {
                const lab = getLabConfig(labId);
                const LabIcon = lab.icon;

                return (
                  <div
                    key={`mobile-${shift}-${labId}`}
                    className="rounded-xl border border-border-default bg-bg-surface p-3 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-2.5 h-2.5 rounded-full shrink-0 ${getLabDotClass(
                            labId
                          )}`}
                        />
                        <LabIcon className="w-4 h-4 text-text-secondary shrink-0" />
                        <span className="text-sm font-semibold text-text-primary truncate">
                          {lab.shortName}
                        </span>
                      </div>

                      {onSwitchToSingleLab && (
                        <button
                          type="button"
                          onClick={() => onSwitchToSingleLab(labId, selectedDate)}
                          className="min-h-[36px] px-2.5 rounded-lg border border-border-default bg-bg-secondary text-xs font-semibold text-text-primary hover:border-border-strong cursor-pointer shrink-0"
                        >
                          Detalhes
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {CLASSES.map((classHour) => {
                        const occupier = findSlotOccupier(monthSchedules, {
                          dateStr,
                          laboratory: labId,
                          shift,
                          classHour,
                        });
                        const isOccupied = Boolean(occupier);
                        const isMine = isOwnReservation(occupier, currentUser);
                        const canInteract =
                          interactive &&
                          (!isOccupied ||
                            isMine ||
                            currentUser?.role === "admin" ||
                            currentUser?.role === "secretario");

                        const statusText = isOccupied
                          ? isMine
                            ? "Seu horário"
                            : occupier?.professorName ?? "Ocupado"
                          : "Livre";

                        const tileClass = isOccupied
                          ? isMine
                            ? "bg-amber-50 dark:bg-amber-950/60 border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200"
                            : "bg-red-50 dark:bg-red-950/60 border-red-200 dark:border-red-800 text-red-800 dark:text-red-200"
                          : "bg-bg-secondary/40 border-border-default text-text-primary";

                        if (!canInteract) {
                          return (
                            <div
                              key={classHour}
                              className={`min-h-[48px] px-2.5 py-2 rounded-xl border flex flex-col justify-center ${tileClass}`}
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span className="text-[11px] font-bold">
                                  Aula {classHour}
                                </span>
                                {isOccupied ? (
                                  <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                                ) : (
                                  <Check className="w-3.5 h-3.5 shrink-0" />
                                )}
                              </div>
                              <span className="text-[11px] font-medium truncate mt-0.5">
                                {statusText}
                              </span>
                            </div>
                          );
                        }

                        return (
                          <button
                            key={classHour}
                            type="button"
                            onClick={() =>
                              onSelectLabSlot?.({
                                laboratory: labId,
                                date: selectedDate,
                                shift,
                                classHour,
                                occupier,
                              })
                            }
                            className={`min-h-[48px] px-2.5 py-2 rounded-xl border flex flex-col justify-center text-left transition-colors cursor-pointer ${tileClass} hover:border-border-strong`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[11px] font-bold">
                                Aula {classHour}
                              </span>
                              {isOccupied ? (
                                <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                              ) : (
                                <Plus className="w-3.5 h-3.5 shrink-0" />
                              )}
                            </div>
                            <span className="text-[11px] font-medium truncate mt-0.5">
                              {statusText}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

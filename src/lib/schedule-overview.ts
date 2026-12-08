import {
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isWeekend,
  startOfMonth,
  startOfWeek,
} from "date-fns";
import type { Laboratory } from "../constants/laboratories.ts";

export type Shift = "Matutino" | "Vespertino" | "Noturno";

export type CalendarViewMode = "single-lab" | "overview-day" | "overview-week";

export interface ScheduleRecord {
  id?: string;
  professorId: string;
  professorName: string;
  laboratory: Laboratory;
  date: string;
  shift: Shift;
  classHours: number[];
  hasTv?: boolean;
  createdBySecretario?: boolean;
  createdByName?: string;
}

export const SHIFTS: readonly Shift[] = ["Matutino", "Vespertino", "Noturno"];
export const CLASSES: readonly number[] = [1, 2, 3, 4, 5];
export const TOTAL_SLOTS_PER_LAB_DAY = SHIFTS.length * CLASSES.length; // 15 aulas/dia

export const ORDERED_LAB_IDS: readonly Laboratory[] = [
  "LabTec",
  "Manutec",
  "Robotica",
  "Biologia",
  "Nutricao",
  "SegurancaTrabalho",
];

/**
 * Gera todos os dias exibidos na grade mensal (segunda a domingo),
 * ocultando fins de semana quando `hideWeekends` está ativo.
 */
export function getCalendarGridDays(month: Date, hideWeekends: boolean): Date[] {
  const monthStart = startOfMonth(month);
  const monthEnd = endOfMonth(month);
  const startDate = startOfWeek(monthStart, { weekStartsOn: 1 });
  const endDate = endOfWeek(monthEnd, { weekStartsOn: 1 });
  const days = eachDayOfInterval({ start: startDate, end: endDate });
  return hideWeekends ? days.filter((day) => !isWeekend(day)) : days;
}

/**
 * Retorna os dias da semana (segunda a domingo ou segunda a sexta) contendo `anchorDate`.
 */
export function getWeekDays(anchorDate: Date, hideWeekends: boolean): Date[] {
  const startDate = startOfWeek(anchorDate, { weekStartsOn: 1 });
  const endDate = endOfWeek(anchorDate, { weekStartsOn: 1 });
  const days = eachDayOfInterval({ start: startDate, end: endDate });
  return hideWeekends ? days.filter((day) => !isWeekend(day)) : days;
}

/**
 * Encontra a reserva ocupando um laboratório, data, turno e aula específicos.
 */
export function findSlotOccupier(
  schedules: readonly ScheduleRecord[],
  params: {
    dateStr: string;
    laboratory: Laboratory;
    shift: Shift;
    classHour: number;
  }
): ScheduleRecord | undefined {
  return schedules.find(
    (s) =>
      s.date === params.dateStr &&
      s.laboratory === params.laboratory &&
      s.shift === params.shift &&
      Array.isArray(s.classHours) &&
      s.classHours.includes(params.classHour)
  );
}

/**
 * Verifica se a reserva pertence ao usuário atual (ou foi criada pela secretária atual).
 */
export function isOwnReservation(
  schedule: ScheduleRecord | undefined,
  currentUser?: { uid?: string; name?: string; role?: string } | null
): boolean {
  if (!schedule || !currentUser) return false;
  if (currentUser.uid && schedule.professorId === currentUser.uid) return true;
  if (
    currentUser.name &&
    schedule.professorName &&
    schedule.professorName.trim().toLowerCase() === currentUser.name.trim().toLowerCase()
  ) {
    return true;
  }
  if (
    currentUser.role === "secretario" &&
    currentUser.name &&
    schedule.createdByName === currentUser.name
  ) {
    return true;
  }
  return false;
}

/**
 * Conta quantas reservas existem em uma data para um laboratório específico.
 */
export function countDayLabSchedules(
  schedules: readonly ScheduleRecord[],
  date: Date | string,
  laboratory: Laboratory
): number {
  const dateStr = typeof date === "string" ? date : format(date, "yyyy-MM-dd");
  return schedules.filter(
    (s) => s.date === dateStr && s.laboratory === laboratory
  ).length;
}

/**
 * Conta quantas reservas e quantos laboratórios distintos têm uso em uma data.
 */
export function getDayAllLabsActivity(
  schedules: readonly ScheduleRecord[],
  date: Date | string
): { totalReservations: number; activeLabs: Laboratory[] } {
  const dateStr = typeof date === "string" ? date : format(date, "yyyy-MM-dd");
  const daySchedules = schedules.filter((s) => s.date === dateStr);
  const labSet = new Set<Laboratory>();
  for (const s of daySchedules) {
    labSet.add(s.laboratory);
  }
  return {
    totalReservations: daySchedules.length,
    activeLabs: ORDERED_LAB_IDS.filter((lab) => labSet.has(lab)),
  };
}

export interface LabDayOccupancySummary {
  laboratory: Laboratory;
  reservationsCount: number;
  occupiedSlotsCount: number;
  byShift: Record<Shift, number>;
}

/**
 * Resume a ocupação de cada um dos 6 laboratórios para um dia específico.
 */
export function summarizeLabsForDay(
  schedules: readonly ScheduleRecord[],
  date: Date | string
): LabDayOccupancySummary[] {
  const dateStr = typeof date === "string" ? date : format(date, "yyyy-MM-dd");
  const daySchedules = schedules.filter((s) => s.date === dateStr);

  return ORDERED_LAB_IDS.map((laboratory) => {
    const labSchedules = daySchedules.filter((s) => s.laboratory === laboratory);
    const byShift: Record<Shift, number> = {
      Matutino: 0,
      Vespertino: 0,
      Noturno: 0,
    };
    let occupiedSlotsCount = 0;

    for (const s of labSchedules) {
      const slotCount = Array.isArray(s.classHours) ? s.classHours.length : 0;
      occupiedSlotsCount += slotCount;
      if (s.shift in byShift) {
        byShift[s.shift] += slotCount;
      }
    }

    return {
      laboratory,
      reservationsCount: labSchedules.length,
      occupiedSlotsCount,
      byShift,
    };
  });
}

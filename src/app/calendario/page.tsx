"use client";

export const dynamic = "force-dynamic";

import { useEffect, useState } from "react";
import { collection, query, where, onSnapshot, doc } from "firebase/firestore";
import { signOut } from "firebase/auth";
import { format, startOfToday, startOfMonth, endOfMonth, startOfWeek, endOfWeek } from "date-fns";
import { ptBR } from "date-fns/locale";
import { Check, Clock, Info, ShieldAlert, Tv } from "lucide-react";
import { auth, db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { AppShell } from "@/components/AppShell";
import { LabSelector } from "@/components/LabSelector";
import { MonthCalendarCard } from "@/components/MonthCalendarCard";
import { CalendarViewSwitcher, SixLabOverview } from "@/components/SixLabOverview";
import { getLabConfig, getLabDotClass, type Laboratory } from "@/constants/laboratories";
import {
  CLASSES,
  SHIFTS,
  type CalendarViewMode,
  type ScheduleRecord,
  type Shift,
} from "@/lib/schedule-overview";

export default function PublicCalendarPage() {
  const { user } = useAuth();
  const [selectedDate, setSelectedDate] = useState<Date>(startOfToday());
  const [currentMonth, setCurrentMonth] = useState<Date>(startOfToday());
  const [selectedLab, setSelectedLab] = useState<Laboratory>("LabTec");
  const [viewMode, setViewMode] = useState<CalendarViewMode>("single-lab");
  const [schedules, setSchedules] = useState<ScheduleRecord[]>([]);
  const [monthSchedules, setMonthSchedules] = useState<ScheduleRecord[]>([]);
  const [hideWeekends, setHideWeekends] = useState<boolean>(false);

  // Listen to global settings in real time
  useEffect(() => {
    const unsubSettings = onSnapshot(doc(db, "settings", "general"), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        if (typeof data.hideWeekends === "boolean") {
          setHideWeekends(data.hideWeekends);
        }
      }
    });
    return () => unsubSettings();
  }, []);

  // Listen to schedules for the whole month view to display indicators
  useEffect(() => {
    const monthStart = startOfMonth(currentMonth);
    const monthEnd = endOfMonth(currentMonth);
    const startDateStr = format(startOfWeek(monthStart, { weekStartsOn: 1 }), "yyyy-MM-dd");
    const endDateStr = format(endOfWeek(monthEnd, { weekStartsOn: 1 }), "yyyy-MM-dd");

    const q = query(
      collection(db, "schedules"),
      where("date", ">=", startDateStr),
      where("date", "<=", endDateStr)
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const data: ScheduleRecord[] = [];
        snapshot.forEach((docSnapshot) => {
          data.push({ id: docSnapshot.id, ...docSnapshot.data() } as ScheduleRecord);
        });
        setMonthSchedules(data);
      },
      (error) => {
        console.warn("Erro ao ler schedules do mês (Público)", error);
      }
    );

    return () => unsubscribe();
  }, [currentMonth]);

  // Listen to schedules for the selected date & lab
  useEffect(() => {
    if (!selectedDate) return;

    const formattedDate = format(selectedDate, "yyyy-MM-dd");
    const q = query(
      collection(db, "schedules"),
      where("date", "==", formattedDate),
      where("laboratory", "==", selectedLab)
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const data: ScheduleRecord[] = [];
        snapshot.forEach((docSnapshot) => {
          data.push({ id: docSnapshot.id, ...docSnapshot.data() } as ScheduleRecord);
        });
        setSchedules(data);
      },
      (error) => {
        console.warn("Erro ao ler do Firebase (Calendário Público)", error);
      }
    );

    return () => unsubscribe();
  }, [selectedDate, selectedLab]);

  const getSlotOccupier = (shift: Shift, classHour: number) => {
    return schedules.find((s) => s.shift === shift && s.classHours.includes(classHour));
  };

  const handleLogout = async () => {
    await signOut(auth);
  };

  const selectedLabConfig = getLabConfig(selectedLab);

  return (
    <AppShell
      currentRoute="/calendario"
      title="Calendário Público"
      subtitle="Visualização em tempo real dos 6 laboratórios"
      user={user}
      onLogout={user ? handleLogout : undefined}
    >
      <div className="space-y-5">
        {/* Top bar: info note + 1-tap view switcher */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-bg-surface border border-border-default rounded-2xl p-4">
          <div className="flex items-start sm:items-center gap-2.5 text-xs sm:text-sm text-text-secondary">
            <Info className="w-4 h-4 text-text-primary shrink-0 mt-0.5 sm:mt-0" />
            <span>
              Consulta pública em tempo real. Para reservar horários, acesse o portal com sua conta institucional.
            </span>
          </div>

          <CalendarViewSwitcher
            value={viewMode}
            onChange={(mode) => setViewMode(mode)}
            className="self-start lg:self-auto"
          />
        </div>

        {/* Lab selector shown when focused on 1 laboratory */}
        {viewMode === "single-lab" && (
          <LabSelector
            selectedLab={selectedLab}
            onSelectLab={(lab) => setSelectedLab(lab)}
            variant="tabs"
          />
        )}

        {/* Cal.com-style side-by-side workspace */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-5 min-w-0">
            <MonthCalendarCard
              currentMonth={currentMonth}
              selectedDate={selectedDate}
              selectedLab={selectedLab}
              monthSchedules={monthSchedules}
              hideWeekends={hideWeekends}
              disableWeekends
              viewMode={viewMode}
              onSelectDate={(day) => setSelectedDate(day)}
              onChangeMonth={(month) => setCurrentMonth(month)}
            />
          </div>

          <div className="lg:col-span-7">
            {viewMode === "single-lab" ? (
              <section
                aria-label="Horários do laboratório selecionado"
                className="bg-bg-surface border border-border-default rounded-2xl overflow-hidden transition-colors"
              >
                <div className="px-4 sm:px-6 py-4 border-b border-border-default bg-bg-secondary/60 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`w-2.5 h-2.5 rounded-full shrink-0 ${getLabDotClass(
                        selectedLab
                      )}`}
                    />
                    <div>
                      <h2 className="text-base font-semibold text-text-primary">
                        {selectedLabConfig.shortName}
                      </h2>
                      <p className="text-xs text-text-secondary capitalize">
                        {format(selectedDate, "EEEE, dd 'de' MMMM", { locale: ptBR })}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 text-xs font-medium text-text-secondary">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full border border-border-strong bg-bg-surface" />
                      Livre
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-red-700 dark:text-red-300">
                      <span className="w-2.5 h-2.5 rounded-full bg-red-600" />
                      Ocupado
                    </span>
                  </div>
                </div>

                <div className="p-4 sm:p-5 space-y-6">
                  {SHIFTS.map((shift) => (
                    <div key={shift} className="space-y-2.5">
                      <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-text-secondary border-b border-border-default pb-2">
                        <Clock className="w-4 h-4 text-text-primary" />
                        <span>{shift}</span>
                      </h3>

                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                        {CLASSES.map((classHour) => {
                          const occupier = getSlotOccupier(shift, classHour);
                          const isOccupied = Boolean(occupier);

                          return (
                            <div
                              key={`${shift}-${classHour}`}
                              className={`flex flex-col items-center justify-center p-3 rounded-xl border min-h-[96px] text-center transition-colors ${
                                isOccupied
                                  ? "bg-red-50 dark:bg-red-950/60 border-red-200 dark:border-red-800 text-red-900 dark:text-red-200"
                                  : "bg-bg-secondary/40 border-border-default text-text-primary"
                              }`}
                            >
                              <span
                                className={`text-xs font-semibold uppercase tracking-wider mb-1 ${
                                  isOccupied
                                    ? "text-red-800 dark:text-red-200"
                                    : "text-text-secondary"
                                }`}
                              >
                                Aula {classHour}
                              </span>

                              {isOccupied ? (
                                <div className="flex flex-col items-center gap-1 w-full">
                                  <ShieldAlert className="w-4 h-4 text-red-700 dark:text-red-300 shrink-0" />
                                  <span className="text-xs font-semibold leading-tight line-clamp-1 max-w-full px-1">
                                    {occupier?.professorName}
                                  </span>
                                  {occupier?.hasTv && (
                                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold bg-bg-surface text-text-primary px-2 py-0.5 rounded-md border border-border-default">
                                      <Tv className="w-3 h-3" /> TV
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-xs font-semibold text-text-secondary mt-1">
                                  <Check className="w-3.5 h-3.5" /> Livre
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ) : (
              <SixLabOverview
                mode={viewMode}
                selectedDate={selectedDate}
                monthSchedules={monthSchedules}
                hideWeekends={hideWeekends}
                currentUser={user}
                interactive={false}
                onSelectLabSlot={({ laboratory, date }) => {
                  setSelectedLab(laboratory);
                  setSelectedDate(date);
                  setCurrentMonth(date);
                  setViewMode("single-lab");
                }}
                onSwitchToSingleLab={(laboratory, date) => {
                  setSelectedLab(laboratory);
                  if (date) {
                    setSelectedDate(date);
                    setCurrentMonth(date);
                  }
                  setViewMode("single-lab");
                }}
              />
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}

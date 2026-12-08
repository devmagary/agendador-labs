"use client";

export const dynamic = "force-dynamic";

import { useAuth } from "@/contexts/AuthContext";
import { useRouter } from "next/navigation";
import { useEffect, useState, useMemo } from "react";
import { auth, db } from "@/lib/firebase";
import { blockWriteIfStaging } from "@/lib/staging-guard";
import { signOut } from "firebase/auth";
import { collection, query, where, onSnapshot, addDoc, serverTimestamp, deleteDoc, doc } from "firebase/firestore";
import {
  format,
  startOfToday,
  startOfMonth,
  endOfMonth,
  startOfWeek,
  endOfWeek,
} from "date-fns";
import { ptBR } from "date-fns/locale";
import {
  Clock,
  Check,
  CheckCircle2,
  Trash2,
  Tv,
  AlertCircle,
  Users,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { LabSelector } from "@/components/LabSelector";
import { MonthCalendarCard } from "@/components/MonthCalendarCard";
import { CalendarViewSwitcher, SixLabOverview } from "@/components/SixLabOverview";
import { QuotaCard } from "@/components/QuotaCard";
import { Tour } from "@/components/Tour";
import type { TourStep } from "@/components/Tour";
import { getLabConfig, getLabDotClass, type Laboratory } from "@/constants/laboratories";
import type { CalendarViewMode } from "@/lib/schedule-overview";

type Shift = "Matutino" | "Vespertino" | "Noturno";

interface Schedule {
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

const SHIFTS: Shift[] = ["Matutino", "Vespertino", "Noturno"];
const CLASSES = [1, 2, 3, 4, 5];

const PROFESSOR_TOUR_STEPS: TourStep[] = [
  {
    id: "welcome",
    title: "Bem-vindo(a) ao AgendaLab!",
    emoji: "👋",
    description:
      "Vamos fazer um rápido tour para você aprender a agendar aulas nos laboratórios, escolher TV e trocar o tema. Leva menos de um minuto.",
  },
  {
    id: "labs",
    title: "Escolha o Laboratório",
    emoji: "🖥️",
    target: "tour-labs",
    description:
      "Aqui você escolhe o laboratório que deseja reservar: LabTec (Tecnologia), Manutec (Manutenção), Robótica, Biologia, Nutrição ou Segurança do Trabalho.",
  },
  {
    id: "calendar",
    title: "Selecione o Dia",
    emoji: "📅",
    target: "tour-calendar",
    description:
      "Toque no dia desejado no calendário mensal. Use as setas para navegar entre os meses e o botão \"Hoje\" para voltar ao dia atual.",
  },
  {
    id: "slots",
    title: "Escolha o Turno e as Aulas",
    emoji: "⏰",
    target: "tour-slots",
    description:
      "Toque nas aulas (1º a 5º) do turno desejado: Matutino, Vespertino ou Noturno. As células vermelhas já estão ocupadas por outro professor.",
  },
  {
    id: "tv",
    title: "Precisa de TV?",
    emoji: "📺",
    description:
      "Após selecionar as aulas, aparece uma barra na parte inferior da tela. Marque a opção \"Precisa de TV?\" se a aula usar televisão e depois toque em \"Confirmar Reserva\".",
  },
  {
    id: "theme",
    title: "Modo Claro e Escuro",
    emoji: "🌙",
    target: "tour-theme",
    description:
      "Toque aqui para alternar entre o modo claro e o modo escuro do aplicativo, de acordo com a sua preferência.",
  },
];

export default function DashboardPage() {
  const { user, loading } = useAuth();
  const router = useRouter();

  const [selectedDate, setSelectedDate] = useState<Date>(startOfToday());
  const [currentMonth, setCurrentMonth] = useState<Date>(startOfToday());
  const [selectedLab, setSelectedLab] = useState<Laboratory>("LabTec");
  const [viewMode, setViewMode] = useState<CalendarViewMode>("single-lab");
  const selectedLabLabel = getLabConfig(selectedLab).shortName;
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [monthSchedules, setMonthSchedules] = useState<Schedule[]>([]);

  // Dynamic Weekly Quota & Per-Lab Quota from Firestore
  const [maxWeeklyHours, setMaxWeeklyHours] = useState<number>(4);
  const [usePerLabQuota, setUsePerLabQuota] = useState<boolean>(false);
  const [quotaPerLab, setQuotaPerLab] = useState<{ [key in Laboratory]?: number }>({
    LabTec: 2,
    Manutec: 2,
    Robotica: 2,
    Biologia: 2,
    Nutricao: 2,
    SegurancaTrabalho: 2,
  });
  const [hideWeekends, setHideWeekends] = useState<boolean>(false);
  const [secretaryQuotaOverride, setSecretaryQuotaOverride] = useState<boolean>(true);
  const [customQuotasMap, setCustomQuotasMap] = useState<Map<string, { weeklyQuota?: number; quotaPerLab?: { [key in Laboratory]?: number } }>>(new Map());

  const [selectedShift, setSelectedShift] = useState<Shift | null>(null);
  const [selectedClasses, setSelectedClasses] = useState<number[]>([]);
  const [hasTv, setHasTv] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState("");

  const [targetProfessorName, setTargetProfessorName] = useState("");
  const [professorsList, setProfessorsList] = useState<{ id: string; name: string }[]>([]);
  const [allowSecretaryOverride, setAllowSecretaryOverride] = useState(false);
  const [showTour, setShowTour] = useState(false);

  useEffect(() => {
    if (!loading && !user) {
      router.push("/");
    }
  }, [user, loading, router]);

  // Show the onboarding tour the first time a professor opens the dashboard
  useEffect(() => {
    if (!user || user.role !== "professor") return;
    try {
      let forced = false;
      if (typeof window !== "undefined") {
        const params = new URLSearchParams(window.location.search);
        if (params.get("tour") === "1") {
          forced = true;
          params.delete("tour");
          const clean = params.toString()
            ? `${window.location.pathname}?${params.toString()}`
            : window.location.pathname;
          window.history.replaceState(null, "", clean);
        }
      }
      const seen = localStorage.getItem(`agendalab-tour-${user.uid}`);
      if (forced || !seen) setShowTour(true);
    } catch {
      setShowTour(true);
    }
  }, [user]);

  // Listen to global settings for weekly quota in real time
  useEffect(() => {
    const unsubSettings = onSnapshot(doc(db, "settings", "general"), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        if (typeof data.weeklyQuota === "number" && data.weeklyQuota > 0) {
          setMaxWeeklyHours(data.weeklyQuota);
        }
        if (typeof data.usePerLabQuota === "boolean") {
          setUsePerLabQuota(data.usePerLabQuota);
        }
        if (data.quotaPerLab && typeof data.quotaPerLab === "object") {
          setQuotaPerLab({
            LabTec: Number(data.quotaPerLab.LabTec) || 2,
            Manutec: Number(data.quotaPerLab.Manutec) || 2,
            Robotica: Number(data.quotaPerLab.Robotica) || 2,
            Biologia: Number(data.quotaPerLab.Biologia) || 2,
            Nutricao: Number(data.quotaPerLab.Nutricao) || 2,
            SegurancaTrabalho: Number(data.quotaPerLab.SegurancaTrabalho) || 2,
          });
        }
        if (typeof data.hideWeekends === "boolean") {
          setHideWeekends(data.hideWeekends);
        }
        if (typeof data.secretaryQuotaOverride === "boolean") {
          setSecretaryQuotaOverride(data.secretaryQuotaOverride);
        }
      }
    });

    // Listen to custom_quotas collection
    const unsubCustom = onSnapshot(collection(db, "custom_quotas"), (snapshot) => {
      const map = new Map<string, { weeklyQuota?: number; quotaPerLab?: { [key in Laboratory]?: number } }>();
      snapshot.forEach((docSnap) => {
        const val = docSnap.data();
        const key = (val.professorName || docSnap.id).toLowerCase().trim();
        map.set(key, {
          weeklyQuota: typeof val.weeklyQuota === "number" ? val.weeklyQuota : undefined,
          quotaPerLab: val.quotaPerLab && typeof val.quotaPerLab === "object" ? val.quotaPerLab : undefined,
        });
      });
      setCustomQuotasMap(map);
    });

    return () => {
      unsubSettings();
      unsubCustom();
    };
  }, []);

  // Load ALL professors list (from allowed_users and active users) for secretary/admin
  useEffect(() => {
    if (!user || (user.role !== "secretario" && user.role !== "admin")) return;

    const allowedMap = new Map<string, string>();
    const usersMap = new Map<string, string>();

    const updateCombinedList = () => {
      const combined = new Map<string, string>();
      allowedMap.forEach((name) => combined.set(name.toLowerCase(), name));
      usersMap.forEach((name) => combined.set(name.toLowerCase(), name));

      const sorted = Array.from(combined.values())
        .sort((a, b) => a.localeCompare(b, "pt-BR"))
        .map((name, idx) => ({ id: `prof-${idx}`, name }));

      setProfessorsList(sorted);
    };

    // 1. Listen to allowed_users (contains all pre-registered / imported teachers)
    const unsubAllowed = onSnapshot(
      collection(db, "allowed_users"),
      (snapshot) => {
        allowedMap.clear();
        snapshot.forEach((docSnap) => {
          const data = docSnap.data();
          if (data.name && (data.role === "professor" || !data.role)) {
            allowedMap.set(docSnap.id, data.name.trim());
          }
        });
        updateCombinedList();
      },
      (error) => {
        console.warn("Aviso ao ler allowed_users:", error.message);
      }
    );

    // 2. Listen to users (contains active logged-in teachers)
    const unsubUsers = onSnapshot(
      collection(db, "users"),
      (snapshot) => {
        usersMap.clear();
        snapshot.forEach((docSnap) => {
          const data = docSnap.data();
          if (data.name && (data.role === "professor" || !data.role)) {
            usersMap.set(docSnap.id, data.name.trim());
          }
        });
        updateCombinedList();
      },
      (error) => {
        console.warn("Aviso ao ler users:", error.message);
      }
    );

    return () => {
      unsubAllowed();
      unsubUsers();
    };
  }, [user]);

  // Listen to schedules for the whole month view to display indicators & compute weekly quota
  useEffect(() => {
    if (!user) return;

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
        const data: Schedule[] = [];
        snapshot.forEach((docSnapshot) => {
          data.push({ id: docSnapshot.id, ...docSnapshot.data() } as Schedule);
        });
        setMonthSchedules(data);
      },
      (error) => {
        console.warn("Erro ao ler schedules do mês", error);
      }
    );

    return () => unsubscribe();
  }, [currentMonth, user]);

  // Listen to schedules for the selected date & lab
  useEffect(() => {
    if (!user || !selectedDate) return;

    const formattedDate = format(selectedDate, "yyyy-MM-dd");
    const q = query(
      collection(db, "schedules"),
      where("date", "==", formattedDate),
      where("laboratory", "==", selectedLab)
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const data: Schedule[] = [];
        snapshot.forEach((docSnapshot) => {
          data.push({ id: docSnapshot.id, ...docSnapshot.data() } as Schedule);
        });
        setSchedules(data);
      },
      (error) => {
        console.warn("Erro ao ler do Firebase", error);
      }
    );

    return () => unsubscribe();
  }, [selectedDate, selectedLab, user]);

  // Calculate weekly quota usage in real-time
  const effectiveProfName = useMemo(() => {
    if (user?.role === "secretario") {
      return targetProfessorName.trim();
    }
    return user?.name || "";
  }, [user, targetProfessorName]);

  const weeklyUsage = useMemo(() => {
    const profLower = effectiveProfName ? effectiveProfName.toLowerCase().trim() : "";
    const custom = profLower ? customQuotasMap.get(profLower) : null;
    const isCustomQuota = Boolean(custom);

    let currentMax = maxWeeklyHours;
    if (usePerLabQuota) {
      if (custom?.quotaPerLab && typeof custom.quotaPerLab[selectedLab] === "number") {
        currentMax = Number(custom.quotaPerLab[selectedLab]);
      } else {
        currentMax = Number(quotaPerLab[selectedLab]) || 2;
      }
    } else {
      if (typeof custom?.weeklyQuota === "number") {
        currentMax = custom.weeklyQuota;
      } else {
        currentMax = maxWeeklyHours;
      }
    }

    if (!selectedDate || !effectiveProfName) {
      return { used: 0, maxLimit: currentMax, isCustomQuota, schedules: [], weekStartFormatted: "", weekEndFormatted: "" };
    }
    const weekStart = format(startOfWeek(selectedDate, { weekStartsOn: 1 }), "yyyy-MM-dd");
    const weekEnd = format(endOfWeek(selectedDate, { weekStartsOn: 1 }), "yyyy-MM-dd");

    const profWeekSchedules = monthSchedules.filter((s) => {
      const inWeek = s.date >= weekStart && s.date <= weekEnd;
      const isProf =
        (s.professorName && s.professorName.toLowerCase().trim() === profLower) ||
        (user?.role === "professor" && s.professorId === user.uid);
      const isCurrentLab = usePerLabQuota ? s.laboratory === selectedLab : true;
      return inWeek && isProf && isCurrentLab;
    });

    const usedHours = profWeekSchedules.reduce((acc, curr) => acc + (curr.classHours?.length || 0), 0);
    return {
      used: usedHours,
      maxLimit: currentMax,
      isCustomQuota,
      schedules: profWeekSchedules,
      weekStartFormatted: format(startOfWeek(selectedDate, { weekStartsOn: 1 }), "dd/MM"),
      weekEndFormatted: format(endOfWeek(selectedDate, { weekStartsOn: 1 }), "dd/MM"),
    };
  }, [selectedDate, effectiveProfName, monthSchedules, user, usePerLabQuota, selectedLab, quotaPerLab, maxWeeklyHours, customQuotasMap]);

  // Filter suggestions when user types in the input box
  const professorSuggestions = useMemo(() => {
    if (!targetProfessorName.trim() || professorsList.length === 0) return [];
    const q = targetProfessorName.toLowerCase().trim();
    // Don't show suggestions if targetProfessorName exactly matches one
    const exactMatch = professorsList.some((p) => p.name.toLowerCase() === q);
    if (exactMatch) return [];
    return professorsList.filter((p) => p.name.toLowerCase().includes(q)).slice(0, 5);
  }, [targetProfessorName, professorsList]);

  const toggleClassSelection = (shift: Shift, classHour: number) => {
    if (selectedShift && selectedShift !== shift) {
      setSelectedShift(shift);
      setSelectedClasses([classHour]);
      return;
    }

    setSelectedShift(shift);
    if (selectedClasses.includes(classHour)) {
      const newClasses = selectedClasses.filter((c) => c !== classHour);
      if (newClasses.length === 0) setSelectedShift(null);
      setSelectedClasses(newClasses);
    } else {
      setSelectedClasses([...selectedClasses, classHour].sort());
    }
  };

  const handleSaveSchedule = async () => {
    if (blockWriteIfStaging()) return;
    if (!user || !selectedShift || selectedClasses.length === 0 || !selectedDate) return;

    let finalProfName = user.name;
    const isSec = user.role === "secretario";

    if (isSec) {
      if (!targetProfessorName.trim()) {
        alert("Por favor, informe ou selecione o nome do professor que usará o laboratório.");
        return;
      }
      finalProfName = targetProfessorName.trim();
    }

    // Weekly limit validation using dynamic maxLimit (isolated per lab or global)
    const currentMaxLimit = weeklyUsage.maxLimit;
    const totalAfterBooking = weeklyUsage.used + selectedClasses.length;
    const labNameStr = usePerLabQuota ? `no laboratório ${selectedLabLabel}` : "em todos os laboratórios";

    if (user.role === "professor" && totalAfterBooking > currentMaxLimit) {
      alert(
        `Limite Semanal ${usePerLabQuota ? `no laboratório ${selectedLabLabel}` : "Global"} Excedido!\n\n` +
        `Cada professor pode agendar no máximo ${currentMaxLimit} ${currentMaxLimit === 1 ? "aula" : "aulas"} por semana ${labNameStr}.\n` +
        `Você já utilizou ${weeklyUsage.used} de ${currentMaxLimit} aulas na semana (${weeklyUsage.weekStartFormatted} a ${weeklyUsage.weekEndFormatted}) e está tentando agendar mais ${selectedClasses.length} ${selectedClasses.length === 1 ? "aula" : "aulas"}.`
      );
      return;
    }

    if (isSec && totalAfterBooking > currentMaxLimit) {
      const canOverride = secretaryQuotaOverride && allowSecretaryOverride;
      if (!canOverride) {
        alert(
          secretaryQuotaOverride
            ? `Limite Semanal ${usePerLabQuota ? `no laboratório ${selectedLabLabel}` : ""} Excedido para o Prof. ${finalProfName}!\n\n` +
              `O professor já possui ${weeklyUsage.used} de ${currentMaxLimit} aulas agendadas ${labNameStr} nesta semana (${weeklyUsage.weekStartFormatted} a ${weeklyUsage.weekEndFormatted}).\n` +
              `Para liberar essa reserva como exceção, marque a opção "Autorização Especial da Secretaria".`
            : `Limite Semanal ${usePerLabQuota ? `no laboratório ${selectedLabLabel}` : ""} Excedido para o Prof. ${finalProfName}!\n\n` +
              `O professor já possui ${weeklyUsage.used} de ${currentMaxLimit} aulas agendadas ${labNameStr} nesta semana (${weeklyUsage.weekStartFormatted} a ${weeklyUsage.weekEndFormatted}).\n` +
              `A autorização da secretaria para ultrapassar a cota dos professores está desativada pelo coordenador.`
        );
        return;
      }
    }

    // Check conflict: same professor, same day, same shift, and overlapping classHours on another lab
    const targetDateStr = format(selectedDate, "yyyy-MM-dd");
    const profLower = finalProfName.toLowerCase().trim();
    const conflictSchedule = monthSchedules.find((s) => {
      const isSameDay = s.date === targetDateStr;
      const isSameShift = s.shift === selectedShift;
      const isSameProf =
        (s.professorName && s.professorName.toLowerCase().trim() === profLower) ||
        (s.professorId === user.uid && user.role === "professor");

      if (isSameDay && isSameShift && isSameProf) {
        return s.classHours.some((h) => selectedClasses.includes(h));
      }
      return false;
    });

    if (conflictSchedule) {
      const conflictHours = conflictSchedule.classHours
        .filter((h) => selectedClasses.includes(h))
        .map((h) => `${h}º`)
        .join(" e ");
      alert(
        `Conflito de Horário para o Professor!\n\n` +
        `O(a) Prof. ${finalProfName} já possui um agendamento no laboratório "${getLabConfig(conflictSchedule.laboratory).shortName}" no dia ${format(selectedDate, "dd/MM")} (${selectedShift}) no(s) horário(s): ${conflictHours}.\n` +
        `Não é permitido agendar laboratórios diferentes no mesmo horário.`
      );
      return;
    }

    setIsSubmitting(true);

    try {
      await addDoc(collection(db, "schedules"), {
        professorId: user.uid,
        professorName: finalProfName,
        laboratory: selectedLab,
        date: format(selectedDate, "yyyy-MM-dd"),
        shift: selectedShift,
        classHours: selectedClasses,
        hasTv: hasTv,
        createdBySecretario: isSec,
        createdByName: isSec ? user.name : null,
        createdAt: serverTimestamp(),
      });

      // Log the action
      const dayOfWeek = format(selectedDate, "EEEE", { locale: ptBR });
      const hoursStr =
        selectedClasses.map((h) => `${h}º`).join(" e ") +
        (selectedClasses.length > 1 ? " horários" : " horário");
      const dateStr = format(selectedDate, "dd/MM");
      const tvStr = hasTv ? " (com TV 📺)" : " (sem TV)";

      const logDetails = isSec
        ? `(Secretaria) agendou para o Prof. ${finalProfName}${tvStr} no laboratório ${selectedLabLabel} para a ${dayOfWeek} no ${hoursStr} no dia ${dateStr}`
        : `registrou agenda${tvStr} no laboratório ${selectedLabLabel} para a ${dayOfWeek} no ${hoursStr} no dia ${dateStr}`;

      await addDoc(collection(db, "logs"), {
        professorId: user.uid,
        professorName: user.name,
        action: "create",
        performedBy: {
          uid: user.uid,
          name: user.name,
          role: user.role,
        },
        targetProfessorName: finalProfName,
        targetDate: format(selectedDate, "yyyy-MM-dd"),
        laboratory: selectedLab,
        shift: selectedShift,
        classHours: selectedClasses,
        hoursCount: selectedClasses.length,
        hasTv: hasTv,
        isSecretaryOverride: isSec && allowSecretaryOverride,
        details: logDetails,
        timestamp: serverTimestamp(),
      });

      setSuccessMsg("Agendamento salvo com sucesso!");
      setSelectedClasses([]);
      setSelectedShift(null);
      setHasTv(false);
      if (isSec) {
        setTargetProfessorName("");
        setAllowSecretaryOverride(false);
      }

      setTimeout(() => setSuccessMsg(""), 3000);
    } catch {
      alert("Erro ao salvar agendamento.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCancelReservation = async (scheduleId: string) => {
    if (blockWriteIfStaging()) return;
    if (!user) return;
    const targetSchedule = schedules.find((s) => s.id === scheduleId);
    if (!targetSchedule) return;

    if (!confirm("Tem certeza que deseja cancelar este agendamento?")) return;

    try {
      await deleteDoc(doc(db, "schedules", scheduleId));

      const dayOfWeek = format(selectedDate, "EEEE", { locale: ptBR });
      const hoursStr =
        targetSchedule.classHours.map((h) => `${h}º`).join(" e ") +
        (targetSchedule.classHours.length > 1 ? " horários" : " horário");
      const dateStr = format(selectedDate, "dd/MM");

      const logDetails =
        user.role === "secretario"
          ? `(Secretaria) cancelou o agendamento do Prof. ${targetSchedule.professorName} no ${targetSchedule.laboratory} da ${dayOfWeek} (${hoursStr}) no dia ${dateStr}`
          : `cancelou seu agendamento no ${targetSchedule.laboratory} da ${dayOfWeek} (${hoursStr}) no dia ${dateStr}`;

      await addDoc(collection(db, "logs"), {
        professorId: user.uid,
        professorName: user.name,
        action: "cancel",
        performedBy: {
          uid: user.uid,
          name: user.name,
          role: user.role,
        },
        targetProfessorName: targetSchedule.professorName,
        targetDate: targetSchedule.date,
        laboratory: targetSchedule.laboratory,
        shift: targetSchedule.shift,
        classHours: targetSchedule.classHours,
        hoursCount: targetSchedule.classHours?.length || 1,
        hasTv: !!targetSchedule.hasTv,
        cancelledScheduleSnapshot: {
          id: targetSchedule.id,
          professorId: targetSchedule.professorId || null,
          professorName: targetSchedule.professorName,
          laboratory: targetSchedule.laboratory,
          date: targetSchedule.date,
          shift: targetSchedule.shift,
          classHours: targetSchedule.classHours,
          hasTv: !!targetSchedule.hasTv,
        },
        details: logDetails,
        timestamp: serverTimestamp(),
      });

      setSuccessMsg("Agendamento cancelado com sucesso!");
      setTimeout(() => setSuccessMsg(""), 3000);
    } catch {
      alert("Erro ao cancelar o agendamento.");
    }
  };

  const handleLogout = async () => {
    await signOut(auth);
    router.push("/");
  };

  const getSlotOccupier = (shift: Shift, classHour: number) => {
    return schedules.find(
      (s) => s.shift === shift && s.classHours && s.classHours.includes(classHour)
    );
  };

  if (loading || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-bg-primary">
        <div className="w-8 h-8 border-4 border-text-primary border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <>
      <AppShell
        currentRoute="/dashboard"
        title="Agendar Laboratório"
        subtitle="Escolha o laboratório, o dia e os horários da sua aula"
        user={user}
        onLogout={handleLogout}
        onStartTour={() => setShowTour(true)}
      >
        <div className="space-y-5 pb-20 sm:pb-16">
          {/* SUCCESS MESSAGE BANNER */}
          {successMsg && (
            <div
              role="status"
              className="bg-emerald-50 dark:bg-emerald-950/70 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 px-4 py-3 rounded-2xl flex items-center gap-2 text-sm font-semibold animate-fade-in"
            >
              <CheckCircle2 className="w-5 h-5 text-emerald-700 dark:text-emerald-300 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* SECRETARY SPECIAL BOOKING CONTROLS */}
          {user.role === "secretario" && (
            <section className="bg-bg-surface border border-border-default rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-purple-100 dark:bg-purple-950/80 border border-purple-200 dark:border-purple-800 rounded-xl text-purple-800 dark:text-purple-200 shrink-0">
                  <Users className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-text-primary">
                    Painel de Delegação da Secretaria
                  </h2>
                  <p className="text-xs text-text-secondary">
                    Agende aulas em nome de qualquer professor cadastrado na base escolar.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="secretary-prof-select"
                    className="text-xs font-semibold text-text-primary mb-1.5 flex items-center justify-between gap-2"
                  >
                    <span>Selecionar Professor Cadastrado</span>
                    <span className="text-[11px] font-semibold text-purple-800 dark:text-purple-200 bg-purple-100 dark:bg-purple-950/80 px-2 py-0.5 rounded-md border border-purple-200 dark:border-purple-800">
                      {professorsList.length} na base
                    </span>
                  </label>
                  <select
                    id="secretary-prof-select"
                    value={targetProfessorName}
                    onChange={(e) => setTargetProfessorName(e.target.value)}
                    className="w-full min-h-[44px] text-xs sm:text-sm font-semibold px-3 py-2.5 bg-bg-surface border border-border-default rounded-xl focus:outline-none focus:border-border-focus text-text-primary cursor-pointer"
                  >
                    <option value="">
                      -- Escolha um professor ({professorsList.length} disponíveis) --
                    </option>
                    {professorsList.map((p) => (
                      <option key={p.id} value={p.name}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="relative">
                  <label
                    htmlFor="secretary-prof-search"
                    className="text-xs font-semibold text-text-primary mb-1.5 flex items-center justify-between gap-2"
                  >
                    <span>Ou Digite o Nome do Professor</span>
                    <span className="text-[11px] text-text-secondary font-medium">
                      Busca instantânea
                    </span>
                  </label>
                  <input
                    id="secretary-prof-search"
                    type="text"
                    list="professors-datalist"
                    placeholder="Ex: Digite o nome para buscar..."
                    value={targetProfessorName}
                    onChange={(e) => setTargetProfessorName(e.target.value)}
                    className="w-full min-h-[44px] text-xs sm:text-sm font-semibold px-3 py-2.5 bg-bg-surface border border-border-default rounded-xl focus:outline-none focus:border-border-focus text-text-primary placeholder:text-text-muted"
                  />
                  <datalist id="professors-datalist">
                    {professorsList.map((p) => (
                      <option key={p.id} value={p.name} />
                    ))}
                  </datalist>

                  {professorSuggestions.length > 0 && (
                    <div className="absolute top-full left-0 right-0 mt-1.5 bg-bg-surface border border-border-strong rounded-2xl shadow-lg z-30 p-2 space-y-1">
                      <span className="text-[11px] font-semibold text-text-secondary uppercase tracking-wider px-2 block">
                        Sugestões ({professorSuggestions.length})
                      </span>
                      {professorSuggestions.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setTargetProfessorName(p.name)}
                          className="w-full min-h-[44px] text-left px-3 py-2 text-xs font-semibold text-text-primary hover:bg-bg-secondary rounded-xl transition-colors flex items-center justify-between cursor-pointer"
                        >
                          <span>{p.name}</span>
                          <span className="text-[11px] text-text-secondary">
                            Selecionar
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {targetProfessorName.trim() && (
                <div className="pt-3 border-t border-border-default flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs text-text-secondary font-medium flex flex-wrap items-center gap-2">
                    <span>
                      Cota de <strong className="text-text-primary">{targetProfessorName}</strong>{" "}
                      {usePerLabQuota ? `em ${selectedLabLabel}` : "na semana"} (
                      {weeklyUsage.weekStartFormatted} a {weeklyUsage.weekEndFormatted}):
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full font-semibold ${
                        weeklyUsage.used >= weeklyUsage.maxLimit
                          ? "bg-red-100 dark:bg-red-950/80 text-red-800 dark:text-red-200"
                          : "bg-bg-secondary text-text-primary border border-border-default"
                      }`}
                    >
                      {weeklyUsage.used} / {weeklyUsage.maxLimit} aulas
                    </span>
                    {weeklyUsage.isCustomQuota && (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200 border border-amber-300 dark:border-amber-700">
                        Cota Personalizada
                      </span>
                    )}
                  </div>

                  {secretaryQuotaOverride ? (
                    <label
                      htmlFor="secretary-override-toggle"
                      className="flex items-center gap-2 text-xs font-semibold text-text-primary cursor-pointer bg-bg-secondary px-3 py-2 rounded-xl border border-border-default min-h-[44px]"
                    >
                      <input
                        id="secretary-override-toggle"
                        type="checkbox"
                        checked={allowSecretaryOverride}
                        onChange={(e) => setAllowSecretaryOverride(e.target.checked)}
                        className="w-4 h-4 rounded"
                      />
                      <span>Autorização Especial da Secretaria (Liberar acima da cota)</span>
                    </label>
                  ) : (
                    <span className="flex items-center gap-2 text-xs font-semibold text-red-800 dark:text-red-200 bg-red-50 dark:bg-red-950/60 px-3 py-2 rounded-xl border border-red-200 dark:border-red-800">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      Coordenador desativou a autorização para ultrapassar a cota.
                    </span>
                  )}
                </div>
              )}
            </section>
          )}

          {/* GUIDED FLOW + 1-TAP VIEW SWITCHER */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-bg-surface border border-border-default rounded-2xl p-3.5 sm:p-4">
            <ol
              aria-label="Etapas do agendamento"
              className="flex flex-wrap items-center gap-2 text-xs font-medium text-text-secondary"
            >
              <li className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-bg-secondary border border-border-default text-text-primary font-semibold">
                <span>1.</span>
                <span>{viewMode === "single-lab" ? selectedLabLabel : "6 Labs"}</span>
              </li>
              <li aria-hidden="true" className="text-text-muted">→</li>
              <li className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-bg-secondary border border-border-default text-text-primary font-semibold">
                <span>2.</span>
                <span className="capitalize">
                  {format(selectedDate, "dd/MM (EEE)", { locale: ptBR })}
                </span>
              </li>
              <li aria-hidden="true" className="text-text-muted">→</li>
              <li
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-semibold ${
                  selectedClasses.length > 0
                    ? "bg-text-primary text-text-inverse border-text-primary"
                    : "bg-bg-secondary text-text-secondary border-border-default"
                }`}
              >
                <span>3.</span>
                <span>
                  {selectedClasses.length > 0
                    ? `${selectedShift} (${selectedClasses.length})`
                    : "Escolher aulas"}
                </span>
              </li>
            </ol>

            <CalendarViewSwitcher
              value={viewMode}
              onChange={(mode) => setViewMode(mode)}
              className="self-start lg:self-auto"
            />
          </div>

          {/* STEP 1: LABORATORY SELECTOR */}
          {viewMode === "single-lab" && (
            <LabSelector
              selectedLab={selectedLab}
              onSelectLab={(lab) => {
                setSelectedLab(lab);
                setSelectedClasses([]);
                setSelectedShift(null);
              }}
              variant="tabs"
              dataTourId="tour-labs"
            />
          )}

          {/* CAL.COM SIDE-BY-SIDE LAYOUT */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* LEFT COLUMN: Quota + Calendar + Weekly bookings */}
            <div className="lg:col-span-5 min-w-0 space-y-4">
              {(user.role === "professor" ||
                (user.role === "secretario" && targetProfessorName.trim())) && (
                <QuotaCard
                  used={weeklyUsage.used}
                  total={weeklyUsage.maxLimit}
                  variant="compact"
                  label={
                    usePerLabQuota
                      ? `Cota Semanal · ${selectedLabLabel}`
                      : "Cota Semanal Global"
                  }
                  title={
                    user.role === "secretario"
                      ? `Uso de ${effectiveProfName}`
                      : usePerLabQuota
                      ? `Limite em ${selectedLabLabel}`
                      : "Seu Limite Semanal"
                  }
                  periodLabel={`${weeklyUsage.weekStartFormatted} a ${weeklyUsage.weekEndFormatted}`}
                  isCustomQuota={weeklyUsage.isCustomQuota}
                  labName={usePerLabQuota ? selectedLabLabel : undefined}
                />
              )}

              <MonthCalendarCard
                currentMonth={currentMonth}
                selectedDate={selectedDate}
                selectedLab={selectedLab}
                monthSchedules={monthSchedules}
                hideWeekends={hideWeekends}
                viewMode={viewMode}
                dataTourId="tour-calendar"
                compact
                onSelectDate={(day) => {
                  setSelectedDate(day);
                  setSelectedClasses([]);
                  setSelectedShift(null);
                }}
                onChangeMonth={(month) => setCurrentMonth(month)}
              />

              {/* Compact summary of current week's bookings */}
              {weeklyUsage.schedules.length > 0 && (
                <section
                  aria-label="Suas reservas desta semana"
                  className="bg-bg-surface border border-border-default rounded-2xl p-4 space-y-2.5"
                >
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
                    Reservas nesta semana ({weeklyUsage.schedules.length})
                  </h3>
                  <div className="space-y-2">
                    {weeklyUsage.schedules.map((s) => (
                      <div
                        key={s.id}
                        className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-bg-secondary/60 border border-border-default text-xs"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            const [y, m, d] = s.date.split("-").map(Number);
                            const targetDate = new Date(y, m - 1, d);
                            setSelectedLab(s.laboratory);
                            setSelectedDate(targetDate);
                            setCurrentMonth(targetDate);
                            setViewMode("single-lab");
                          }}
                          className="flex items-center gap-2 min-w-0 text-left hover:underline cursor-pointer"
                        >
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${getLabDotClass(
                              s.laboratory
                            )}`}
                          />
                          <div className="min-w-0">
                            <p className="font-semibold text-text-primary truncate">
                              {getLabConfig(s.laboratory).shortName} ·{" "}
                              {s.date.split("-").reverse().slice(0, 2).join("/")}
                            </p>
                            <p className="text-text-secondary truncate">
                              {s.shift} · Aulas {s.classHours.join(", ")}
                              {s.hasTv ? " · TV" : ""}
                            </p>
                          </div>
                        </button>

                        {s.id && (
                          <button
                            type="button"
                            onClick={() => handleCancelReservation(s.id!)}
                            aria-label={`Cancelar reserva em ${getLabConfig(s.laboratory).shortName}`}
                            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border border-border-default text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/60 transition-colors cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>

            {/* RIGHT COLUMN: Single Lab Slots OR 6-Lab Overview */}
            <div className="lg:col-span-7">
              {viewMode === "single-lab" ? (
                <section
                  data-tour-id="tour-slots"
                  aria-label="Horários disponíveis para reserva"
                  className="bg-bg-surface border border-border-default rounded-2xl overflow-hidden transition-colors"
                >
                  <div className="px-4 sm:px-6 py-4 border-b border-border-default bg-bg-secondary/60 flex flex-wrap justify-between items-center gap-3">
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`w-2.5 h-2.5 rounded-full shrink-0 ${getLabDotClass(
                          selectedLab
                        )}`}
                      />
                      <div>
                        <h2 className="text-base font-semibold text-text-primary">
                          {selectedLabLabel}
                        </h2>
                        <p className="text-xs text-text-secondary capitalize">
                          {format(selectedDate, "EEEE, dd 'de' MMMM", {
                            locale: ptBR,
                          })}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-3 text-xs font-medium text-text-secondary">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-full border border-border-strong bg-bg-surface" />
                        Livre
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-text-primary font-semibold">
                        <span className="w-2.5 h-2.5 rounded-full bg-text-primary" />
                        Selecionado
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
                            const isSelected =
                              selectedShift === shift &&
                              selectedClasses.includes(classHour);
                            const isMyOwnOccupier =
                              occupier?.professorId === user.uid ||
                              (user.role === "secretario" &&
                                occupier?.createdByName === user.name);
                            const canCancel =
                              isMyOwnOccupier ||
                              user.role === "admin" ||
                              user.role === "secretario";

                            return (
                              <button
                                key={`${shift}-${classHour}`}
                                type="button"
                                disabled={isOccupied && !canCancel}
                                aria-pressed={!isOccupied ? isSelected : undefined}
                                onClick={() => {
                                  if (canCancel && occupier?.id) {
                                    handleCancelReservation(occupier.id);
                                  } else {
                                    toggleClassSelection(shift, classHour);
                                  }
                                }}
                                className={`relative group flex flex-col items-center justify-center p-3 rounded-xl border transition-colors min-h-[100px] ${
                                  isOccupied
                                    ? canCancel
                                      ? "bg-amber-50 dark:bg-amber-950/60 border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 hover:bg-red-50 dark:hover:bg-red-950/60 hover:border-red-400 cursor-pointer"
                                      : "bg-red-50 dark:bg-red-950/60 border-red-200 dark:border-red-800 text-red-900 dark:text-red-200 cursor-not-allowed"
                                    : isSelected
                                    ? "bg-text-primary border-text-primary text-text-inverse shadow-xs cursor-pointer"
                                    : "bg-bg-surface border-border-default hover:border-border-strong hover:bg-bg-secondary/70 text-text-primary cursor-pointer"
                                }`}
                              >
                                <span
                                  className={`text-xs font-semibold uppercase tracking-wider mb-1 ${
                                    isOccupied
                                      ? canCancel
                                        ? "text-amber-900 dark:text-amber-200 group-hover:text-red-800 dark:group-hover:text-red-200"
                                        : "text-red-800 dark:text-red-200"
                                      : isSelected
                                      ? "text-text-inverse"
                                      : "text-text-secondary"
                                  }`}
                                >
                                  Aula {classHour}
                                </span>

                                {isOccupied ? (
                                  <div className="flex flex-col items-center gap-1 mt-0.5 w-full">
                                    {canCancel && (
                                      <div className="hidden group-hover:flex items-center gap-1 text-red-700 dark:text-red-200 text-xs font-semibold">
                                        <Trash2 className="w-3.5 h-3.5" /> Cancelar
                                      </div>
                                    )}

                                    <div
                                      className={`flex flex-col items-center text-center ${
                                        canCancel ? "group-hover:hidden" : ""
                                      }`}
                                    >
                                      <span className="text-xs font-semibold line-clamp-1">
                                        {occupier?.professorName}
                                      </span>
                                      {occupier?.createdBySecretario && (
                                        <span className="text-[11px] font-medium">
                                          via Secretaria
                                        </span>
                                      )}
                                      {occupier?.hasTv && (
                                        <span className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold bg-bg-surface text-text-primary px-2 py-0.5 rounded-md border border-border-default">
                                          <Tv className="w-3 h-3" /> TV
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                ) : (
                                  <div className="mt-1.5 text-center">
                                    {isSelected ? (
                                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-text-inverse">
                                        <Check className="w-3.5 h-3.5" /> Selecionado
                                      </span>
                                    ) : (
                                      <span className="text-xs font-medium text-text-secondary group-hover:text-text-primary">
                                        Disponível
                                      </span>
                                    )}
                                  </div>
                                )}
                              </button>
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
                  interactive
                  onSelectLabSlot={({
                    laboratory,
                    date,
                    shift,
                    classHour,
                    occupier,
                  }) => {
                    if (occupier?.id) {
                      const isMine =
                        occupier.professorId === user.uid ||
                        (user.role === "secretario" &&
                          occupier.createdByName === user.name);
                      if (
                        isMine ||
                        user.role === "admin" ||
                        user.role === "secretario"
                      ) {
                        handleCancelReservation(occupier.id);
                        return;
                      }
                    }

                    setSelectedLab(laboratory);
                    setSelectedDate(date);
                    setCurrentMonth(date);
                    if (shift && typeof classHour === "number") {
                      setSelectedShift(shift);
                      setSelectedClasses([classHour]);
                    } else {
                      setSelectedShift(null);
                      setSelectedClasses([]);
                    }
                    setViewMode("single-lab");
                  }}
                  onSwitchToSingleLab={(laboratory, date) => {
                    setSelectedLab(laboratory);
                    if (date) {
                      setSelectedDate(date);
                      setCurrentMonth(date);
                    }
                    setSelectedShift(null);
                    setSelectedClasses([]);
                    setViewMode("single-lab");
                  }}
                />
              )}
            </div>
          </div>
        </div>
      </AppShell>

      {/* BOOKING DOCKED CONFIRMATION BAR */}
      {selectedShift && selectedClasses.length > 0 && (
        <div className="fixed bottom-20 lg:bottom-6 inset-x-3 lg:left-60 lg:right-0 z-40 px-1 sm:px-4 pointer-events-none animate-fade-in-up">
          <div className="max-w-4xl mx-auto pointer-events-auto bg-zinc-900 text-white p-4 rounded-2xl shadow-xl border border-zinc-700 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="bg-blue-700 p-2.5 rounded-xl shrink-0">
                <Clock className="w-5 h-5 text-white" />
              </div>
              <div>
                <h4 className="font-semibold text-sm sm:text-base">
                  {selectedLabLabel} — {selectedShift}
                </h4>
                <p className="text-xs text-zinc-200">
                  Aulas selecionadas: <strong>{selectedClasses.join(", ")}</strong> (
                  {selectedClasses.length}{" "}
                  {selectedClasses.length === 1 ? "aula" : "aulas"})
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 justify-end">
              <button
                type="button"
                aria-pressed={hasTv}
                onClick={() => setHasTv(!hasTv)}
                className={`min-h-[44px] flex items-center gap-1.5 px-3.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                  hasTv
                    ? "bg-white text-zinc-900 border-white"
                    : "bg-zinc-800 border-zinc-600 text-zinc-100 hover:bg-zinc-700"
                }`}
              >
                <Tv className="w-4 h-4" />
                <span>{hasTv ? "Com TV" : "Precisa de TV?"}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setSelectedClasses([]);
                  setSelectedShift(null);
                  setHasTv(false);
                }}
                className="min-h-[44px] px-3 text-xs font-semibold text-zinc-200 hover:text-white cursor-pointer"
              >
                Desmarcar
              </button>

              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleSaveSchedule}
                className="min-h-[44px] px-5 bg-blue-700 hover:bg-blue-600 text-white text-xs font-semibold rounded-xl transition-colors flex items-center gap-2 cursor-pointer"
              >
                {isSubmitting ? (
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                ) : (
                  <>
                    <Check className="w-4 h-4" />
                    <span>Confirmar Reserva</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {showTour && user && user.role === "professor" && (
        <Tour
          steps={PROFESSOR_TOUR_STEPS}
          storageKey={`agendalab-tour-${user.uid}`}
          onClose={() => setShowTour(false)}
        />
      )}
    </>
  );
}

"use client";

export const dynamic = "force-dynamic";

import { useEffect, useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import { collection, query, orderBy, limit, onSnapshot } from "firebase/firestore";
import { signOut } from "firebase/auth";
import { auth, db } from "@/lib/firebase";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import {
  Clock,
  History,
  CalendarDays,
  Trophy,
  Medal,
  Award,
  Search,
  Tv,
  BarChart3,
  Flame,
  Users,
  Download,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { AppShell } from "@/components/AppShell";
import { AuditBadge, getAuditMeta } from "@/components/AuditBadge";
import { LABORATORIES, type Laboratory } from "@/constants/laboratories";
import * as XLSX from "xlsx";

interface LogEntry {
  id: string;
  professorName: string;
  professorId?: string;
  action: "create" | "cancel" | "settings_update" | "user_authorization_create" | "user_authorization_bulk" | "user_authorization_revoke" | "user_delete" | "password_reset" | string;
  performedBy?: {
    uid: string;
    name: string;
    role: string;
  };
  targetProfessorId?: string | null;
  targetProfessorName?: string;
  targetDate?: string;
  laboratory?: string;
  shift?: string;
  classHours?: number[];
  hoursCount?: number;
  hasTv?: boolean;
  isSecretaryOverride?: boolean;
  cancelledScheduleSnapshot?: Record<string, unknown>;
  changes?: Record<string, unknown>;
  details: string;
  timestamp: { toDate?: () => Date } | null;
}

interface ScheduleDoc {
  id: string;
  professorId?: string;
  professorName: string;
  laboratory: Laboratory;
  date: string;
  shift: string;
  classHours: number[];
  hasTv?: boolean;
}

interface ProfessorRank {
  name: string;
  totalHours: number;
  totalReservations: number;
  labHours: Record<string, number>;
  tvCount: number;
}

export default function LogsPage() {
  const { user } = useAuth();
  const router = useRouter();
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [schedules, setSchedules] = useState<ScheduleDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<"timeline" | "ranking">("timeline");
  const [searchQuery, setSearchQuery] = useState("");

  // Listen to logs collection
  useEffect(() => {
    const qLogs = query(
      collection(db, "logs"),
      orderBy("timestamp", "desc"),
      limit(100)
    );

    const unsubLogs = onSnapshot(
      qLogs,
      (snapshot) => {
        const data: LogEntry[] = [];
        snapshot.forEach((doc) => {
          data.push({ id: doc.id, ...doc.data() } as LogEntry);
        });
        setLogs(data);
        setLoading(false);
      },
      (error) => {
        console.error("Erro ao ler logs:", error);
        setLoading(false);
      }
    );

    // Listen to all schedules to compute accurate ranking metrics
    const unsubSchedules = onSnapshot(
      collection(db, "schedules"),
      (snapshot) => {
        const data: ScheduleDoc[] = [];
        snapshot.forEach((doc) => {
          data.push({ id: doc.id, ...doc.data() } as ScheduleDoc);
        });
        setSchedules(data);
      },
      (error) => {
        console.error("Erro ao ler agendamentos para o ranking:", error);
      }
    );

    return () => {
      unsubLogs();
      unsubSchedules();
    };
  }, []);

  const handleExportToExcel = () => {
    if (!schedules || schedules.length === 0) {
      alert("Nenhum agendamento encontrado para exportar.");
      return;
    }

    try {
      // 1. Sort schedules chronologically by date, then laboratory, then shift
      const sortedSchedules = [...schedules].sort((a, b) => {
        const dateCompare = a.date.localeCompare(b.date);
        if (dateCompare !== 0) return dateCompare;
        
        const labCompare = a.laboratory.localeCompare(b.laboratory);
        if (labCompare !== 0) return labCompare;
        
        return a.shift.localeCompare(b.shift);
      });

      // 2. Create workbook
      const wb = XLSX.utils.book_new();

      // 3. Compute summary count of classes and bookings per professor
      const profStatsMap = new Map<string, {
        professor: string;
        totalHours: number;
        totalBookings: number;
        labHours: Record<string, number>;
        tvBookings: number;
      }>();

      sortedSchedules.forEach((s) => {
        const profName = s.professorName?.trim() || "Não informado";
        const hoursCount = s.classHours?.length || 1;

        const stat = profStatsMap.get(profName) || {
          professor: profName,
          totalHours: 0,
          totalBookings: 0,
          labHours: {},
          tvBookings: 0,
        };

        stat.totalHours += hoursCount;
        stat.totalBookings += 1;
        stat.labHours[s.laboratory] = (stat.labHours[s.laboratory] || 0) + hoursCount;

        if (s.hasTv) stat.tvBookings += 1;

        profStatsMap.set(profName, stat);
      });

      // Sort professors by total classes/hours descending, then bookings
      const sortedProfStats = Array.from(profStatsMap.values()).sort((a, b) => {
        if (b.totalHours !== a.totalHours) return b.totalHours - a.totalHours;
        return b.totalBookings - a.totalBookings;
      });

      const profStatsData = sortedProfStats.map((p) => {
        const row: Record<string, string | number> = {
          "Professor": p.professor,
          "Total de Aulas (Horas)": p.totalHours,
          "Total de Agendamentos (Reservas)": p.totalBookings,
        };

        LABORATORIES.forEach((lab) => {
          row[`Aulas em ${lab.shortName}`] = p.labHours[lab.id] || 0;
        });

        row["Agendamentos c/ TV"] = p.tvBookings;
        return row;
      });

      // Sheet 1: "Total por Professor" (Consolidated count requested)
      const wsProfStats = XLSX.utils.json_to_sheet(profStatsData);
      wsProfStats["!cols"] = [
        { wch: 26 }, // Professor
        { wch: 22 }, // Total de Aulas (Horas)
        { wch: 30 }, // Total de Agendamentos (Reservas)
        ...LABORATORIES.map(() => ({ wch: 18 })), // Aulas por laboratório
        { wch: 18 }, // Agendamentos c/ TV
      ];
      XLSX.utils.book_append_sheet(wb, wsProfStats, "Total por Professor");

      // Sheet 2: Format data for the general sheet (All bookings line by line)
      const generalData = sortedSchedules.map((s) => {
        const [year, month, day] = s.date.split("-");
        const formattedDate = `${day}/${month}/${year}`;
        return {
          "Data": formattedDate,
          "Laboratório": s.laboratory,
          "Turno": s.shift,
          "Aulas / Horários": s.classHours ? s.classHours.map((h) => `${h}º`).join(", ") : "",
          "Professor": s.professorName || "Não informado",
          "Uso de TV?": s.hasTv ? "Sim" : "Não"
        };
      });

      const wsGeneral = XLSX.utils.json_to_sheet(generalData);
      wsGeneral["!cols"] = [
        { wch: 12 }, // Data
        { wch: 15 }, // Laboratório
        { wch: 12 }, // Turno
        { wch: 18 }, // Aulas / Horários
        { wch: 25 }, // Professor
        { wch: 12 }  // Uso de TV?
      ];
      XLSX.utils.book_append_sheet(wb, wsGeneral, "Resumo Geral");

      // Sheet 3+: Group by date and create tabs for each day
      interface ExportedDayRow {
        "Laboratório": string;
        "Turno": string;
        "Aulas / Horários": string;
        "Professor": string;
        "Uso de TV?": string;
      }
      const schedulesByDate = new Map<string, ExportedDayRow[]>();
      sortedSchedules.forEach((s) => {
        const [year, month, day] = s.date.split("-");
        const dateKey = `${day}-${month}-${year}`; // e.g. "14-08-2026"
        
        const list = schedulesByDate.get(dateKey) || [];
        list.push({
          "Laboratório": s.laboratory,
          "Turno": s.shift,
          "Aulas / Horários": s.classHours ? s.classHours.map((h) => `${h}º`).join(", ") : "",
          "Professor": s.professorName || "Não informado",
          "Uso de TV?": s.hasTv ? "Sim" : "Não"
        });
        schedulesByDate.set(dateKey, list);
      });

      // Append each day's sheet to the workbook
      schedulesByDate.forEach((dayRows, dateKey) => {
        const wsDay = XLSX.utils.json_to_sheet(dayRows);
        wsDay["!cols"] = [
          { wch: 15 }, // Laboratório
          { wch: 12 }, // Turno
          { wch: 18 }, // Aulas / Horários
          { wch: 25 }, // Professor
          { wch: 12 }  // Uso de TV?
        ];
        XLSX.utils.book_append_sheet(wb, wsDay, dateKey);
      });

      // 5. Generate filename and save workbook
      const todayStr = format(new Date(), "dd-MM-yyyy_HHmm");
      XLSX.writeFile(wb, `agendamentos_laboratorios_${todayStr}.xlsx`);
    } catch (err) {
      console.error("Erro ao exportar planilha:", err);
      alert("Ocorreu um erro ao exportar a planilha.");
    }
  };

  const formatLogText = (log: LogEntry) => {
    const timeStr = log.timestamp?.toDate
      ? format(log.timestamp.toDate(), "'ás' HH:mm", { locale: ptBR })
      : "";
    return `${log.professorName} ${log.details} ${timeStr}`;
  };

  // Compute ranking from schedules data + logs creation history
  const professorRanking = useMemo<ProfessorRank[]>(() => {
    const map = new Map<string, ProfessorRank>();

    // Aggregate from active schedules
    schedules.forEach((s) => {
      const rawName = s.professorName?.trim();
      if (!rawName) return;

      const hoursCount = s.classHours?.length || 1;
      const existing = map.get(rawName) || {
        name: rawName,
        totalHours: 0,
        totalReservations: 0,
        labHours: {},
        tvCount: 0,
      };

      existing.totalHours += hoursCount;
      existing.totalReservations += 1;
      existing.labHours[s.laboratory] = (existing.labHours[s.laboratory] || 0) + hoursCount;

      if (s.hasTv) existing.tvCount += 1;

      map.set(rawName, existing);
    });

    // Also parse logs to account for professors who only appear in historical log records
    logs.forEach((l) => {
      if (l.action !== "create") return;
      const rawName = l.professorName?.trim();
      if (!rawName) return;

      if (!map.has(rawName)) {
        const matchedLab = LABORATORIES.find((lab) => {
          const shortBase = lab.shortName.split(" / ")[0];
          return l.details.includes(lab.id) || l.details.includes(shortBase);
        });
        const labHours: Record<string, number> = {};
        if (matchedLab) labHours[matchedLab.id] = 1;

        map.set(rawName, {
          name: rawName,
          totalHours: 1,
          totalReservations: 1,
          labHours,
          tvCount: l.details.includes("TV") ? 1 : 0,
        });
      }
    });

    return Array.from(map.values()).sort((a, b) => {
      if (b.totalHours !== a.totalHours) {
        return b.totalHours - a.totalHours;
      }
      return b.totalReservations - a.totalReservations;
    });
  }, [schedules, logs]);

  // Filter ranking by search query
  const filteredRanking = useMemo(() => {
    if (!searchQuery.trim()) return professorRanking;
    const q = searchQuery.toLowerCase().trim();
    return professorRanking.filter((p) => p.name.toLowerCase().includes(q));
  }, [professorRanking, searchQuery]);

  const maxRankHours = professorRanking[0]?.totalHours || 1;

  const totalBookedHours = useMemo(() => {
    return professorRanking.reduce((acc, p) => acc + p.totalHours, 0);
  }, [professorRanking]);

  const handleLogout = async () => {
    await signOut(auth);
    router.push("/");
  };

  return (
    <AppShell
      currentRoute="/logs"
      title="Histórico e Ranking"
      subtitle="Registro em tempo real e utilização dos laboratórios"
      user={user}
      onLogout={user ? handleLogout : undefined}
    >
      <div className="space-y-5">
        {/* TABS NAVIGATION & EXPORT */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-bg-surface p-2 rounded-2xl border border-border-default transition-colors">
          <div
            role="group"
            aria-label="Alternar visualização de histórico ou ranking"
            className="grid grid-cols-2 gap-1.5 w-full sm:w-auto"
          >
            <button
              type="button"
              aria-pressed={activeTab === "timeline"}
              onClick={() => setActiveTab("timeline")}
              className={`min-h-[44px] flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === "timeline"
                  ? "bg-text-primary text-text-inverse"
                  : "text-text-secondary hover:bg-bg-secondary hover:text-text-primary"
              }`}
            >
              <History className="w-4 h-4 shrink-0" />
              <span className="truncate">Linha do Tempo</span>
            </button>

            <button
              type="button"
              aria-pressed={activeTab === "ranking"}
              onClick={() => setActiveTab("ranking")}
              className={`min-h-[44px] flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === "ranking"
                  ? "bg-text-primary text-text-inverse"
                  : "text-text-secondary hover:bg-bg-secondary hover:text-text-primary"
              }`}
            >
              <Trophy className="w-4 h-4 shrink-0" />
              <span className="truncate">Ranking Geral</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2.5">
            <div className="hidden md:inline-flex items-center gap-2 text-xs font-semibold text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/70 px-3 py-1.5 rounded-full border border-emerald-200 dark:border-emerald-800">
              <span className="w-2 h-2 rounded-full bg-emerald-600 dark:bg-emerald-400" />
              <span>Tempo Real</span>
            </div>

            <button
              type="button"
              onClick={handleExportToExcel}
              className="min-h-[44px] flex items-center gap-2 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer w-full sm:w-auto justify-center"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>Exportar Planilha</span>
            </button>
          </div>
        </div>

        {/* TAB 1: TIMELINE OF ACTIONS */}
        {activeTab === "timeline" && (
          <section
            aria-label="Linha do tempo de ações"
            className="bg-bg-surface rounded-2xl border border-border-default overflow-hidden transition-colors"
          >
            <div className="px-4 sm:px-6 py-4 border-b border-border-default bg-bg-secondary/60 flex items-center justify-between gap-2">
              <h2 className="text-xs font-semibold text-text-secondary uppercase tracking-wider">
                Últimos 100 Registros de Atividade
              </h2>
              <span className="text-xs text-text-secondary font-semibold">
                {logs.length} {logs.length === 1 ? "registro" : "registros"}
              </span>
            </div>

            <div className="divide-y divide-border-default">
              {loading ? (
                <div className="p-16 flex flex-col items-center justify-center gap-3">
                  <div className="w-8 h-8 border-4 border-border-default border-t-text-primary rounded-full animate-spin" />
                  <p className="text-sm font-medium text-text-secondary">
                    Carregando histórico...
                  </p>
                </div>
              ) : logs.length === 0 ? (
                <div className="p-16 text-center">
                  <div className="bg-bg-secondary w-14 h-14 rounded-2xl flex items-center justify-center mx-auto mb-3 border border-border-default">
                    <Clock className="w-7 h-7 text-text-secondary" />
                  </div>
                  <h3 className="text-text-primary font-semibold">
                    Nenhum registro encontrado
                  </h3>
                  <p className="text-text-secondary text-sm mt-1">
                    As ações aparecerão aqui assim que ocorrerem.
                  </p>
                </div>
              ) : (
                <div className="p-4 sm:p-6 space-y-5">
                  {logs.map((log, index) => {
                    const isLast = index === logs.length - 1;
                    const date = log.timestamp?.toDate ? log.timestamp.toDate() : null;
                    const formattedDate = date
                      ? format(date, "dd 'de' MMMM", { locale: ptBR })
                      : "";

                    const prevLog = index > 0 ? logs[index - 1] : null;
                    const prevDate = prevLog?.timestamp?.toDate
                      ? prevLog.timestamp.toDate()
                      : null;
                    const showDateHeader =
                      index === 0 ||
                      (prevDate &&
                        date &&
                        format(prevDate, "yyyy-MM-dd") !== format(date, "yyyy-MM-dd"));

                    return (
                      <div key={log.id} className="space-y-4">
                        {showDateHeader && (
                          <div className="flex items-center gap-3 py-2">
                            <div className="h-px flex-1 bg-border-default" />
                            <span className="text-xs font-semibold text-text-secondary uppercase tracking-wider flex items-center gap-1.5">
                              <CalendarDays className="w-3.5 h-3.5" /> {formattedDate}
                            </span>
                            <div className="h-px flex-1 bg-border-default" />
                          </div>
                        )}

                        <div className="group relative flex gap-3.5">
                          {!isLast && (
                            <div className="absolute left-[1.125rem] top-10 bottom-[-1.25rem] w-px bg-border-default group-last:hidden" />
                          )}

                          {(() => {
                            const meta = getAuditMeta(log.action);
                            const ActionIcon = meta.icon;

                            return (
                              <>
                                <div
                                  className={`relative z-10 w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${meta.iconBgClass}`}
                                >
                                  <ActionIcon className="w-4 h-4" />
                                </div>

                                <div className="flex-1 min-w-0 pt-0.5 pb-1">
                                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 mb-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="text-sm font-semibold text-text-primary">
                                        {log.professorName}
                                      </span>
                                      <AuditBadge action={log.action} size="xs" />
                                    </div>
                                    <span className="text-xs font-medium text-text-muted flex items-center gap-1 shrink-0">
                                      <Clock className="w-3.5 h-3.5" />
                                      {log.timestamp && log.timestamp.toDate
                                        ? format(log.timestamp.toDate(), "HH:mm:ss")
                                        : "--:--"}
                                    </span>
                                  </div>
                                  <p className="text-sm text-text-secondary leading-relaxed">
                                    {formatLogText(log)}
                                  </p>
                                </div>
                              </>
                            );
                          })()}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        )}

        {/* TAB 2: RANKING OF PROFESSORS */}
        {activeTab === "ranking" && (
          <div className="space-y-5">
            {/* QUICK STATS CARDS */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-bg-surface p-5 rounded-2xl border border-border-default flex items-center gap-3.5">
                <div className="p-3 bg-amber-50 dark:bg-amber-950/70 rounded-xl text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800 shrink-0">
                  <Trophy className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <span className="text-xs font-semibold text-text-secondary uppercase tracking-wider block">
                    Líder do Ranking
                  </span>
                  <p
                    className="text-sm sm:text-base font-bold text-text-primary truncate leading-tight my-0.5"
                    title={professorRanking[0]?.name || "Nenhum ainda"}
                  >
                    {professorRanking[0]?.name || "Nenhum ainda"}
                  </p>
                  <span className="text-xs font-semibold text-amber-800 dark:text-amber-300 block">
                    {professorRanking[0]?.totalHours || 0}{" "}
                    {professorRanking[0]?.totalHours === 1
                      ? "aula reservada"
                      : "aulas reservadas"}
                  </span>
                </div>
              </div>

              <div className="bg-bg-surface p-5 rounded-2xl border border-border-default flex items-center gap-3.5">
                <div className="p-3 bg-blue-50 dark:bg-blue-950/70 rounded-xl text-blue-800 dark:text-blue-200 border border-blue-200 dark:border-blue-800 shrink-0">
                  <BarChart3 className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <span className="text-xs font-semibold text-text-secondary uppercase tracking-wider block">
                    Total de Aulas
                  </span>
                  <p className="text-xl font-bold text-text-primary leading-tight my-0.5">
                    {totalBookedHours} {totalBookedHours === 1 ? "aula" : "aulas"}
                  </p>
                  <span className="text-xs font-medium text-text-muted block">
                    em toda a história
                  </span>
                </div>
              </div>

              <div className="bg-bg-surface p-5 rounded-2xl border border-border-default flex items-center gap-3.5">
                <div className="p-3 bg-emerald-50 dark:bg-emerald-950/70 rounded-xl text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800 shrink-0">
                  <Users className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <span className="text-xs font-semibold text-text-secondary uppercase tracking-wider block">
                    Professores Engajados
                  </span>
                  <p className="text-xl font-bold text-text-primary leading-tight my-0.5">
                    {professorRanking.length} docentes
                  </p>
                  <span className="text-xs font-medium text-text-muted block">
                    utilizando laboratórios
                  </span>
                </div>
              </div>
            </div>

            {/* TOP 3 PODIUM */}
            {professorRanking.length >= 2 && (
              <div className="bg-zinc-900 border border-zinc-700 rounded-2xl p-6 text-white">
                <div className="text-center mb-6 space-y-1">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-amber-400/20 text-amber-200 border border-amber-400/40">
                    <Flame className="w-3.5 h-3.5 text-amber-300" /> Pódio de Destaque
                  </span>
                  <h3 className="text-lg font-bold text-white tracking-tight">
                    Top 3 Professores Mais Ativos
                  </h3>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end max-w-4xl mx-auto">
                  {/* 2nd PLACE */}
                  {professorRanking[1] && (
                    <div className="order-2 md:order-1 bg-zinc-800/80 border border-zinc-700 rounded-2xl p-5 text-center flex flex-col items-center">
                      <div className="w-11 h-11 rounded-xl bg-zinc-200 text-zinc-950 font-bold text-base flex items-center justify-center mb-3">
                        2º
                      </div>
                      <Medal className="w-5 h-5 text-zinc-200 mb-1.5" />
                      <h4 className="font-semibold text-sm text-white line-clamp-1">
                        {professorRanking[1].name}
                      </h4>
                      <p className="text-2xl font-bold text-white mt-1">
                        {professorRanking[1].totalHours} aulas
                      </p>
                      <span className="text-xs text-zinc-300 font-medium">
                        {professorRanking[1].totalReservations} reservas
                      </span>
                    </div>
                  )}

                  {/* 1st PLACE */}
                  {professorRanking[0] && (
                    <div className="order-1 md:order-2 bg-zinc-800 border-2 border-amber-400 rounded-2xl p-6 text-center flex flex-col items-center relative">
                      <div className="bg-amber-400 text-zinc-950 px-3 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider flex items-center gap-1 mb-3">
                        <Trophy className="w-3.5 h-3.5" /> Campeão
                      </div>
                      <div className="w-12 h-12 rounded-xl bg-amber-300 text-zinc-950 font-bold text-lg flex items-center justify-center mb-2.5">
                        1º
                      </div>
                      <h4 className="font-bold text-base text-amber-200 line-clamp-1">
                        {professorRanking[0].name}
                      </h4>
                      <p className="text-3xl font-bold text-white mt-1">
                        {professorRanking[0].totalHours} aulas
                      </p>
                      <span className="text-xs text-zinc-200 font-medium">
                        {professorRanking[0].totalReservations} reservas realizadas
                      </span>
                    </div>
                  )}

                  {/* 3rd PLACE */}
                  {professorRanking[2] && (
                    <div className="order-3 md:order-3 bg-zinc-800/80 border border-zinc-700 rounded-2xl p-5 text-center flex flex-col items-center">
                      <div className="w-11 h-11 rounded-xl bg-amber-200 text-zinc-950 font-bold text-base flex items-center justify-center mb-3">
                        3º
                      </div>
                      <Award className="w-5 h-5 text-amber-300 mb-1.5" />
                      <h4 className="font-semibold text-sm text-white line-clamp-1">
                        {professorRanking[2].name}
                      </h4>
                      <p className="text-2xl font-bold text-amber-200 mt-1">
                        {professorRanking[2].totalHours} aulas
                      </p>
                      <span className="text-xs text-zinc-300 font-medium">
                        {professorRanking[2].totalReservations} reservas
                      </span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* FULL RANKING TABLE & MOBILE CARDS */}
            <section className="bg-bg-surface rounded-2xl border border-border-default overflow-hidden transition-colors">
              <div className="p-4 sm:p-6 border-b border-border-default flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-bg-secondary/60">
                <div>
                  <h3 className="text-base font-semibold text-text-primary">
                    Classificação Geral de Utilização
                  </h3>
                  <p className="text-xs text-text-secondary">
                    Ordenado pelo total de aulas reservadas
                  </p>
                </div>

                {/* SEARCH INPUT */}
                <div className="relative min-w-[240px]">
                  <label htmlFor="logs-ranking-search" className="sr-only">
                    Buscar professor no ranking
                  </label>
                  <Search className="w-4 h-4 text-text-secondary absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="logs-ranking-search"
                    type="text"
                    placeholder="Buscar professor..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full min-h-[44px] text-xs pl-9 pr-3 py-2 bg-bg-surface border border-border-default rounded-xl text-text-primary placeholder:text-text-muted focus:outline-none focus:border-border-focus"
                  />
                </div>
              </div>

              {filteredRanking.length === 0 ? (
                <div className="p-16 text-center">
                  <p className="text-sm font-medium text-text-secondary">
                    Nenhum professor encontrado para esta busca.
                  </p>
                </div>
              ) : (
                <>
                  {/* Desktop table */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-sm text-left">
                      <thead className="bg-bg-secondary text-text-secondary text-xs font-semibold uppercase tracking-wider border-b border-border-default">
                        <tr>
                          <th className="px-6 py-3.5 text-center w-20">Posição</th>
                          <th className="px-6 py-3.5">Professor</th>
                          <th className="px-6 py-3.5">Volume de Aulas</th>
                          <th className="px-6 py-3.5">Distribuição por Laboratório</th>
                          <th className="px-6 py-3.5 text-center">Salas c/ TV</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-default">
                        {filteredRanking.map((p) => {
                          const originalPos =
                            professorRanking.findIndex((x) => x.name === p.name) + 1;
                          const percentage = Math.round(
                            (p.totalHours / maxRankHours) * 100
                          );

                          return (
                            <tr
                              key={p.name}
                              className="hover:bg-bg-secondary/50 transition-colors"
                            >
                              <td className="px-6 py-4 text-center">
                                {originalPos <= 3 ? (
                                  <span className="inline-flex items-center justify-center px-2.5 py-1 rounded-lg bg-amber-100 dark:bg-amber-950/80 text-amber-900 dark:text-amber-200 font-bold text-xs border border-amber-300 dark:border-amber-700">
                                    {originalPos}º
                                  </span>
                                ) : (
                                  <span className="text-xs font-semibold text-text-secondary">
                                    #{originalPos}
                                  </span>
                                )}
                              </td>

                              <td className="px-6 py-4 max-w-[260px]">
                                <div className="flex items-center gap-3">
                                  <div className="w-8 h-8 rounded-lg bg-bg-secondary border border-border-default text-text-primary flex items-center justify-center font-bold text-xs shrink-0">
                                    {p.name.charAt(0).toUpperCase()}
                                  </div>
                                  <div className="flex-1 min-w-0">
                                    <span
                                      className="font-semibold text-text-primary block truncate"
                                      title={p.name}
                                    >
                                      {p.name}
                                    </span>
                                    <span className="text-xs text-text-muted font-medium">
                                      {p.totalReservations}{" "}
                                      {p.totalReservations === 1 ? "reserva" : "reservas"}
                                    </span>
                                  </div>
                                </div>
                              </td>

                              <td className="px-6 py-4 min-w-[180px]">
                                <div className="space-y-1.5">
                                  <div className="flex items-center justify-between text-xs">
                                    <span className="font-semibold text-text-primary">
                                      {p.totalHours}{" "}
                                      {p.totalHours === 1 ? "aula" : "aulas"}
                                    </span>
                                    <span className="text-text-secondary font-medium">
                                      {percentage}% do líder
                                    </span>
                                  </div>
                                  <div className="w-full bg-bg-secondary rounded-full h-2 overflow-hidden border border-border-default">
                                    <div
                                      className="bg-text-primary h-full rounded-full transition-all duration-500"
                                      style={{ width: `${percentage}%` }}
                                    />
                                  </div>
                                </div>
                              </td>

                              <td className="px-6 py-4">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {LABORATORIES.map((lab) => {
                                    const hours = p.labHours[lab.id] || 0;
                                    if (hours === 0) return null;
                                    const Icon = lab.icon;

                                    return (
                                      <span
                                        key={lab.id}
                                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold border ${lab.color.badge}`}
                                      >
                                        <Icon className="w-3 h-3" /> {lab.shortName}: {hours}
                                      </span>
                                    );
                                  })}
                                </div>
                              </td>

                              <td className="px-6 py-4 text-center">
                                {p.tvCount > 0 ? (
                                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-bg-secondary text-text-primary border border-border-default">
                                    <Tv className="w-3 h-3" /> {p.tvCount}x
                                  </span>
                                ) : (
                                  <span className="text-text-muted text-xs">—</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile cards (zero horizontal overflow) */}
                  <div className="md:hidden divide-y divide-border-default">
                    {filteredRanking.map((p) => {
                      const originalPos =
                        professorRanking.findIndex((x) => x.name === p.name) + 1;
                      const percentage = Math.round((p.totalHours / maxRankHours) * 100);

                      return (
                        <div key={`m-${p.name}`} className="p-4 space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-bg-secondary border border-border-default text-text-primary shrink-0">
                                #{originalPos}
                              </span>
                              <span className="text-sm font-semibold text-text-primary truncate">
                                {p.name}
                              </span>
                            </div>
                            <span className="text-xs font-bold text-text-primary shrink-0">
                              {p.totalHours} {p.totalHours === 1 ? "aula" : "aulas"}
                            </span>
                          </div>

                          <div className="w-full bg-bg-secondary rounded-full h-1.5 overflow-hidden border border-border-default">
                            <div
                              className="bg-text-primary h-full rounded-full"
                              style={{ width: `${percentage}%` }}
                            />
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            {LABORATORIES.map((lab) => {
                              const hours = p.labHours[lab.id] || 0;
                              if (hours === 0) return null;
                              return (
                                <span
                                  key={lab.id}
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border ${lab.color.badge}`}
                                >
                                  {lab.shortName}: {hours}
                                </span>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </section>
          </div>
        )}
      </div>
    </AppShell>
  );
}

"use client";

export const dynamic = "force-dynamic";

import { useAuth } from "@/contexts/AuthContext";
import { useRouter } from "next/navigation";
import { useEffect, useState, useMemo } from "react";
import { auth, db } from "@/lib/firebase";
import { blockWriteIfStaging } from "@/lib/staging-guard";
import { collection, query, onSnapshot, setDoc, updateDoc, doc, deleteDoc, writeBatch, serverTimestamp, addDoc } from "firebase/firestore";
import { 
  Users, 
  Plus, 
  Trash2, 
  Building2, 
  FileText, 
  CheckCircle2, 
  Sparkles, 
  SlidersHorizontal, 
  Save, 
  Check, 
  Monitor, 
  Wrench, 
  Bot, 
  Star, 
  UserCheck, 
  RotateCcw, 
  Edit3, 
  FlaskConical, 
  Mail,
  ShieldCheck,
  Salad,
  HardHat,
  RefreshCw,
} from "lucide-react";
import { Header } from "@/components/Header";
import { RoleBadge } from "@/components/RoleBadge";
import { generateUsernameFromName, normalizeForComparison } from "@/lib/username-utils";
import { isValidEmailFormat, normalizeEmail } from "@/lib/google-access-policy";

interface AllowedUser {
  id: string; // Slug / identificador na lista escolar
  name: string;
  role?: string;
  source?: string;
}

interface AllowedEmailException {
  id: string; // E-mail normalizado
  email: string;
  name: string;
  role: "professor" | "secretario" | "admin";
}

interface UserDoc {
  id: string; // The Firebase UID
  name: string;
  username?: string;
  email?: string;
  authProvider?: string;
  role: "professor" | "secretario" | "admin";
}

interface CustomQuotaDoc {
  id: string;
  professorName: string;
  weeklyQuota?: number;
  quotaPerLab?: {
    LabTec?: number;
    Manutec?: number;
    Robotica?: number;
    Biologia?: number;
    Nutricao?: number;
    SegurancaTrabalho?: number;
  };
  updatedAt?: unknown;
  updatedBy?: string;
}

interface ParsedBulkUser {
  username: string;
  name: string;
}

export default function AdminPage() {
  const { user, loading } = useAuth();
  const router = useRouter();

  const [allowedUsers, setAllowedUsers] = useState<AllowedUser[]>([]);
  const [allowedEmails, setAllowedEmails] = useState<AllowedEmailException[]>([]);
  const [registeredUsers, setRegisteredUsers] = useState<UserDoc[]>([]);

  const [activeTab, setActiveTab] = useState<"exception" | "bulk">("exception");

  // System Settings state (Weekly Quota & Per-Lab Quotas)
  const [weeklyQuotaInput, setWeeklyQuotaInput] = useState<number>(4);
  const [savedWeeklyQuota, setSavedWeeklyQuota] = useState<number>(4);
  const [usePerLabQuotaInput, setUsePerLabQuotaInput] = useState<boolean>(false);
  const [savedUsePerLabQuota, setSavedUsePerLabQuota] = useState<boolean>(false);
  const [labQuotasInput, setLabQuotasInput] = useState<{
    LabTec: number;
    Manutec: number;
    Robotica: number;
    Biologia: number;
    Nutricao: number;
    SegurancaTrabalho: number;
  }>({
    LabTec: 2,
    Manutec: 2,
    Robotica: 2,
    Biologia: 2,
    Nutricao: 2,
    SegurancaTrabalho: 2,
  });
  const [savedLabQuotas, setSavedLabQuotas] = useState<{
    LabTec: number;
    Manutec: number;
    Robotica: number;
    Biologia: number;
    Nutricao: number;
    SegurancaTrabalho: number;
  }>({
    LabTec: 2,
    Manutec: 2,
    Robotica: 2,
    Biologia: 2,
    Nutricao: 2,
    SegurancaTrabalho: 2,
  });
  const [hideWeekendsInput, setHideWeekendsInput] = useState<boolean>(false);
  const [savedHideWeekends, setSavedHideWeekends] = useState<boolean>(false);
  const [secretaryOverrideInput, setSecretaryOverrideInput] = useState<boolean>(true);
  const [savedSecretaryOverride, setSavedSecretaryOverride] = useState<boolean>(true);
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [settingsMsg, setSettingsMsg] = useState("");

  // Custom Per-Teacher Individual Quotas State
  const [customQuotasList, setCustomQuotasList] = useState<CustomQuotaDoc[]>([]);
  const [targetCustomProfName, setTargetCustomProfName] = useState("");
  const [customWeeklyQuotaInput, setCustomWeeklyQuotaInput] = useState<number>(4);
  const [customLabQuotasInput, setCustomLabQuotasInput] = useState<{
    LabTec: number;
    Manutec: number;
    Robotica: number;
    Biologia: number;
    Nutricao: number;
    SegurancaTrabalho: number;
  }>({
    LabTec: 2,
    Manutec: 2,
    Robotica: 2,
    Biologia: 2,
    Nutricao: 2,
    SegurancaTrabalho: 2,
  });
  const [isSavingCustomQuota, setIsSavingCustomQuota] = useState(false);
  const [customQuotaMsg, setCustomQuotaMsg] = useState("");

  const isSettingsDirty = useMemo(() => {
    if (usePerLabQuotaInput !== savedUsePerLabQuota) return true;
    if (usePerLabQuotaInput) {
      if (
        labQuotasInput.LabTec !== savedLabQuotas.LabTec ||
        labQuotasInput.Manutec !== savedLabQuotas.Manutec ||
        labQuotasInput.Robotica !== savedLabQuotas.Robotica ||
        labQuotasInput.Biologia !== savedLabQuotas.Biologia ||
        labQuotasInput.Nutricao !== savedLabQuotas.Nutricao ||
        labQuotasInput.SegurancaTrabalho !== savedLabQuotas.SegurancaTrabalho
      ) return true;
    } else {
      if (weeklyQuotaInput !== savedWeeklyQuota) return true;
    }
    if (hideWeekendsInput !== savedHideWeekends) return true;
    if (secretaryOverrideInput !== savedSecretaryOverride) return true;
    return false;
  }, [
    usePerLabQuotaInput,
    savedUsePerLabQuota,
    labQuotasInput,
    savedLabQuotas,
    weeklyQuotaInput,
    savedWeeklyQuota,
    hideWeekendsInput,
    savedHideWeekends,
    secretaryOverrideInput,
    savedSecretaryOverride,
  ]);

  // Exception e-mail form states (outside @enova.educacao.ba.gov.br)
  const [newExceptionEmail, setNewExceptionEmail] = useState("");
  const [newExceptionName, setNewExceptionName] = useState("");
  const [newExceptionRole, setNewExceptionRole] = useState<"professor" | "secretario" | "admin">("professor");

  // Bulk school roster form states
  const [bulkText, setBulkText] = useState("");
  const [bulkRole, setBulkRole] = useState<"professor" | "secretario">("professor");
  const [isImporting, setIsImporting] = useState(false);

  // Active users management UI states
  const [userSearch, setUserSearch] = useState("");
  const [allowedSearch, setAllowedSearch] = useState("");
  const [updatingRoleUid, setUpdatingRoleUid] = useState<string | null>(null);

  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");

  // SIGEduc auto-sync state
  const [isSyncingSigeduc, setIsSyncingSigeduc] = useState(false);
  const [sigeducLastSyncAt, setSigeducLastSyncAt] = useState<string | null>(null);
  const [sigeducSyncMsg, setSigeducSyncMsg] = useState("");
  const [sigeducSyncError, setSigeducSyncError] = useState("");
  const [sigeducCreatedPreview, setSigeducCreatedPreview] = useState<
    { username: string; name: string; role: string }[]
  >([]);

  useEffect(() => {
    if (!loading) {
      if (!user) router.push("/");
      else if (user.role !== "admin") router.push("/dashboard");
    }
  }, [user, loading, router]);

  useEffect(() => {
    if (!user || user.role !== "admin") return;

    // Listen to settings/general
    const unsubSettings = onSnapshot(doc(db, "settings", "general"), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        if (typeof data.weeklyQuota === "number") {
          setWeeklyQuotaInput(data.weeklyQuota);
          setSavedWeeklyQuota(data.weeklyQuota);
        }
        if (typeof data.usePerLabQuota === "boolean") {
          setUsePerLabQuotaInput(data.usePerLabQuota);
          setSavedUsePerLabQuota(data.usePerLabQuota);
        }
        if (data.quotaPerLab && typeof data.quotaPerLab === "object") {
          const qLabTec = Number(data.quotaPerLab.LabTec) || 2;
          const qManutec = Number(data.quotaPerLab.Manutec) || 2;
          const qRobotica = Number(data.quotaPerLab.Robotica) || 2;
          const qBiologia = Number(data.quotaPerLab.Biologia) || 2;
          const qNutricao = Number(data.quotaPerLab.Nutricao) || 2;
          const qSegurancaTrabalho = Number(data.quotaPerLab.SegurancaTrabalho) || 2;
          const parsedQuotas = {
            LabTec: qLabTec,
            Manutec: qManutec,
            Robotica: qRobotica,
            Biologia: qBiologia,
            Nutricao: qNutricao,
            SegurancaTrabalho: qSegurancaTrabalho,
          };
          setLabQuotasInput(parsedQuotas);
          setSavedLabQuotas(parsedQuotas);
        }
        if (typeof data.hideWeekends === "boolean") {
          setHideWeekendsInput(data.hideWeekends);
          setSavedHideWeekends(data.hideWeekends);
        }
        if (typeof data.secretaryQuotaOverride === "boolean") {
          setSecretaryOverrideInput(data.secretaryQuotaOverride);
          setSavedSecretaryOverride(data.secretaryQuotaOverride);
        }
      }
    });

    // Listen to allowed_users (SIGEduc / school roster waiting for Google link)
    const unsubAllowed = onSnapshot(collection(db, "allowed_users"), (snapshot) => {
      const data: AllowedUser[] = [];
      snapshot.forEach((docSnap) => {
        const val = docSnap.data();
        data.push({
          id: docSnap.id,
          name: val.name || "",
          role: val.role,
          source: typeof val.source === "string" ? val.source : undefined,
        });
      });
      data.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
      setAllowedUsers(data);
    });

    // Listen to allowed_emails (external Gmail/email exceptions)
    const unsubAllowedEmails = onSnapshot(collection(db, "allowed_emails"), (snapshot) => {
      const data: AllowedEmailException[] = [];
      snapshot.forEach((docSnap) => {
        const val = docSnap.data();
        const roleVal =
          val.role === "admin" || val.role === "secretario" ? val.role : "professor";
        data.push({
          id: docSnap.id,
          email: typeof val.email === "string" ? val.email : docSnap.id,
          name: typeof val.name === "string" ? val.name : docSnap.id,
          role: roleVal,
        });
      });
      data.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
      setAllowedEmails(data);
    });

    // Listen to ALL registered users (professores, secretarios and admins)
    const unsubRegistered = onSnapshot(query(collection(db, "users")), (snapshot) => {
      const data: UserDoc[] = [];
      snapshot.forEach((docSnap) => {
        const val = docSnap.data();
        const roleVal =
          val.role === "admin" || val.role === "secretario" ? val.role : "professor";
        data.push({
          id: docSnap.id,
          name: val.name || "",
          username: typeof val.username === "string" ? val.username : undefined,
          email: typeof val.email === "string" ? val.email : undefined,
          authProvider: typeof val.authProvider === "string" ? val.authProvider : undefined,
          role: roleVal,
        });
      });
      data.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
      setRegisteredUsers(data);
    });

    // Listen to SIGEduc sync metadata
    const unsubSigeducSync = onSnapshot(doc(db, "settings", "sigeduc_sync"), (docSnap) => {
      if (docSnap.exists()) {
        const val = docSnap.data();
        if (val.lastSyncAt && typeof val.lastSyncAt.toDate === "function") {
          setSigeducLastSyncAt(
            new Intl.DateTimeFormat("pt-BR", {
              dateStyle: "short",
              timeStyle: "short",
            }).format(val.lastSyncAt.toDate())
          );
        }
      }
    });

    // Listen to custom_quotas collection
    const unsubCustomQuotas = onSnapshot(collection(db, "custom_quotas"), (snapshot) => {
      const list: CustomQuotaDoc[] = [];
      snapshot.forEach((docSnap) => {
        const val = docSnap.data();
        list.push({
          id: docSnap.id,
          professorName: val.professorName || docSnap.id,
          weeklyQuota: typeof val.weeklyQuota === "number" ? val.weeklyQuota : undefined,
          quotaPerLab: val.quotaPerLab && typeof val.quotaPerLab === "object" ? val.quotaPerLab : undefined,
          updatedAt: val.updatedAt,
          updatedBy: val.updatedBy,
        });
      });
      setCustomQuotasList(list);
    });

    return () => {
      unsubSettings();
      unsubAllowed();
      unsubAllowedEmails();
      unsubRegistered();
      unsubSigeducSync();
      unsubCustomQuotas();
    };
  }, [user]);
  const allProfessorsList = useMemo(() => {
    const combined = new Map<string, string>();
    allowedUsers.forEach(u => combined.set(u.name.toLowerCase().trim(), u.name.trim()));
    registeredUsers.forEach(u => combined.set(u.name.toLowerCase().trim(), u.name.trim()));
    return Array.from(combined.values()).sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [allowedUsers, registeredUsers]);

  const existingCustomQuotaForSelected = useMemo(() => {
    if (!targetCustomProfName.trim()) return null;
    const targetLower = targetCustomProfName.trim().toLowerCase();
    return customQuotasList.find(c => c.professorName.toLowerCase() === targetLower || c.id === targetLower) || null;
  }, [targetCustomProfName, customQuotasList]);

  // When a professor is selected for custom quota, load their current values into form
  const handleSelectProfForCustomQuota = (profName: string) => {
    const existing = customQuotasList.find(c => c.professorName.toLowerCase() === profName.toLowerCase() || c.id === profName.toLowerCase());
    setTargetCustomProfName(profName);
    if (existing) {
      if (typeof existing.weeklyQuota === "number") setCustomWeeklyQuotaInput(existing.weeklyQuota);
      if (existing.quotaPerLab) {
        setCustomLabQuotasInput({
          LabTec: Number(existing.quotaPerLab.LabTec) || 2,
          Manutec: Number(existing.quotaPerLab.Manutec) || 2,
          Robotica: Number(existing.quotaPerLab.Robotica) || 2,
          Biologia: Number(existing.quotaPerLab.Biologia) || 2,
          Nutricao: Number(existing.quotaPerLab.Nutricao) || 2,
          SegurancaTrabalho: Number(existing.quotaPerLab.SegurancaTrabalho) || 2,
        });
      }
    } else {
      setCustomWeeklyQuotaInput(weeklyQuotaInput);
      setCustomLabQuotasInput(labQuotasInput);
    }
  };

  const handleSaveCustomQuota = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (blockWriteIfStaging(setError)) return;
    const profNameClean = targetCustomProfName.trim();
    if (!profNameClean) {
      setError("Por favor, selecione ou informe o nome do professor.");
      return;
    }
    const docId = profNameClean.toLowerCase();

    setIsSavingCustomQuota(true);
    setCustomQuotaMsg("");
    setError("");

    try {
      await setDoc(doc(db, "custom_quotas", docId), {
        professorName: profNameClean,
        weeklyQuota: Number(customWeeklyQuotaInput),
        quotaPerLab: {
          LabTec: Number(customLabQuotasInput.LabTec),
          Manutec: Number(customLabQuotasInput.Manutec),
          Robotica: Number(customLabQuotasInput.Robotica),
          Biologia: Number(customLabQuotasInput.Biologia),
          Nutricao: Number(customLabQuotasInput.Nutricao),
          SegurancaTrabalho: Number(customLabQuotasInput.SegurancaTrabalho),
        },
        updatedAt: serverTimestamp(),
        updatedBy: user?.name || "Coordenador",
      });

      if (user) {
        const detailsStr = usePerLabQuotaInput
          ? `(LabTec: ${customLabQuotasInput.LabTec}, Manutec: ${customLabQuotasInput.Manutec}, Robótica: ${customLabQuotasInput.Robotica}, Biologia: ${customLabQuotasInput.Biologia}, Nutrição: ${customLabQuotasInput.Nutricao}, Segurança: ${customLabQuotasInput.SegurancaTrabalho})`
          : `(${customWeeklyQuotaInput} aulas/sem)`;

        await addDoc(collection(db, "logs"), {
          professorId: user.uid,
          professorName: user.name,
          action: "custom_quota_update",
          performedBy: { uid: user.uid, name: user.name, role: user.role },
          details: `definiu cota personalizada para o Prof. ${profNameClean} ${detailsStr}`,
          timestamp: serverTimestamp(),
        });
      }

      setCustomQuotaMsg(`Cota personalizada salva com sucesso para ${profNameClean}!`);
      setTimeout(() => setCustomQuotaMsg(""), 4000);
    } catch {
      setError("Erro ao salvar cota personalizada no banco de dados.");
    } finally {
      setIsSavingCustomQuota(false);
    }
  };

  const handleRemoveCustomQuota = async (docId: string, profName: string) => {
    if (blockWriteIfStaging(setError)) return;
    if (!confirm(`Tem certeza que deseja restaurar a cota de ${profName} para o padrão do sistema?`)) return;
    setError("");
    try {
      await deleteDoc(doc(db, "custom_quotas", docId));
      if (user) {
        await addDoc(collection(db, "logs"), {
          professorId: user.uid,
          professorName: user.name,
          action: "custom_quota_remove",
          performedBy: { uid: user.uid, name: user.name, role: user.role },
          details: `restaurou a cota do Prof. ${profName} para o padrão do sistema`,
          timestamp: serverTimestamp(),
        });
      }
      if (targetCustomProfName.trim().toLowerCase() === docId || targetCustomProfName.trim() === profName) {
        setTargetCustomProfName("");
      }
      setCustomQuotaMsg(`Cota de ${profName} restaurada para o padrão!`);
      setTimeout(() => setCustomQuotaMsg(""), 4000);
    } catch {
      setError("Erro ao remover cota personalizada.");
    }
  };

  // Handler to update global system settings
  const handleSaveSettings = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (blockWriteIfStaging(setError)) return;
    if (!usePerLabQuotaInput && weeklyQuotaInput < 1) {
      setError("A cota semanal global deve ser de pelo menos 1 aula.");
      return;
    }
    if (usePerLabQuotaInput) {
      if (
        labQuotasInput.LabTec < 1 ||
        labQuotasInput.Manutec < 1 ||
        labQuotasInput.Robotica < 1 ||
        labQuotasInput.Biologia < 1 ||
        labQuotasInput.Nutricao < 1 ||
        labQuotasInput.SegurancaTrabalho < 1
      ) {
        setError("A cota de cada laboratório deve ser de pelo menos 1 aula.");
        return;
      }
    }
    setIsSavingSettings(true);
    setSettingsMsg("");
    setError("");
    try {
      await setDoc(doc(db, "settings", "general"), {
        weeklyQuota: Number(weeklyQuotaInput),
        usePerLabQuota: usePerLabQuotaInput,
        quotaPerLab: {
          LabTec: Number(labQuotasInput.LabTec),
          Manutec: Number(labQuotasInput.Manutec),
          Robotica: Number(labQuotasInput.Robotica),
          Biologia: Number(labQuotasInput.Biologia),
          Nutricao: Number(labQuotasInput.Nutricao),
          SegurancaTrabalho: Number(labQuotasInput.SegurancaTrabalho),
        },
        hideWeekends: hideWeekendsInput,
        secretaryQuotaOverride: secretaryOverrideInput,
        updatedAt: serverTimestamp(),
        updatedBy: user?.name || "Coordenador",
      }, { merge: true });

      if (user) {
        const quotaSummary = usePerLabQuotaInput
          ? `Cotas Isoladas por Lab (LabTec: ${labQuotasInput.LabTec}, Manutec: ${labQuotasInput.Manutec}, Robótica: ${labQuotasInput.Robotica}, Biologia: ${labQuotasInput.Biologia}, Nutrição: ${labQuotasInput.Nutricao}, Segurança: ${labQuotasInput.SegurancaTrabalho})`
          : `Cota Global: ${weeklyQuotaInput} aulas`;

        await addDoc(collection(db, "logs"), {
          professorId: user.uid,
          professorName: user.name,
          action: "settings_update",
          performedBy: {
            uid: user.uid,
            name: user.name,
            role: user.role,
          },
          details: `alterou as configurações do sistema (${quotaSummary}, Ocultar Fins de Semana: ${hideWeekendsInput ? "Sim" : "Não"})`,
          changes: {
            weeklyQuota: Number(weeklyQuotaInput),
            usePerLabQuota: usePerLabQuotaInput,
            quotaPerLab: labQuotasInput,
            hideWeekends: hideWeekendsInput,
            secretaryQuotaOverride: secretaryOverrideInput,
          },
          timestamp: serverTimestamp(),
        });
      }

      setSettingsMsg(`Configurações salvas com sucesso!`);
      setTimeout(() => setSettingsMsg(""), 4000);
    } catch {
      setError("Erro ao salvar configuração de cota no banco de dados.");
    } finally {
      setIsSavingSettings(false);
    }
  };

  // Helper to extract teacher names from text/PDF report
  const parsedBulkUsers = useMemo<ParsedBulkUser[]>(() => {
    if (!bulkText.trim()) return [];

    const existingSet = new Set<string>(allowedUsers.map(u => u.id.toLowerCase()));
    registeredUsers.forEach(u => {
      if (u.username) existingSet.add(u.username.toLowerCase());
    });
    const existingNames = new Set<string>([
      ...allowedUsers.map(u => normalizeForComparison(u.name)),
      ...registeredUsers.map(u => normalizeForComparison(u.name)),
    ]);
    const lines = bulkText.split("\n");
    const results: ParsedBulkUser[] = [];
    const seenNames = new Set<string>();

    const ignoreKeywords = [
      "componente curricular", "relatório de carga", "secretaria da educação",
      "sistema integrado", "total de cada ch", "alocações inativas", "total de vínculos",
      "nte 21", "cruz das almas", "centro territorial", "legenda", "sigeduc",
      "ch", "chs", "cha", "total ch", "exibindo detalhamento"
    ];

    for (const rawLine of lines) {
      let line = rawLine.trim();
      if (!line) continue;

      const lower = line.toLowerCase();
      if (ignoreKeywords.some(kw => lower.includes(kw))) continue;

      // Remove leading registration numbers (e.g., 85200201/1 or 92175094/99)
      line = line.replace(/^\d+(\/\d+)?\s*/, '').trim();

      // If line is numeric or too short, skip
      if (/^\d+$/.test(line) || line.length < 3) continue;

      // If line contains colon or headers, skip
      if (line.includes(":") || line.includes("Emitido") || line.includes("Página")) continue;

      // Check if it resembles a real person's name (at least 2 words, mostly letters)
      const words = line.split(/\s+/).filter(w => w.length > 1);
      if (words.length < 2) continue;

      // Ensure it contains reasonable characters
      if (!/^[a-zA-ZÀ-ÿ\s\.\-']+$/.test(line)) continue;

      // Normalize name casing (Capitalize Each Word)
      const formattedName = line
        .toLowerCase()
        .split(" ")
        .filter(w => w.length > 0)
        .map((w) => {
          if (['de', 'da', 'do', 'dos', 'das', 'e'].includes(w)) return w;
          return w.charAt(0).toUpperCase() + w.slice(1);
        })
        .join(" ");

      const normFormatted = normalizeForComparison(formattedName);
      if (seenNames.has(normFormatted) || existingNames.has(normFormatted)) continue;
      seenNames.add(normFormatted);

      const generatedUsername = generateUsernameFromName(formattedName, existingSet);
      results.push({
        username: generatedUsername,
        name: formattedName
      });
    }

    return results;
  }, [bulkText, allowedUsers, registeredUsers]);

  const handleManualSigeducSync = async () => {
    if (blockWriteIfStaging(setSigeducSyncError)) return;
    setIsSyncingSigeduc(true);
    setSigeducSyncMsg("");
    setSigeducSyncError("");
    setSigeducCreatedPreview([]);

    try {
      const currentUser = auth.currentUser;
      if (!currentUser) {
        throw new Error("Sessão expirada. Entre novamente.");
      }
      const token = await currentUser.getIdToken();
      const response = await fetch("/api/admin/sync-sigeduc", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error || "Não foi possível sincronizar com o SIGEduc.");
      }

      const createdCount = Array.isArray(data.createdUsers) ? data.createdUsers.length : 0;
      setSigeducCreatedPreview(Array.isArray(data.createdUsers) ? data.createdUsers : []);
      if (createdCount > 0) {
        setSigeducSyncMsg(
          `Sincronização concluída! ${createdCount} ${createdCount === 1 ? "novo servidor adicionado" : "novos servidores adicionados"} à lista escolar para vínculo automático com o Google (${data.totalFromSigeduc} servidores verificados no SIGEduc).`
        );
      } else {
        setSigeducSyncMsg(
          `Tudo atualizado! Nenhum servidor novo pendente (${data.totalFromSigeduc} servidores verificados no SIGEduc).`
        );
      }
    } catch (err: unknown) {
      setSigeducSyncError(
        err instanceof Error ? err.message : "Erro ao sincronizar com o SIGEduc."
      );
    } finally {
      setIsSyncingSigeduc(false);
    }
  };

  const handleAddExceptionEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (blockWriteIfStaging(setError)) return;
    setError("");
    setMsg("");

    const emailClean = normalizeEmail(newExceptionEmail);
    const nameClean = newExceptionName.trim();

    if (!isValidEmailFormat(emailClean) || !nameClean) {
      setError("Informe um e-mail Google válido e o nome completo na escola.");
      return;
    }

    try {
      await setDoc(doc(db, "allowed_emails", emailClean), {
        email: emailClean,
        name: nameClean,
        role: newExceptionRole,
        createdAt: serverTimestamp(),
        createdBy: user?.name || "Coordenador",
      });

      if (user) {
        await addDoc(collection(db, "logs"), {
          professorId: user.uid,
          professorName: user.name,
          action: "exception_email_create",
          performedBy: { uid: user.uid, name: user.name, role: user.role },
          details: `liberou o e-mail de exceção '${emailClean}' para ${nameClean} (${newExceptionRole})`,
          timestamp: serverTimestamp(),
        });
      }

      const roleLabel =
        newExceptionRole === "admin"
          ? "Coordenação"
          : newExceptionRole === "secretario"
            ? "Secretário(a)"
            : "Professor(a)";
      setMsg(
        `E-mail ${emailClean} liberado com sucesso para ${nameClean} (${roleLabel}) acessar via Google!`
      );
      setNewExceptionEmail("");
      setNewExceptionName("");
      setNewExceptionRole("professor");
    } catch {
      setError("Erro ao salvar exceção de e-mail.");
    }
  };

  const handleRevokeExceptionEmail = async (emailId: string) => {
    if (blockWriteIfStaging(setError)) return;
    if (!confirm(`Revogar a liberação de exceção do e-mail "${emailId}"?`)) return;
    setError("");
    setMsg("");
    try {
      await deleteDoc(doc(db, "allowed_emails", emailId));
      if (user) {
        await addDoc(collection(db, "logs"), {
          professorId: user.uid,
          professorName: user.name,
          action: "exception_email_revoke",
          performedBy: { uid: user.uid, name: user.name, role: user.role },
          details: `revogou a exceção de acesso do e-mail '${emailId}'`,
          timestamp: serverTimestamp(),
        });
      }
      setMsg(`Exceção do e-mail ${emailId} revogada.`);
    } catch {
      setError("Erro ao revogar exceção de e-mail.");
    }
  };

  const handleBulkImport = async () => {
    if (blockWriteIfStaging(setError)) return;
    if (parsedBulkUsers.length === 0) return;
    setError("");
    setMsg("");
    setIsImporting(true);

    try {
      const batch = writeBatch(db);
      for (const u of parsedBulkUsers) {
        const docRef = doc(db, "allowed_users", u.username);
        batch.set(docRef, {
          name: u.name,
          role: bulkRole,
          source: "manual_import",
          createdAt: serverTimestamp(),
        });
      }

      await batch.commit();
      if (user) {
        await addDoc(collection(db, "logs"), {
          professorId: user.uid,
          professorName: user.name,
          action: "user_authorization_bulk",
          performedBy: { uid: user.uid, name: user.name, role: user.role },
          details: `importou em lote ${parsedBulkUsers.length} nomes na lista escolar`,
          timestamp: serverTimestamp(),
        });
      }
      const roleLabel = bulkRole === "secretario" ? "Secretário(a)s" : "Professor(a)es";
      setMsg(
        `Sucesso! ${parsedBulkUsers.length} ${roleLabel} adicionados à lista escolar para vínculo automático via Google @enova.`
      );
      setBulkText("");
    } catch {
      setError("Erro ao importar em lote no banco de dados.");
    } finally {
      setIsImporting(false);
    }
  };

  const handleRevokeAllowed = async (id: string) => {
    if (blockWriteIfStaging(setError)) return;
    try {
      await deleteDoc(doc(db, "allowed_users", id));
      if (user) {
        await addDoc(collection(db, "logs"), {
          professorId: user.uid,
          professorName: user.name,
          action: "user_authorization_revoke",
          performedBy: { uid: user.uid, name: user.name, role: user.role },
          details: `removeu '${id}' da lista escolar pendente`,
          timestamp: serverTimestamp(),
        });
      }
    } catch {}
  };

  const handleUpdateUserRole = async (
    target: UserDoc,
    nextRole: "professor" | "secretario" | "admin"
  ) => {
    if (blockWriteIfStaging(setError)) return;
    if (target.role === nextRole) return;
    if (target.id === user?.uid && nextRole !== "admin") {
      setError("Você não pode remover seu próprio perfil de Coordenador por aqui.");
      return;
    }

    setUpdatingRoleUid(target.id);
    setError("");
    try {
      await updateDoc(doc(db, "users", target.id), {
        role: nextRole,
      });
      if (user) {
        await addDoc(collection(db, "logs"), {
          professorId: user.uid,
          professorName: user.name,
          action: "user_role_update",
          performedBy: { uid: user.uid, name: user.name, role: user.role },
          details: `alterou o perfil de ${target.name} para '${nextRole}'`,
          timestamp: serverTimestamp(),
        });
      }
    } catch {
      setError(`Não foi possível atualizar o perfil de ${target.name}.`);
    } finally {
      setUpdatingRoleUid(null);
    }
  };

  const handleDeleteUser = async (target: UserDoc) => {
    if (blockWriteIfStaging(setError)) return;
    if (target.id === user?.uid) {
      setError("Você não pode excluir seu próprio usuário ativo.");
      return;
    }
    if (
      !confirm(
        `Atenção: deseja remover o vínculo ativo de "${target.name}"? Ao entrar novamente com @enova ou exceção liberada, ele poderá refazer o primeiro vínculo.`
      )
    )
      return;
    try {
      await deleteDoc(doc(db, "users", target.id));
      if (user) {
        await addDoc(collection(db, "logs"), {
          professorId: user.uid,
          professorName: user.name,
          action: "user_delete",
          performedBy: { uid: user.uid, name: user.name, role: user.role },
          details: `excluiu o cadastro ativo de ${target.name} (${target.id})`,
          timestamp: serverTimestamp(),
        });
      }
    } catch {}
  };

  const filteredAllowedUsers = useMemo(() => {
    const q = allowedSearch.trim().toLowerCase();
    if (!q) return allowedUsers;
    return allowedUsers.filter(
      (u) => u.name.toLowerCase().includes(q) || u.id.toLowerCase().includes(q)
    );
  }, [allowedUsers, allowedSearch]);

  const filteredRegisteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return registeredUsers;
    return registeredUsers.filter(
      (u) =>
        u.name.toLowerCase().includes(q) ||
        (u.email ?? "").toLowerCase().includes(q)
    );
  }, [registeredUsers, userSearch]);

  if (loading || !user || user.role !== 'admin') return null;

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950 pb-20 transition-colors">
      <Header
        currentRoute="/admin"
        title="Painel do Coordenador"
        subtitle="Gestão & Regras"
        user={user}
        showBack
        backHref="/dashboard"
      />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 space-y-8">
        
        {/* GLOBAL SYSTEM SETTINGS CARD */}
        <section className="bg-white dark:bg-gray-900 rounded-3xl shadow-sm border border-gray-200/80 dark:border-gray-800 overflow-hidden transition-colors">
          <div className="bg-gradient-to-r from-amber-500/10 via-amber-500/5 to-transparent dark:from-amber-950/40 dark:via-amber-950/20 dark:to-transparent p-6 sm:p-8 border-b border-gray-100 dark:border-gray-800">
            <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-6">
              <div className="space-y-3 max-w-2xl flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-100 dark:bg-amber-950/90 text-amber-900 dark:text-amber-300 border border-amber-200 dark:border-amber-700">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" /> Configuração Geral do Sistema
                  </span>
                  <span className="text-xs text-gray-600 dark:text-gray-300 font-medium">
                    Ativo agora:{" "}
                    <strong className="text-gray-900 dark:text-white font-bold">
                      {savedUsePerLabQuota
                        ? `Cotas Isoladas (LabTec: ${savedLabQuotas.LabTec}, Manutec: ${savedLabQuotas.Manutec}, Robótica: ${savedLabQuotas.Robotica}, Biologia: ${savedLabQuotas.Biologia}, Nutrição: ${savedLabQuotas.Nutricao}, Segurança: ${savedLabQuotas.SegurancaTrabalho} aulas/sem)`
                        : `${savedWeeklyQuota} aulas/semana (Global)`}
                    </strong>
                  </span>
                </div>
                <h2 className="text-lg font-bold text-gray-900 dark:text-white tracking-tight">
                  Limite e Regras de Agendamento por Professor
                </h2>
                <p className="text-sm text-gray-600 dark:text-gray-300 leading-relaxed">
                  Controle a quantidade máxima de aulas que cada professor poderá reservar semanalmente (de segunda a domingo). Ao salvar, as alterações são aplicadas instantaneamente em tempo real para todos os professores e secretaria.
                </p>

                {/* OPTION 1: PER-LAB QUOTA TOGGLE */}
                <div className="border-t border-gray-100 dark:border-gray-800 pt-4 mt-4 space-y-2">
                  <h3 className="text-sm font-bold text-gray-900 dark:text-white">
                    Modo de Contabilização das Cotas
                  </h3>
                  <label className="flex items-center gap-2.5 text-xs font-bold text-gray-700 dark:text-gray-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={usePerLabQuotaInput}
                      onChange={(e) => setUsePerLabQuotaInput(e.target.checked)}
                      className="w-4 h-4 text-amber-600 rounded focus:ring-amber-500 border-gray-300 dark:border-gray-600 cursor-pointer"
                    />
                    <span>Ativar cotas semanais isoladas por laboratório</span>
                  </label>
                  <p className="text-[11px] text-gray-500 dark:text-gray-400 leading-relaxed">
                    {usePerLabQuotaInput
                      ? "✅ Cotas Isoladas Ativas: Cada laboratório possui um limite semanal próprio. Agendar uma aula no LabTec consumirá apenas a cota do LabTec, sem diminuir o saldo do Manutec ou da Robótica."
                      : "ℹ️ Cota Global Unificada: A cota semanal é compartilhada entre todos os laboratórios somados."}
                  </p>
                </div>

                {/* OPTION 2: CALENDAR WEEKENDS */}
                <div className="border-t border-gray-100 dark:border-gray-800 pt-4 mt-4 space-y-2">
                  <h3 className="text-sm font-bold text-gray-900 dark:text-white">
                    Visualização do Calendário
                  </h3>
                  <label className="flex items-center gap-2.5 text-xs font-bold text-gray-700 dark:text-gray-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hideWeekendsInput}
                      onChange={(e) => setHideWeekendsInput(e.target.checked)}
                      className="w-4 h-4 text-amber-600 rounded focus:ring-amber-500 border-gray-300 dark:border-gray-600 cursor-pointer"
                    />
                    <span>Ocultar sábados e domingos das visualizações</span>
                  </label>
                  <p className="text-[11px] text-gray-500 dark:text-gray-400">
                    Ao marcar esta opção, os sábados e domingos serão removidos das grades do calendário mensal (no painel do professor e no painel público), otimizando o espaço da tela em dispositivos móveis.
                  </p>
                </div>

                {/* OPTION 3: SECRETARY OVERRIDE */}
                <div className="border-t border-gray-100 dark:border-gray-800 pt-4 mt-4 space-y-2">
                  <h3 className="text-sm font-bold text-gray-900 dark:text-white">
                    Autorização da Secretaria
                  </h3>
                  <label className="flex items-center gap-2.5 text-xs font-bold text-gray-700 dark:text-gray-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={secretaryOverrideInput}
                      onChange={(e) => setSecretaryOverrideInput(e.target.checked)}
                      className="w-4 h-4 text-amber-600 rounded focus:ring-amber-500 border-gray-300 dark:border-gray-600 cursor-pointer"
                    />
                    <span>Permitir que a secretaria ultrapasse a cota dos professores</span>
                  </label>
                  <p className="text-[11px] text-gray-500 dark:text-gray-400">
                    Ao ativar, a secretaria poderá liberar reservas acima do limite semanal de qualquer professor usando a opção &quot;Autorização Especial da Secretaria&quot;. Ao desativar, o limite da cota será obrigatório também para a secretaria.
                  </p>
                </div>
              </div>

              {/* QUOTA CONTROLLER CONTAINER */}
              <div className="bg-white dark:bg-gray-800 p-5 sm:p-6 rounded-2xl border border-gray-200 dark:border-gray-700 shadow-sm flex flex-col gap-5 min-w-[300px] lg:max-w-[380px] w-full">
                
                {/* 1. SE COTA ISOLADA POR LAB ESTIVER ATIVA */}
                {usePerLabQuotaInput ? (
                  <div className="space-y-4">
                    <div className="border-b border-gray-100 dark:border-gray-700 pb-2">
                      <span className="text-xs font-bold text-amber-600 dark:text-amber-400 uppercase tracking-wider block">
                        Cotas Isoladas por Laboratório
                      </span>
                      <p className="text-[11px] text-gray-500 dark:text-gray-400">
                        Defina o limite semanal individual para cada espaço:
                      </p>
                    </div>

                    {/* LABTEC INPUT */}
                    <div className="p-3 rounded-xl bg-blue-50/60 dark:bg-blue-950/30 border border-blue-100 dark:border-blue-900/50 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-blue-950 dark:text-blue-200 flex items-center gap-1.5">
                          <Monitor className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" /> LabTec
                        </span>
                        <span className="text-xs font-black text-blue-600 dark:text-blue-400">
                          {labQuotasInput.LabTec} {labQuotasInput.LabTec === 1 ? "aula" : "aulas"}/sem
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setLabQuotasInput(prev => ({ ...prev, LabTec: Math.max(1, prev.LabTec - 1) }))}
                            className="w-7 h-7 rounded-lg bg-white dark:bg-gray-800 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 font-bold text-sm flex items-center justify-center hover:bg-blue-100 dark:hover:bg-blue-900/50 transition-colors"
                          >
                            -
                          </button>
                          <span className="w-7 text-center font-bold text-sm text-gray-900 dark:text-white">
                            {labQuotasInput.LabTec}
                          </span>
                          <button
                            type="button"
                            onClick={() => setLabQuotasInput(prev => ({ ...prev, LabTec: Math.min(20, prev.LabTec + 1) }))}
                            className="w-7 h-7 rounded-lg bg-white dark:bg-gray-800 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 font-bold text-sm flex items-center justify-center hover:bg-blue-100 dark:hover:bg-blue-900/50 transition-colors"
                          >
                            +
                          </button>
                        </div>
                        <div className="flex items-center gap-1">
                          {[1, 2, 3, 4].map(n => (
                            <button
                              key={n}
                              type="button"
                              onClick={() => setLabQuotasInput(prev => ({ ...prev, LabTec: n }))}
                              className={`px-1.5 py-0.5 text-[10px] font-bold rounded ${
                                labQuotasInput.LabTec === n
                                  ? "bg-blue-600 text-white"
                                  : "bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-700 hover:bg-blue-50"
                              }`}
                            >
                              {n}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* MANUTEC INPUT */}
                    <div className="p-3 rounded-xl bg-amber-50/60 dark:bg-amber-950/30 border border-amber-100 dark:border-amber-900/50 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-amber-950 dark:text-amber-200 flex items-center gap-1.5">
                          <Wrench className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" /> Manutec
                        </span>
                        <span className="text-xs font-black text-amber-600 dark:text-amber-400">
                          {labQuotasInput.Manutec} {labQuotasInput.Manutec === 1 ? "aula" : "aulas"}/sem
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setLabQuotasInput(prev => ({ ...prev, Manutec: Math.max(1, prev.Manutec - 1) }))}
                            className="w-7 h-7 rounded-lg bg-white dark:bg-gray-800 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 font-bold text-sm flex items-center justify-center hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-colors"
                          >
                            -
                          </button>
                          <span className="w-7 text-center font-bold text-sm text-gray-900 dark:text-white">
                            {labQuotasInput.Manutec}
                          </span>
                          <button
                            type="button"
                            onClick={() => setLabQuotasInput(prev => ({ ...prev, Manutec: Math.min(20, prev.Manutec + 1) }))}
                            className="w-7 h-7 rounded-lg bg-white dark:bg-gray-800 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 font-bold text-sm flex items-center justify-center hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-colors"
                          >
                            +
                          </button>
                        </div>
                        <div className="flex items-center gap-1">
                          {[1, 2, 3, 4].map(n => (
                            <button
                              key={n}
                              type="button"
                              onClick={() => setLabQuotasInput(prev => ({ ...prev, Manutec: n }))}
                              className={`px-1.5 py-0.5 text-[10px] font-bold rounded ${
                                labQuotasInput.Manutec === n
                                  ? "bg-amber-600 text-white"
                                  : "bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-700 hover:bg-amber-50"
                              }`}
                            >
                              {n}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* ROBOTICA INPUT */}
                    <div className="p-3 rounded-xl bg-purple-50/60 dark:bg-purple-950/30 border border-purple-100 dark:border-purple-900/50 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-purple-950 dark:text-purple-200 flex items-center gap-1.5">
                          <Bot className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" /> Robótica
                        </span>
                        <span className="text-xs font-black text-purple-600 dark:text-purple-400">
                          {labQuotasInput.Robotica} {labQuotasInput.Robotica === 1 ? "aula" : "aulas"}/sem
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setLabQuotasInput(prev => ({ ...prev, Robotica: Math.max(1, prev.Robotica - 1) }))}
                            className="w-7 h-7 rounded-lg bg-white dark:bg-gray-800 border border-purple-200 dark:border-purple-800 text-purple-700 dark:text-purple-300 font-bold text-sm flex items-center justify-center hover:bg-purple-100 dark:hover:bg-purple-900/50 transition-colors"
                          >
                            -
                          </button>
                          <span className="w-7 text-center font-bold text-sm text-gray-900 dark:text-white">
                            {labQuotasInput.Robotica}
                          </span>
                          <button
                            type="button"
                            onClick={() => setLabQuotasInput(prev => ({ ...prev, Robotica: Math.min(20, prev.Robotica + 1) }))}
                            className="w-7 h-7 rounded-lg bg-white dark:bg-gray-800 border border-purple-200 dark:border-purple-800 text-purple-700 dark:text-purple-300 font-bold text-sm flex items-center justify-center hover:bg-purple-100 dark:hover:bg-purple-900/50 transition-colors"
                          >
                            +
                          </button>
                        </div>
                        <div className="flex items-center gap-1">
                          {[1, 2, 3, 4].map(n => (
                            <button
                              key={n}
                              type="button"
                              onClick={() => setLabQuotasInput(prev => ({ ...prev, Robotica: n }))}
                              className={`px-1.5 py-0.5 text-[10px] font-bold rounded ${
                                labQuotasInput.Robotica === n
                                  ? "bg-purple-600 text-white"
                                  : "bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-700 hover:bg-purple-50"
                              }`}
                            >
                              {n}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* BIOLOGIA INPUT */}
                    <div className="p-3 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-100 dark:border-emerald-900/50 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-emerald-950 dark:text-emerald-200 flex items-center gap-1.5">
                          <FlaskConical className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> Biologia / Análise
                        </span>
                        <span className="text-xs font-black text-emerald-600 dark:text-emerald-400">
                          {labQuotasInput.Biologia} {labQuotasInput.Biologia === 1 ? "aula" : "aulas"}/sem
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setLabQuotasInput(prev => ({ ...prev, Biologia: Math.max(1, prev.Biologia - 1) }))}
                            className="w-7 h-7 rounded-lg bg-white dark:bg-gray-800 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 font-bold text-sm flex items-center justify-center hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors"
                          >
                            -
                          </button>
                          <span className="w-7 text-center font-bold text-sm text-gray-900 dark:text-white">
                            {labQuotasInput.Biologia}
                          </span>
                          <button
                            type="button"
                            onClick={() => setLabQuotasInput(prev => ({ ...prev, Biologia: Math.min(20, prev.Biologia + 1) }))}
                            className="w-7 h-7 rounded-lg bg-white dark:bg-gray-800 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 font-bold text-sm flex items-center justify-center hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors"
                          >
                            +
                          </button>
                        </div>
                        <div className="flex items-center gap-1">
                          {[1, 2, 3, 4].map(n => (
                            <button
                              key={n}
                              type="button"
                              onClick={() => setLabQuotasInput(prev => ({ ...prev, Biologia: n }))}
                              className={`px-1.5 py-0.5 text-[10px] font-bold rounded ${
                                labQuotasInput.Biologia === n
                                  ? "bg-emerald-600 text-white"
                                  : "bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-700 hover:bg-emerald-50"
                              }`}
                            >
                              {n}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* NUTRICAO INPUT */}
                    <div className="p-3 rounded-xl bg-lime-50/60 dark:bg-lime-950/30 border border-lime-100 dark:border-lime-900/50 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-lime-950 dark:text-lime-200 flex items-center gap-1.5">
                          <Salad className="w-3.5 h-3.5 text-lime-600 dark:text-lime-400" /> Nutrição
                        </span>
                        <span className="text-xs font-black text-lime-600 dark:text-lime-400">
                          {labQuotasInput.Nutricao} {labQuotasInput.Nutricao === 1 ? "aula" : "aulas"}/sem
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setLabQuotasInput(prev => ({ ...prev, Nutricao: Math.max(1, prev.Nutricao - 1) }))}
                            className="w-7 h-7 rounded-lg bg-white dark:bg-gray-800 border border-lime-200 dark:border-lime-800 text-lime-700 dark:text-lime-300 font-bold text-sm flex items-center justify-center hover:bg-lime-100 dark:hover:bg-lime-900/50 transition-colors"
                          >
                            -
                          </button>
                          <span className="w-7 text-center font-bold text-sm text-gray-900 dark:text-white">
                            {labQuotasInput.Nutricao}
                          </span>
                          <button
                            type="button"
                            onClick={() => setLabQuotasInput(prev => ({ ...prev, Nutricao: Math.min(20, prev.Nutricao + 1) }))}
                            className="w-7 h-7 rounded-lg bg-white dark:bg-gray-800 border border-lime-200 dark:border-lime-800 text-lime-700 dark:text-lime-300 font-bold text-sm flex items-center justify-center hover:bg-lime-100 dark:hover:bg-lime-900/50 transition-colors"
                          >
                            +
                          </button>
                        </div>
                        <div className="flex items-center gap-1">
                          {[1, 2, 3, 4].map(n => (
                            <button
                              key={n}
                              type="button"
                              onClick={() => setLabQuotasInput(prev => ({ ...prev, Nutricao: n }))}
                              className={`px-1.5 py-0.5 text-[10px] font-bold rounded ${
                                labQuotasInput.Nutricao === n
                                  ? "bg-lime-600 text-white"
                                  : "bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-700 hover:bg-lime-50 dark:hover:bg-lime-950/50"
                              }`}
                            >
                              {n}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* SEGURANCA DO TRABALHO INPUT */}
                    <div className="p-3 rounded-xl bg-red-50/60 dark:bg-red-950/30 border border-red-100 dark:border-red-900/50 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-red-950 dark:text-red-200 flex items-center gap-1.5">
                          <HardHat className="w-3.5 h-3.5 text-red-600 dark:text-red-400" /> Segurança do Trabalho
                        </span>
                        <span className="text-xs font-black text-red-600 dark:text-red-400">
                          {labQuotasInput.SegurancaTrabalho} {labQuotasInput.SegurancaTrabalho === 1 ? "aula" : "aulas"}/sem
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setLabQuotasInput(prev => ({ ...prev, SegurancaTrabalho: Math.max(1, prev.SegurancaTrabalho - 1) }))}
                            className="w-7 h-7 rounded-lg bg-white dark:bg-gray-800 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 font-bold text-sm flex items-center justify-center hover:bg-red-100 dark:hover:bg-red-900/50 transition-colors"
                          >
                            -
                          </button>
                          <span className="w-7 text-center font-bold text-sm text-gray-900 dark:text-white">
                            {labQuotasInput.SegurancaTrabalho}
                          </span>
                          <button
                            type="button"
                            onClick={() => setLabQuotasInput(prev => ({ ...prev, SegurancaTrabalho: Math.min(20, prev.SegurancaTrabalho + 1) }))}
                            className="w-7 h-7 rounded-lg bg-white dark:bg-gray-800 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 font-bold text-sm flex items-center justify-center hover:bg-red-100 dark:hover:bg-red-900/50 transition-colors"
                          >
                            +
                          </button>
                        </div>
                        <div className="flex items-center gap-1">
                          {[1, 2, 3, 4].map(n => (
                            <button
                              key={n}
                              type="button"
                              onClick={() => setLabQuotasInput(prev => ({ ...prev, SegurancaTrabalho: n }))}
                              className={`px-1.5 py-0.5 text-[10px] font-bold rounded ${
                                labQuotasInput.SegurancaTrabalho === n
                                  ? "bg-red-600 text-white"
                                  : "bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-700 hover:bg-red-50 dark:hover:bg-red-950/50"
                              }`}
                            >
                              {n}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  /* 2. SE COTA GLOBAL UNIFICADA ESTIVER ATIVA */
                  <div className="flex flex-col items-center gap-4">
                    <span className="text-xs font-bold text-gray-600 dark:text-gray-300 uppercase tracking-wider">Cota Semanal Global</span>
                    
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => setWeeklyQuotaInput((prev) => Math.max(1, prev - 1))}
                        className="w-10 h-10 rounded-xl bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 text-gray-800 dark:text-gray-100 font-bold text-lg flex items-center justify-center transition-colors shadow-sm"
                        title="Diminuir cota"
                      >
                        -
                      </button>

                      <div className="text-center px-4">
                        <div className="text-3xl font-black text-amber-600 dark:text-amber-400 tracking-tight">
                          {weeklyQuotaInput}
                        </div>
                        <span className="text-[11px] font-semibold text-gray-400 dark:text-gray-400 uppercase tracking-wider">aulas/sem</span>
                      </div>

                      <button
                        type="button"
                        onClick={() => setWeeklyQuotaInput((prev) => Math.min(30, prev + 1))}
                        className="w-10 h-10 rounded-xl bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 text-gray-800 dark:text-gray-100 font-bold text-lg flex items-center justify-center transition-colors shadow-sm"
                        title="Aumentar cota"
                      >
                        +
                      </button>
                    </div>

                    {/* QUICK PRESETS */}
                    <div className="flex items-center gap-1.5">
                      {[2, 4, 6, 8, 10].map((num) => (
                        <button
                          key={num}
                          type="button"
                          onClick={() => setWeeklyQuotaInput(num)}
                          className={`px-2 py-1 text-xs font-bold rounded-md transition-all ${
                            weeklyQuotaInput === num
                              ? "bg-amber-600 text-white shadow-xs"
                              : "bg-gray-50 dark:bg-gray-700 text-gray-600 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-600 border border-gray-200 dark:border-gray-600"
                          }`}
                        >
                          {num} {num === 1 ? "aula" : "aulas"}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* SAVE BUTTON */}
                <button
                  type="button"
                  onClick={() => handleSaveSettings()}
                  disabled={isSavingSettings || !isSettingsDirty}
                  className={`w-full py-2.5 px-4 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 shadow-sm ${
                    !isSettingsDirty
                      ? "bg-gray-100 dark:bg-gray-700 text-gray-400 dark:text-gray-400 cursor-not-allowed border border-gray-200 dark:border-gray-600"
                      : "bg-amber-600 hover:bg-amber-700 active:scale-[0.98] text-white shadow-amber-600/20 shadow-md cursor-pointer"
                  }`}
                >
                  {isSavingSettings ? (
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                  ) : !isSettingsDirty ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" /> Configurações em Vigor
                    </>
                  ) : (
                    <>
                      <Save className="w-4 h-4" /> Salvar Novas Configurações
                    </>
                  )}
                </button>

                {settingsMsg && (
                  <div className="w-full text-center py-1 px-2 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 rounded-lg text-xs font-medium animate-fade-in flex items-center justify-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> {settingsMsg}
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* INDIVIDUAL CUSTOM QUOTAS CARD */}
        <section className="bg-white dark:bg-gray-900 rounded-3xl shadow-sm border border-gray-200/80 dark:border-gray-800 overflow-hidden transition-colors">
          <div className="bg-gradient-to-r from-indigo-500/10 via-indigo-500/5 to-transparent dark:from-indigo-950/40 dark:via-indigo-950/20 dark:to-transparent p-6 sm:p-8 border-b border-gray-100 dark:border-gray-800">
            <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-6">
              <div className="space-y-3 max-w-2xl flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-indigo-100 dark:bg-indigo-950/90 text-indigo-900 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-700">
                    <Star className="w-3.5 h-3.5 text-indigo-700 dark:text-indigo-400" /> Cotas Individuais por Professor
                  </span>
                  <span className="text-xs text-gray-600 dark:text-gray-300 font-medium">
                    Exceções ativas: <strong className="text-indigo-600 dark:text-indigo-400 font-bold">{customQuotasList.length} professores</strong>
                  </span>
                </div>
                <h2 className="text-lg font-bold text-gray-900 dark:text-white tracking-tight">
                  Definir Limites Personalizados para Professores Específicos
                </h2>
                <p className="text-sm text-gray-600 dark:text-gray-300 leading-relaxed">
                  Defina regras de cota diferenciadas para professores de turmas especiais, projetos ou contraturnos. Professores sem cota individual continuam seguindo a Cota Padrão da escola.
                </p>

                {/* PROFESSOR SELECTOR INPUT */}
                <div className="border-t border-gray-100 dark:border-gray-800 pt-4 mt-4 space-y-2">
                  <label className="text-xs font-bold text-gray-800 dark:text-gray-200 flex items-center gap-2">
                    <UserCheck className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                    <span>Selecione ou busque o professor:</span>
                  </label>

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                    <div className="relative flex-1">
                      <input
                        type="text"
                        list="all-professors-list"
                        value={targetCustomProfName}
                        onChange={(e) => handleSelectProfForCustomQuota(e.target.value)}
                        placeholder="Digite ou selecione o nome do professor..."
                        className="w-full px-4 py-2.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white text-xs font-bold focus:ring-2 focus:ring-indigo-500 outline-none"
                      />
                      <datalist id="all-professors-list">
                        {allProfessorsList.map((prof) => (
                          <option key={prof} value={prof} />
                        ))}
                      </datalist>
                    </div>

                    {existingCustomQuotaForSelected && (
                      <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold bg-amber-100 dark:bg-amber-950/80 text-amber-900 dark:text-amber-300 border border-amber-200 dark:border-amber-800 shrink-0">
                        <Star className="w-3.5 h-3.5 text-amber-600 fill-amber-500" /> Cota Personalizada Ativa
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* CUSTOM QUOTA FORM CONTROLLER */}
              <div className="bg-white dark:bg-gray-800 p-5 sm:p-6 rounded-2xl border border-gray-200 dark:border-gray-700 shadow-sm flex flex-col gap-5 min-w-[300px] lg:max-w-[380px] w-full">
                
                {targetCustomProfName.trim() ? (
                  <>
                    <div className="border-b border-gray-100 dark:border-gray-700 pb-2">
                      <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400 uppercase tracking-wider block">
                        Cota de {targetCustomProfName}
                      </span>
                      <p className="text-[11px] text-gray-500 dark:text-gray-400">
                        {usePerLabQuotaInput
                          ? "Modo atual: Cotas Isoladas por Laboratório"
                          : "Modo atual: Cota Semanal Global"}
                      </p>
                    </div>

                    {usePerLabQuotaInput ? (
                      /* ISOLATED PER LAB INPUTS FOR SPECIFIC PROFESSOR */
                      <div className="space-y-3">
                        {/* LABTEC */}
                        <div className="p-3 rounded-xl bg-blue-50/60 dark:bg-blue-950/30 border border-blue-100 dark:border-blue-900/50 flex items-center justify-between">
                          <span className="text-xs font-bold text-blue-950 dark:text-blue-200 flex items-center gap-1.5">
                            <Monitor className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" /> LabTec
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setCustomLabQuotasInput(prev => ({ ...prev, LabTec: Math.max(1, prev.LabTec - 1) }))}
                              className="w-7 h-7 rounded-lg bg-white dark:bg-gray-800 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 font-bold text-sm flex items-center justify-center hover:bg-blue-100 dark:hover:bg-blue-900/50 transition-colors"
                            >
                              -
                            </button>
                            <span className="w-6 text-center font-black text-sm text-gray-900 dark:text-white">
                              {customLabQuotasInput.LabTec}
                            </span>
                            <button
                              type="button"
                              onClick={() => setCustomLabQuotasInput(prev => ({ ...prev, LabTec: Math.min(20, prev.LabTec + 1) }))}
                              className="w-7 h-7 rounded-lg bg-white dark:bg-gray-800 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 font-bold text-sm flex items-center justify-center hover:bg-blue-100 dark:hover:bg-blue-900/50 transition-colors"
                            >
                              +
                            </button>
                          </div>
                        </div>

                        {/* MANUTEC */}
                        <div className="p-3 rounded-xl bg-amber-50/60 dark:bg-amber-950/30 border border-amber-100 dark:border-amber-900/50 flex items-center justify-between">
                          <span className="text-xs font-bold text-amber-950 dark:text-amber-200 flex items-center gap-1.5">
                            <Wrench className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" /> Manutec
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setCustomLabQuotasInput(prev => ({ ...prev, Manutec: Math.max(1, prev.Manutec - 1) }))}
                              className="w-7 h-7 rounded-lg bg-white dark:bg-gray-800 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 font-bold text-sm flex items-center justify-center hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-colors"
                            >
                              -
                            </button>
                            <span className="w-6 text-center font-black text-sm text-gray-900 dark:text-white">
                              {customLabQuotasInput.Manutec}
                            </span>
                            <button
                              type="button"
                              onClick={() => setCustomLabQuotasInput(prev => ({ ...prev, Manutec: Math.min(20, prev.Manutec + 1) }))}
                              className="w-7 h-7 rounded-lg bg-white dark:bg-gray-800 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 font-bold text-sm flex items-center justify-center hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-colors"
                            >
                              +
                            </button>
                          </div>
                        </div>

                        {/* ROBOTICA */}
                        <div className="p-3 rounded-xl bg-purple-50/60 dark:bg-purple-950/30 border border-purple-100 dark:border-purple-900/50 flex items-center justify-between">
                          <span className="text-xs font-bold text-purple-950 dark:text-purple-200 flex items-center gap-1.5">
                            <Bot className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" /> Robótica
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setCustomLabQuotasInput(prev => ({ ...prev, Robotica: Math.max(1, prev.Robotica - 1) }))}
                              className="w-7 h-7 rounded-lg bg-white dark:bg-gray-800 border border-purple-200 dark:border-purple-800 text-purple-700 dark:text-purple-300 font-bold text-sm flex items-center justify-center hover:bg-purple-100 dark:hover:bg-purple-900/50 transition-colors"
                            >
                              -
                            </button>
                            <span className="w-6 text-center font-black text-sm text-gray-900 dark:text-white">
                              {customLabQuotasInput.Robotica}
                            </span>
                            <button
                              type="button"
                              onClick={() => setCustomLabQuotasInput(prev => ({ ...prev, Robotica: Math.min(20, prev.Robotica + 1) }))}
                              className="w-7 h-7 rounded-lg bg-white dark:bg-gray-800 border border-purple-200 dark:border-purple-800 text-purple-700 dark:text-purple-300 font-bold text-sm flex items-center justify-center hover:bg-purple-100 dark:hover:bg-purple-900/50 transition-colors"
                            >
                              +
                            </button>
                          </div>
                        </div>

                        {/* BIOLOGIA */}
                        <div className="p-3 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-100 dark:border-emerald-900/50 flex items-center justify-between">
                          <span className="text-xs font-bold text-emerald-950 dark:text-emerald-200 flex items-center gap-1.5">
                            <FlaskConical className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> Biologia / Análise
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setCustomLabQuotasInput(prev => ({ ...prev, Biologia: Math.max(1, prev.Biologia - 1) }))}
                              className="w-7 h-7 rounded-lg bg-white dark:bg-gray-800 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 font-bold text-sm flex items-center justify-center hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors"
                            >
                              -
                            </button>
                            <span className="w-6 text-center font-black text-sm text-gray-900 dark:text-white">
                              {customLabQuotasInput.Biologia}
                            </span>
                            <button
                              type="button"
                              onClick={() => setCustomLabQuotasInput(prev => ({ ...prev, Biologia: Math.min(20, prev.Biologia + 1) }))}
                              className="w-7 h-7 rounded-lg bg-white dark:bg-gray-800 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 font-bold text-sm flex items-center justify-center hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors"
                            >
                              +
                            </button>
                          </div>
                        </div>

                        {/* NUTRICAO */}
                        <div className="p-3 rounded-xl bg-lime-50/60 dark:bg-lime-950/30 border border-lime-100 dark:border-lime-900/50 flex items-center justify-between">
                          <span className="text-xs font-bold text-lime-950 dark:text-lime-200 flex items-center gap-1.5">
                            <Salad className="w-3.5 h-3.5 text-lime-600 dark:text-lime-400" /> Nutrição
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setCustomLabQuotasInput(prev => ({ ...prev, Nutricao: Math.max(1, prev.Nutricao - 1) }))}
                              className="w-7 h-7 rounded-lg bg-white dark:bg-gray-800 border border-lime-200 dark:border-lime-800 text-lime-700 dark:text-lime-300 font-bold text-sm flex items-center justify-center hover:bg-lime-100 dark:hover:bg-lime-900/50 transition-colors"
                            >
                              -
                            </button>
                            <span className="w-6 text-center font-black text-sm text-gray-900 dark:text-white">
                              {customLabQuotasInput.Nutricao}
                            </span>
                            <button
                              type="button"
                              onClick={() => setCustomLabQuotasInput(prev => ({ ...prev, Nutricao: Math.min(20, prev.Nutricao + 1) }))}
                              className="w-7 h-7 rounded-lg bg-white dark:bg-gray-800 border border-lime-200 dark:border-lime-800 text-lime-700 dark:text-lime-300 font-bold text-sm flex items-center justify-center hover:bg-lime-100 dark:hover:bg-lime-900/50 transition-colors"
                            >
                              +
                            </button>
                          </div>
                        </div>

                        {/* SEGURANCA DO TRABALHO */}
                        <div className="p-3 rounded-xl bg-red-50/60 dark:bg-red-950/30 border border-red-100 dark:border-red-900/50 flex items-center justify-between">
                          <span className="text-xs font-bold text-red-950 dark:text-red-200 flex items-center gap-1.5">
                            <HardHat className="w-3.5 h-3.5 text-red-600 dark:text-red-400" /> Segurança
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setCustomLabQuotasInput(prev => ({ ...prev, SegurancaTrabalho: Math.max(1, prev.SegurancaTrabalho - 1) }))}
                              className="w-7 h-7 rounded-lg bg-white dark:bg-gray-800 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 font-bold text-sm flex items-center justify-center hover:bg-red-100 dark:hover:bg-red-900/50 transition-colors"
                            >
                              -
                            </button>
                            <span className="w-6 text-center font-black text-sm text-gray-900 dark:text-white">
                              {customLabQuotasInput.SegurancaTrabalho}
                            </span>
                            <button
                              type="button"
                              onClick={() => setCustomLabQuotasInput(prev => ({ ...prev, SegurancaTrabalho: Math.min(20, prev.SegurancaTrabalho + 1) }))}
                              className="w-7 h-7 rounded-lg bg-white dark:bg-gray-800 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 font-bold text-sm flex items-center justify-center hover:bg-red-100 dark:hover:bg-red-900/50 transition-colors"
                            >
                              +
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      /* GLOBAL INPUT FOR SPECIFIC PROFESSOR */
                      <div className="flex flex-col items-center gap-3 py-2">
                        <span className="text-xs font-bold text-gray-600 dark:text-gray-300 uppercase tracking-wider">Cota Semanal Individual</span>
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => setCustomWeeklyQuotaInput(prev => Math.max(1, prev - 1))}
                            className="w-9 h-9 rounded-xl bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 font-bold text-base flex items-center justify-center text-gray-800 dark:text-gray-100 transition-colors"
                          >
                            -
                          </button>
                          <div className="text-center px-3">
                            <div className="text-2xl font-black text-indigo-600 dark:text-indigo-400">
                              {customWeeklyQuotaInput}
                            </div>
                            <span className="text-[10px] font-bold text-gray-400">aulas/sem</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setCustomWeeklyQuotaInput(prev => Math.min(30, prev + 1))}
                            className="w-9 h-9 rounded-xl bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 font-bold text-base flex items-center justify-center text-gray-800 dark:text-gray-100 transition-colors"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="space-y-2 pt-2 border-t border-gray-100 dark:border-gray-700">
                      <button
                        type="button"
                        onClick={() => handleSaveCustomQuota()}
                        disabled={isSavingCustomQuota}
                        className="w-full py-2.5 px-4 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white shadow-md shadow-indigo-600/20 active:scale-[0.98] cursor-pointer"
                      >
                        {isSavingCustomQuota ? (
                          <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                        ) : (
                          <>
                            <Save className="w-4 h-4" /> Salvar Cota de {targetCustomProfName}
                          </>
                        )}
                      </button>

                      {existingCustomQuotaForSelected && (
                        <button
                          type="button"
                          onClick={() => handleRemoveCustomQuota(existingCustomQuotaForSelected.id, existingCustomQuotaForSelected.professorName)}
                          className="w-full py-2 px-4 rounded-xl text-xs font-bold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 border border-red-200 dark:border-red-900/50 flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <RotateCcw className="w-3.5 h-3.5" /> Restaurar Cota Padrão
                        </button>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="text-center py-8 space-y-2">
                    <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mx-auto border border-indigo-100 dark:border-indigo-800">
                      <UserCheck className="w-6 h-6" />
                    </div>
                    <p className="text-xs font-bold text-gray-700 dark:text-gray-200">
                      Nenhum professor selecionado
                    </p>
                    <p className="text-[11px] text-gray-500 dark:text-gray-400 leading-relaxed max-w-[240px] mx-auto">
                      Busque um professor no campo ao lado ou clique em &quot;Editar&quot; na lista de exceções abaixo.
                    </p>
                  </div>
                )}

                {customQuotaMsg && (
                  <div className="w-full text-center py-1 px-2 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 rounded-lg text-xs font-medium animate-fade-in flex items-center justify-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> {customQuotaMsg}
                  </div>
                )}
              </div>
            </div>

            {/* TABLE OF ACTIVE CUSTOM QUOTAS */}
            {customQuotasList.length > 0 && (
              <div className="mt-8 pt-6 border-t border-gray-100 dark:border-gray-800 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-gray-900 dark:text-white flex items-center gap-2">
                    <Star className="w-4 h-4 text-amber-500 fill-amber-400" /> Professores com Cotas Personalizadas Ativas ({customQuotasList.length})
                  </h3>
                </div>

                <div className="overflow-x-auto rounded-2xl border border-gray-200 dark:border-gray-800">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-gray-50 dark:bg-gray-800/80 text-gray-500 dark:text-gray-400 uppercase font-bold text-[10px] tracking-wider border-b border-gray-200 dark:border-gray-800">
                      <tr>
                        <th className="px-4 py-3">Professor</th>
                        <th className="px-4 py-3">Cota Configurada</th>
                        <th className="px-4 py-3 hidden sm:table-cell">Registrado por</th>
                        <th className="px-4 py-3 text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 dark:divide-gray-800 bg-white dark:bg-gray-900">
                      {customQuotasList.map((cq) => (
                        <tr key={cq.id} className="hover:bg-gray-50/80 dark:hover:bg-gray-800/50 transition-colors">
                          <td className="px-4 py-3 font-bold text-gray-900 dark:text-white">
                            {cq.professorName}
                          </td>
                          <td className="px-4 py-3 font-semibold text-indigo-600 dark:text-indigo-400">
                            {cq.quotaPerLab && usePerLabQuotaInput ? (
                              <span className="flex flex-wrap items-center gap-1.5">
                                <span className="px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300 font-bold">
                                  LabTec: {cq.quotaPerLab.LabTec ?? 2}
                                </span>
                                <span className="px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950 text-amber-700 dark:text-amber-300 font-bold">
                                  Manutec: {cq.quotaPerLab.Manutec ?? 2}
                                </span>
                                <span className="px-2 py-0.5 rounded bg-purple-50 dark:bg-purple-950 text-purple-700 dark:text-purple-300 font-bold">
                                  Robótica: {cq.quotaPerLab.Robotica ?? 2}
                                </span>
                                <span className="px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-bold">
                                  Biologia: {cq.quotaPerLab.Biologia ?? 2}
                                </span>
                                <span className="px-2 py-0.5 rounded bg-lime-50 dark:bg-lime-950 text-lime-700 dark:text-lime-300 font-bold">
                                  Nutrição: {cq.quotaPerLab.Nutricao ?? 2}
                                </span>
                                <span className="px-2 py-0.5 rounded bg-red-50 dark:bg-red-950 text-red-700 dark:text-red-300 font-bold">
                                  Segurança: {cq.quotaPerLab.SegurancaTrabalho ?? 2}
                                </span>
                              </span>
                            ) : (
                              <span>{cq.weeklyQuota ?? weeklyQuotaInput} aulas/semana</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-gray-500 dark:text-gray-400 hidden sm:table-cell">
                            {cq.updatedBy || "Coordenador"}
                          </td>
                          <td className="px-4 py-3 text-right space-x-2">
                            <button
                              type="button"
                              onClick={() => handleSelectProfForCustomQuota(cq.professorName)}
                              className="px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/80 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 font-bold text-[11px] inline-flex items-center gap-1 transition-colors"
                              title="Editar cota deste professor"
                            >
                              <Edit3 className="w-3 h-3" /> Editar
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveCustomQuota(cq.id, cq.professorName)}
                              className="px-2.5 py-1 rounded-lg bg-red-50 dark:bg-red-950/80 text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/60 font-bold text-[11px] inline-flex items-center gap-1 transition-colors"
                              title="Restaurar cota padrão"
                            >
                              <RotateCcw className="w-3 h-3" /> Restaurar Padrão
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* SIGEDUC REAL-TIME SYNC CARD */}
        <section className="bg-white dark:bg-gray-900 rounded-3xl shadow-sm border border-gray-200/80 dark:border-gray-800 overflow-hidden transition-colors">
          <div className="bg-gradient-to-r from-sky-500/10 via-sky-500/5 to-transparent dark:from-sky-950/40 dark:via-sky-950/20 dark:to-transparent p-6 sm:p-7 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1.5 max-w-2xl">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-sky-100 dark:bg-sky-950/90 text-sky-900 dark:text-sky-300 border border-sky-200 dark:border-sky-800">
                  <RefreshCw className="w-3.5 h-3.5 text-sky-700 dark:text-sky-400" />
                  Integração SIGEduc BA
                </span>
                {sigeducLastSyncAt && (
                  <span className="text-xs font-medium text-gray-600 dark:text-gray-300">
                    Última verificação: <strong className="text-gray-900 dark:text-white">{sigeducLastSyncAt}</strong>
                  </span>
                )}
              </div>
              <h2 className="text-base sm:text-lg font-bold text-gray-900 dark:text-white">
                Sincronização Automática — CETEP Alberto Torres (NTE 21)
              </h2>
              <p className="text-xs sm:text-sm text-gray-600 dark:text-gray-300 leading-relaxed">
                O sistema consulta o relatório público do SIGEduc para identificar novos professores (perfil <strong className="text-gray-800 dark:text-gray-100">Professor</strong>) e Direção/Coordenação Pedagógica (perfil <strong className="text-gray-800 dark:text-gray-100">Coordenação</strong>), mantendo a lista escolar pronta para vínculo automático quando entrarem com o Google institucional <code className="font-mono text-xs bg-gray-100 dark:bg-gray-800 px-1.5 py-0.5 rounded">@enova.educacao.ba.gov.br</code> (e disponível para agendamentos pela Secretaria).
              </p>
            </div>

            <button
              type="button"
              onClick={handleManualSigeducSync}
              disabled={isSyncingSigeduc}
              className="shrink-0 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-xs sm:text-sm font-bold bg-sky-600 hover:bg-sky-700 active:scale-[0.98] disabled:opacity-60 text-white shadow-md shadow-sky-600/20 transition-all cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${isSyncingSigeduc ? "animate-spin" : ""}`} />
              <span>{isSyncingSigeduc ? "Consultando SIGEduc..." : "Sincronizar com SIGEduc agora"}</span>
            </button>
          </div>

          {(sigeducSyncError || sigeducSyncMsg || sigeducCreatedPreview.length > 0) && (
            <div className="px-6 pb-5 pt-3 border-t border-gray-100 dark:border-gray-800 space-y-3">
              {sigeducSyncError && (
                <p className="text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 p-3 border border-red-100 dark:border-red-900/60 rounded-xl font-medium">
                  {sigeducSyncError}
                </p>
              )}
              {sigeducSyncMsg && (
                <p className="text-xs text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 p-3 border border-emerald-200 dark:border-emerald-800 rounded-xl font-medium flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span>{sigeducSyncMsg}</span>
                </p>
              )}
              {sigeducCreatedPreview.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {sigeducCreatedPreview.map((item) => (
                    <span
                      key={item.username}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-xs"
                    >
                      <span className="font-bold text-gray-800 dark:text-gray-200">{item.name}</span>
                      <span className="font-mono text-sky-700 dark:text-sky-300 font-bold">({item.username})</span>
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            {/* ADD FORM SECTION WITH TABS */}
            <section className="lg:col-span-1">
                <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-800 p-6 space-y-6 transition-colors">
                    
                    {/* TAB SWITCHER */}
                    <div className="flex bg-gray-100 dark:bg-gray-800 p-1 rounded-xl">
                      <button
                        type="button"
                        onClick={() => { setActiveTab("exception"); setError(""); setMsg(""); }}
                        className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 ${
                          activeTab === "exception" ? "bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm" : "text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
                        }`}
                      >
                        <Mail className="w-3.5 h-3.5" /> Exceção Google
                      </button>
                      <button
                        type="button"
                        onClick={() => { setActiveTab("bulk"); setError(""); setMsg(""); }}
                        className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 ${
                          activeTab === "bulk" ? "bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm" : "text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
                        }`}
                      >
                        <FileText className="w-3.5 h-3.5 text-amber-500" /> Lista em Lote
                      </button>
                    </div>

                    {error && <p className="text-xs text-red-500 bg-red-50 dark:bg-red-950/40 p-3 border border-red-100 dark:border-red-900/60 rounded-lg font-medium">{error}</p>}
                    {msg && <p className="text-xs text-green-700 dark:text-emerald-400 bg-green-50 dark:bg-emerald-950/40 p-3 border border-green-200 dark:border-emerald-900/60 rounded-lg font-medium">{msg}</p>}

                    {/* EXCEPTION EMAIL FORM */}
                    {activeTab === "exception" ? (
                      <form onSubmit={handleAddExceptionEmail} className="space-y-4">
                          <div className="space-y-1">
                            <h2 className="text-sm font-bold text-gray-900 dark:text-white flex items-center gap-2">
                               <ShieldCheck className="text-amber-500 w-4 h-4" /> Liberar E-mail de Exceção
                            </h2>
                            <p className="text-[11px] text-gray-500 dark:text-gray-400 leading-relaxed">
                              Contas <code className="font-mono">@enova.educacao.ba.gov.br</code> já entram automaticamente. Use esta opção apenas para liberar um Gmail externo (ex.: convidado ou secretaria).
                            </p>
                          </div>

                          <div className="space-y-1">
                             <label className="text-xs font-bold text-gray-700 dark:text-gray-300">E-mail Google / Gmail</label>
                             <input 
                               type="email" 
                               placeholder="Ex: professor.convidado@gmail.com" 
                               value={newExceptionEmail} 
                               onChange={e => setNewExceptionEmail(e.target.value)}
                               className="w-full text-sm font-semibold p-3 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-700 rounded-xl text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-600 shadow-2xs" 
                             />
                          </div>

                          <div className="space-y-1">
                             <label className="text-xs font-bold text-gray-700 dark:text-gray-300">Nome Oficial na Escola</label>
                             <input 
                               type="text" 
                               list="school-roster-names"
                               placeholder="Ex: Maria dos Santos Silva" 
                               value={newExceptionName} 
                               onChange={e => setNewExceptionName(e.target.value)}
                               className="w-full text-sm font-semibold p-3 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-700 rounded-xl text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-600 shadow-2xs" 
                             />
                             <datalist id="school-roster-names">
                               {allProfessorsList.map((name) => (
                                 <option key={name} value={name} />
                               ))}
                             </datalist>
                             <p className="text-[11px] text-gray-500 dark:text-gray-400">
                               Se usar o mesmo nome de um servidor da escola, cotas e reservas serão vinculadas automaticamente.
                             </p>
                          </div>

                          <div className="space-y-1">
                             <label htmlFor="exception-role-select" className="text-xs font-bold text-gray-700 dark:text-gray-300">Tipo de Perfil</label>
                             <select
                               id="exception-role-select"
                               aria-label="Tipo de Perfil da exceção"
                               value={newExceptionRole}
                               onChange={(e) => setNewExceptionRole(e.target.value as "professor" | "secretario" | "admin")}
                               className="w-full text-sm font-bold p-3 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-700 rounded-xl text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-600 shadow-2xs cursor-pointer"
                             >
                               <option value="professor" className="text-gray-900 dark:text-white font-semibold bg-white dark:bg-gray-800">Professor(a)</option>
                               <option value="secretario" className="text-gray-900 dark:text-white font-semibold bg-white dark:bg-gray-800">Secretário(a) / Gestor(a)</option>
                               <option value="admin" className="text-gray-900 dark:text-white font-semibold bg-white dark:bg-gray-800">Coordenador(a) / Direção</option>
                             </select>
                          </div>

                          <button 
                            type="submit" 
                            className="w-full py-3 bg-amber-600 hover:bg-amber-700 active:scale-[0.98] text-white font-bold text-sm rounded-xl shadow-lg shadow-amber-600/20 transition-all flex items-center justify-center gap-2 cursor-pointer"
                          >
                             <Plus className="w-4 h-4" /> Liberar E-mail no Google Login
                          </button>
                      </form>
                    ) : (
                      /* BULK IMPORT FORM */
                      <div className="space-y-4">
                        <div>
                          <h2 className="text-sm font-bold text-gray-900 dark:text-white flex items-center gap-2">
                             <Sparkles className="text-amber-500 w-4 h-4" /> Importação em Lote na Lista Escolar
                          </h2>
                          <p className="text-xs text-gray-600 dark:text-gray-300 mt-1">
                            Cole nomes copiados do SIGEduc/PDF para pré-popular a lista da escola (facilita o vínculo automático via Google <code className="font-mono">@enova</code> e agendamentos pela Secretaria).
                          </p>
                        </div>

                        <div className="space-y-1">
                          <label htmlFor="bulk-role-select" className="text-xs font-bold text-gray-700 dark:text-gray-300">Perfil para os Nomes Importados</label>
                          <select
                            id="bulk-role-select"
                            aria-label="Perfil para os Nomes Importados"
                            value={bulkRole}
                            onChange={(e) => setBulkRole(e.target.value as "professor" | "secretario")}
                            className="w-full text-sm font-bold p-3 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-700 rounded-xl text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-600 shadow-2xs cursor-pointer"
                          >
                            <option value="professor" className="text-gray-900 dark:text-white font-semibold bg-white dark:bg-gray-800">Professores (Padrão)</option>
                            <option value="secretario" className="text-gray-900 dark:text-white font-semibold bg-white dark:bg-gray-800">Secretários / Gestores</option>
                          </select>
                        </div>

                        <div className="space-y-1">
                          <label className="text-xs font-bold text-gray-700 dark:text-gray-300">Cole o Conteúdo do Relatório / PDF:</label>
                          <textarea
                            rows={6}
                            value={bulkText}
                            onChange={(e) => setBulkText(e.target.value)}
                            placeholder="Cole o texto copiado do relatório ou PDF aqui..."
                            className="w-full text-xs font-mono p-3 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-700 rounded-xl text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-600 shadow-2xs"
                          ></textarea>
                        </div>

                        {/* PREVIEW OF PARSED USERS */}
                        {parsedBulkUsers.length > 0 && (
                          <div className="bg-amber-50/50 dark:bg-amber-950/40 border border-amber-200/60 dark:border-amber-800/60 rounded-xl p-3 space-y-2">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-bold text-amber-900 dark:text-amber-300">
                                ✨ {parsedBulkUsers.length} nomes identificados
                              </span>
                              <span className="text-amber-700 dark:text-amber-400 text-[11px]">Pré-visualização</span>
                            </div>
                            <div className="max-h-40 overflow-y-auto space-y-1 pr-1">
                              {parsedBulkUsers.map((u, idx) => (
                                <div key={idx} className="flex items-center justify-between bg-white dark:bg-gray-800 px-2.5 py-1.5 rounded-lg border border-amber-100 dark:border-amber-900/60 text-xs">
                                  <span className="font-medium text-gray-800 dark:text-gray-200 truncate mr-2">{u.name}</span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        <button 
                          type="button" 
                          onClick={handleBulkImport}
                          disabled={parsedBulkUsers.length === 0 || isImporting}
                          className={`w-full py-3 font-bold text-sm rounded-xl shadow-lg transition-all flex items-center justify-center gap-2 ${
                            parsedBulkUsers.length > 0 && !isImporting
                              ? "bg-amber-600 hover:bg-amber-700 active:scale-[0.98] text-white shadow-amber-600/20 cursor-pointer"
                              : "bg-gray-200 dark:bg-gray-800 text-gray-400 dark:text-gray-500 cursor-not-allowed"
                          }`}
                        >
                          {isImporting ? (
                            <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                          ) : (
                            <>
                              <CheckCircle2 className="w-4 h-4" /> Adicionar {parsedBulkUsers.length} Nomes à Lista
                            </>
                          )}
                        </button>
                      </div>
                    )}
                </div>
            </section>

            {/* USERS & EXCEPTIONS LISTS */}
            <section className="lg:col-span-2 space-y-8">
                 
                 {/* EXCEPTION EMAILS LIST */}
                 <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-800 overflow-hidden transition-colors">
                    <div className="bg-gray-50 dark:bg-gray-800 px-6 py-4 border-b border-gray-100 dark:border-gray-700 flex items-center justify-between">
                       <h2 className="text-sm font-bold text-gray-700 dark:text-gray-200 uppercase tracking-widest flex items-center gap-2">
                         <Mail className="w-4 h-4 text-amber-500 dark:text-amber-400" /> E-mails de Exceção Liberados (Fora @enova)
                       </h2>
                       <span className="text-xs font-bold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/90 px-2.5 py-1 rounded-full border border-amber-200 dark:border-amber-800">
                         {allowedEmails.length} {allowedEmails.length === 1 ? "exceção" : "exceções"}
                       </span>
                    </div>
                    <div className="p-0">
                        {allowedEmails.length === 0 ? (
                            <p className="p-6 text-sm text-gray-500 dark:text-gray-400 text-center">
                              Nenhuma exceção externa cadastrada. Apenas contas <code className="font-mono text-xs">@enova.educacao.ba.gov.br</code> e ADMs configurados no servidor possuem acesso no momento.
                            </p>
                        ) : (
                            <div className="overflow-x-auto max-h-[260px]">
                            <table className="w-full text-sm text-left">
                               <thead className="bg-gray-50 dark:bg-gray-800/90 text-gray-600 dark:text-gray-300 text-xs uppercase sticky top-0 border-b border-gray-100 dark:border-gray-700">
                                  <tr>
                                     <th className="px-6 py-3">E-mail Google</th>
                                     <th className="px-6 py-3">Nome Oficial</th>
                                     <th className="px-6 py-3">Perfil</th>
                                     <th className="px-6 py-3 text-right">Ação</th>
                                  </tr>
                               </thead>
                               <tbody>
                                  {allowedEmails.map(item => (
                                      <tr key={item.id} className="border-b border-gray-50 dark:border-gray-800 last:border-0 hover:bg-gray-50 dark:hover:bg-gray-800/60 transition-colors">
                                          <td className="px-6 py-3.5 font-mono text-xs font-bold text-amber-700 dark:text-amber-300">{item.email}</td>
                                          <td className="px-6 py-3.5 font-semibold text-gray-800 dark:text-gray-200">{item.name}</td>
                                          <td className="px-6 py-3.5">
                                             <RoleBadge role={item.role} size="xs" />
                                          </td>
                                          <td className="px-6 py-3.5 text-right">
                                              <button onClick={() => handleRevokeExceptionEmail(item.id)} className="text-red-500 dark:text-red-400 hover:text-red-700 dark:hover:text-red-300 font-medium text-xs px-3 py-1 bg-red-50 dark:bg-red-950/50 hover:bg-red-100 dark:hover:bg-red-900/50 rounded-md transition-colors cursor-pointer">
                                                 Revogar
                                              </button>
                                          </td>
                                      </tr>
                                  ))}
                               </tbody>
                            </table></div>
                        )}
                    </div>
                 </div>

                 {/* SIGEDUC / UNLINKED SCHOOL ROSTER */}
                 <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-800 overflow-hidden transition-colors">
                    <div className="bg-gray-50 dark:bg-gray-800 px-6 py-4 border-b border-gray-100 dark:border-gray-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                       <h2 className="text-sm font-bold text-gray-700 dark:text-gray-200 uppercase tracking-widest flex items-center gap-2">
                         <Building2 className="w-4 h-4 text-indigo-500 dark:text-indigo-400" /> Lista SIGEduc / Aguardando 1º Acesso Google
                       </h2>
                       <div className="flex items-center gap-2">
                         <input
                           type="text"
                           value={allowedSearch}
                           onChange={(e) => setAllowedSearch(e.target.value)}
                           placeholder="Buscar servidor..."
                           className="text-xs px-3 py-1.5 rounded-lg bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-gray-800 dark:text-gray-200 outline-none focus:border-indigo-500"
                         />
                         <span className="text-xs font-bold text-indigo-600 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/90 px-2.5 py-1 rounded-full border border-indigo-100 dark:border-indigo-800 shrink-0">
                           {allowedUsers.length} pendentes
                         </span>
                       </div>
                    </div>
                    <div className="p-0">
                        {filteredAllowedUsers.length === 0 ? (
                            <p className="p-6 text-sm text-gray-500 dark:text-gray-400 text-center">
                              {allowedUsers.length === 0
                                ? "Todos os servidores sincronizados já vincularam uma conta Google!"
                                : "Nenhum servidor encontrado para esta busca."}
                            </p>
                        ) : (
                            <div className="overflow-x-auto max-h-[280px]">
                            <table className="w-full text-sm text-left">
                               <thead className="bg-gray-50 dark:bg-gray-800/90 text-gray-600 dark:text-gray-300 text-xs uppercase sticky top-0 border-b border-gray-100 dark:border-gray-700">
                                  <tr>
                                     <th className="px-6 py-3">Nome na Escola (SIGEduc)</th>
                                     <th className="px-6 py-3">Perfil Previsto</th>
                                     <th className="px-6 py-3 text-right">Ação</th>
                                  </tr>
                               </thead>
                               <tbody>
                                  {filteredAllowedUsers.map(u => (
                                      <tr key={u.id} className="border-b border-gray-50 dark:border-gray-800 last:border-0 hover:bg-gray-50 dark:hover:bg-gray-800/60 transition-colors">
                                          <td className="px-6 py-3.5 font-semibold text-gray-800 dark:text-gray-200">{u.name}</td>
                                          <td className="px-6 py-3.5">
                                             <RoleBadge role={u.role} size="xs" />
                                          </td>
                                          <td className="px-6 py-3.5 text-right">
                                              <button onClick={() => handleRevokeAllowed(u.id)} className="text-red-500 dark:text-red-400 hover:text-red-700 dark:hover:text-red-300 font-medium text-xs px-3 py-1 bg-red-50 dark:bg-red-950/50 hover:bg-red-100 dark:hover:bg-red-900/50 rounded-md transition-colors cursor-pointer">
                                                 Remover
                                              </button>
                                          </td>
                                      </tr>
                                  ))}
                               </tbody>
                            </table></div>
                        )}
                    </div>
                 </div>

                 {/* REGISTERED USERS */}
                 <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-800 overflow-hidden transition-colors">
                    <div className="bg-gray-50 dark:bg-gray-800 px-6 py-4 border-b border-gray-100 dark:border-gray-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                       <h2 className="text-sm font-bold text-gray-700 dark:text-gray-200 uppercase tracking-widest flex items-center gap-2">
                         <Users className="w-4 h-4 text-green-500 dark:text-emerald-400" /> Usuários Ativos na Escola
                       </h2>
                       <div className="flex items-center gap-2">
                         <input
                           type="text"
                           value={userSearch}
                           onChange={(e) => setUserSearch(e.target.value)}
                           placeholder="Buscar nome ou e-mail..."
                           className="text-xs px-3 py-1.5 rounded-lg bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-gray-800 dark:text-gray-200 outline-none focus:border-emerald-500"
                         />
                         <span className="text-xs font-bold text-emerald-600 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/90 px-2.5 py-1 rounded-full border border-emerald-100 dark:border-emerald-800 shrink-0">
                           {registeredUsers.length} ativos
                         </span>
                       </div>
                    </div>
                    <div className="p-0">
                        {filteredRegisteredUsers.length === 0 ? (
                            <p className="p-6 text-sm text-gray-500 dark:text-gray-400 text-center">Nenhum usuário ativo encontrado.</p>
                        ) : (
                            <div className="overflow-x-auto max-h-[380px]">
                            <table className="w-full text-sm text-left">
                               <thead className="bg-gray-50 dark:bg-gray-800/90 text-gray-600 dark:text-gray-300 text-xs uppercase sticky top-0 border-b border-gray-100 dark:border-gray-700">
                                  <tr>
                                     <th className="px-6 py-3">Nome & E-mail Google</th>
                                     <th className="px-6 py-3">Perfil (Alterar)</th>
                                     <th className="px-6 py-3 text-right">Remoção</th>
                                  </tr>
                               </thead>
                               <tbody>
                                  {filteredRegisteredUsers.map(u => {
                                      const isGoogleLinked =
                                        u.authProvider === "google" ||
                                        (Boolean(u.email) && !u.email?.endsWith("@labschool.app"));
                                      const isSelf = u.id === user?.uid;

                                      return (
                                        <tr key={u.id} className="border-b border-gray-50 dark:border-gray-800 last:border-0 hover:bg-gray-50 dark:hover:bg-gray-800/60 transition-colors">
                                            <td className="px-6 py-4">
                                              <div className="font-bold text-gray-900 dark:text-white flex items-center gap-2">
                                                <span>{u.name}</span>
                                                {isSelf && (
                                                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950 text-blue-600 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                                                    Você
                                                  </span>
                                                )}
                                              </div>
                                              {isGoogleLinked && u.email ? (
                                                <div className="text-xs font-mono text-emerald-700 dark:text-emerald-400 mt-0.5">
                                                  {u.email}
                                                </div>
                                              ) : (
                                                <div className="text-[11px] text-amber-700 dark:text-amber-400 mt-0.5">
                                                  Cadastro legado — aguardando 1º login via Google
                                                </div>
                                              )}
                                            </td>
                                            <td className="px-6 py-4">
                                               <select
                                                 value={u.role}
                                                 disabled={isSelf || updatingRoleUid === u.id}
                                                 onChange={(e) =>
                                                   handleUpdateUserRole(
                                                     u,
                                                     e.target.value as "professor" | "secretario" | "admin"
                                                   )
                                                 }
                                                 aria-label={`Perfil de ${u.name}`}
                                                 className="text-xs font-bold px-2.5 py-1.5 rounded-lg bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-800 dark:text-gray-200 outline-none focus:border-amber-500 disabled:opacity-60 cursor-pointer"
                                               >
                                                 <option value="professor">Professor(a)</option>
                                                 <option value="secretario">Secretário(a)</option>
                                                 <option value="admin">Coordenador(a)</option>
                                               </select>
                                            </td>
                                            <td className="px-6 py-4 text-right">
                                                <button
                                                  type="button"
                                                  disabled={isSelf}
                                                  onClick={() => handleDeleteUser(u)}
                                                  className="text-red-500 dark:text-red-400 hover:text-red-700 font-medium text-xs px-3 py-1 hover:bg-red-50 dark:hover:bg-red-950/50 rounded-md transition-colors disabled:opacity-40 cursor-pointer"
                                                >
                                                   <Trash2 className="w-4 h-4 inline mr-1" /> Excluir Vínculo
                                                </button>
                                            </td>
                                        </tr>
                                      );
                                  })}
                               </tbody>
                            </table></div>
                        )}
                    </div>
                 </div>

            </section>
        </div>
      </main>
    </div>
  );
}

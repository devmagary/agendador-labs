"use client";

export const dynamic = "force-dynamic";

import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { signInWithEmailAndPassword, createUserWithEmailAndPassword } from "firebase/auth";
import { doc, setDoc } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { useRouter } from "next/navigation";
import {
  CalendarClock,
  X,
  Info,
  MessageCircle,
  Search,
  Users,
  CheckCircle2,
  Clock,
  Copy,
  Check,
  RefreshCw,
  Globe,
} from "lucide-react";
import { ThemeToggle } from "@/components/ThemeToggle";
import { RoleBadge } from "@/components/RoleBadge";
import { normalizeForComparison } from "@/lib/username-utils";
import Link from "next/link";

interface PublicDirectoryEntry {
  username: string;
  name: string;
  role: "professor" | "admin" | "secretario";
  status: "pending_first_login" | "pending_password_change" | "authenticated";
}

interface DirectorySyncMeta {
  lastSyncAt: string | null;
  stale: boolean;
  newlyAddedCount: number;
}

type StatusFilter = "all" | "pending" | "authenticated";

// WhatsApp do Prof. Thauan Silva para solicitações de redefinição de senha
const WHATSAPP_THAUAN_NUMBER = "5575998645730";

const buildWhatsAppLink = (username: string) => {
  const name = username.trim();
  const message = [
    "Olá, Prof. Thauan Silva!",
    "",
    "Esqueci minha senha de acesso ao sistema de Agendamento de Labs e gostaria de solicitar a redefinição.",
    name ? `Meu usuário/matrícula: ${name}` : "Meu usuário/matrícula: (informar)",
    "",
    "Desde já, obrigado(a)!",
  ].join("\n");
  return `https://wa.me/${WHATSAPP_THAUAN_NUMBER}?text=${encodeURIComponent(message)}`;
};

export default function LoginPage() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loadingAction, setLoadingAction] = useState(false);
  const [showForgotPassword, setShowForgotPassword] = useState(false);

  const [directoryEntries, setDirectoryEntries] = useState<PublicDirectoryEntry[]>([]);
  const [syncMeta, setSyncMeta] = useState<DirectorySyncMeta | null>(null);
  const [directoryLoading, setDirectoryLoading] = useState(true);
  const [directoryError, setDirectoryError] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [copiedUsername, setCopiedUsername] = useState<string | null>(null);

  const passwordInputRef = useRef<HTMLInputElement>(null);

  const { user, loading } = useAuth();
  const router = useRouter();

  const loadDirectory = useCallback(async () => {
    setDirectoryLoading(true);
    setDirectoryError("");
    try {
      const response = await fetch("/api/public/directory", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error || "Não foi possível carregar a lista de logins.");
      }
      setDirectoryEntries(Array.isArray(data.entries) ? data.entries : []);
      setSyncMeta(data.syncMeta ?? null);
    } catch (err: unknown) {
      setDirectoryError(
        err instanceof Error
          ? err.message
          : "Não foi possível carregar a lista de logins."
      );
    } finally {
      setDirectoryLoading(false);
    }
  }, []);

  // Redirect if already logged in
  useEffect(() => {
    if (!loading && user) {
      if (user.mustChangePassword) {
        router.push("/change-password");
      } else {
        router.push("/dashboard");
      }
    }
  }, [user, loading, router]);

  useEffect(() => {
    if (!loading && !user) {
      loadDirectory();
    }
  }, [loading, user, loadDirectory]);

  const counts = useMemo(() => {
    let pending = 0;
    let authenticated = 0;
    for (const entry of directoryEntries) {
      if (entry.status === "authenticated") authenticated++;
      else pending++;
    }
    return {
      all: directoryEntries.length,
      pending,
      authenticated,
    };
  }, [directoryEntries]);

  const filteredDirectory = useMemo(() => {
    const queryNorm = normalizeForComparison(searchQuery);
    return directoryEntries.filter((entry) => {
      if (statusFilter === "pending" && entry.status === "authenticated") return false;
      if (statusFilter === "authenticated" && entry.status !== "authenticated") return false;
      if (!queryNorm) return true;
      return (
        normalizeForComparison(entry.name).includes(queryNorm) ||
        normalizeForComparison(entry.username).includes(queryNorm)
      );
    });
  }, [directoryEntries, searchQuery, statusFilter]);

  const handleSelectDirectoryUser = (selectedUsername: string) => {
    setUsername(selectedUsername);
    setError("");
    setTimeout(() => {
      passwordInputRef.current?.focus();
    }, 30);
  };

  const handleCopyUsername = async (e: React.MouseEvent, targetUsername: string) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(targetUsername);
      setCopiedUsername(targetUsername);
      setTimeout(() => setCopiedUsername(null), 1800);
    } catch {
      handleSelectDirectoryUser(targetUsername);
    }
  };

  const formattedLastSync = useMemo(() => {
    if (!syncMeta?.lastSyncAt) return null;
    try {
      return new Intl.DateTimeFormat("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date(syncMeta.lastSyncAt));
    } catch {
      return null;
    }
  }, [syncMeta?.lastSyncAt]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoadingAction(true);

    if (!username.trim() || !password.trim()) {
      setError("Por favor, preencha todos os campos.");
      setLoadingAction(false);
      return;
    }

    const cleanUsername = username.trim().toLowerCase().replace(/\s+/g, '');
    const email = `${cleanUsername}@labschool.app`;

    try {
      await signInWithEmailAndPassword(auth, email, password);
      // Success, useEffect will route
    } catch (err: unknown) {
      const authErr = err as { code?: string; message?: string };
      if (authErr.code === 'auth/user-not-found' || authErr.code === 'auth/invalid-credential' || authErr.code === 'auth/invalid-login-credentials') {
        
        // --- 1. MAGIC ADMIN CREATION ---
        if (cleanUsername === "admin" && password === "123456") {
          try {
            const userCredential = await createUserWithEmailAndPassword(auth, email, password);
            await setDoc(doc(db, "users", userCredential.user.uid), {
              name: "Coordenador Geral",
              username: cleanUsername,
              role: "admin",
              mustChangePassword: true
            });
            return;
          } catch (createErr: unknown) {
             const cErr = createErr as Error;
             setError("Falha ao criar conta Admin inicial: " + cErr.message);
             return;
          }
        }

        // --- 2. PROFESSOR CHECK ALLOW LIST ---
        if (password === "123456") {
           try {
              const { getDoc } = await import("firebase/firestore");
              const allowedDoc = await getDoc(doc(db, "allowed_users", cleanUsername));
              
              if (allowedDoc.exists()) {
                 const allowedData = allowedDoc.data();
                 const userCredential = await createUserWithEmailAndPassword(auth, email, password);
                 // Register in users
                 await setDoc(doc(db, "users", userCredential.user.uid), {
                   name: allowedData.name,
                   username: cleanUsername,
                   role: allowedData.role || "professor",
                   mustChangePassword: true
                 });
                 // Remove from temporary allowed list
                 const { deleteDoc } = await import("firebase/firestore");
                 await deleteDoc(doc(db, "allowed_users", cleanUsername));
              } else {
                 setError("Acesso não autorizado pelo Coordenador ou Credenciais inválidas.");
              }
           } catch(e: unknown) {
              setError("Erro ao verificar cadastro: " + (e as Error).message);
           }
        } else {
             setError("Usuário não encontrado ou senha inválida. Tente novamente.");
        }
      } else {
        setError("Erro ao fazer login: " + (authErr.message || "Erro desconhecido"));
      }
    } finally {
      setLoadingAction(false);
    }
  };

  if (loading || user) return null; // Avoid flicker

  return (
    <main className="flex min-h-screen items-center justify-center p-4 sm:p-6 bg-gray-50 dark:bg-gray-950 transition-colors relative">
      {/* FLOATING THEME TOGGLE */}
      <div className="absolute top-4 right-4 sm:top-6 sm:right-6 z-10 flex items-center gap-2">
        <Link
          href="/calendario"
          className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 text-xs font-bold text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors shadow-2xs"
        >
          <Globe className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
          <span>Painel Público</span>
        </Link>
        <ThemeToggle variant="icon" />
      </div>

      <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-6 items-start pt-12 sm:pt-8">
        {/* COLUNA ESQUERDA: CARD DE LOGIN */}
        <div className="lg:col-span-5 w-full max-w-md mx-auto lg:max-w-none bg-white dark:bg-gray-900 rounded-3xl shadow-xl overflow-hidden border border-gray-100 dark:border-gray-800 transition-colors">
          <div className="bg-gradient-to-r from-blue-600 to-indigo-600 p-7 sm:p-8 text-center">
            <CalendarClock className="w-12 h-12 text-white mx-auto mb-4" />
            <h1 className="text-2xl font-bold text-white">Agendamento de Labs</h1>
            <p className="text-blue-100 text-sm mt-2">Acesso do Professor e Coordenação</p>
          </div>
          
          <form onSubmit={handleLogin} className="p-6 sm:p-8 space-y-5">
            {error && (
              <div className="bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 p-3 rounded-xl text-sm transition-all duration-300 ease-in-out font-medium border border-red-100 dark:border-red-900/60">
                {error}
              </div>
            )}
            
            <div className="space-y-2">
              <label className="text-sm font-bold text-gray-700 dark:text-gray-300">Nome ou Matrícula</label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="text-gray-900 dark:text-white placeholder-gray-400 dark:placeholder-gray-500 bg-white dark:bg-gray-800 w-full p-3 border border-gray-300 dark:border-gray-700 rounded-xl focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all outline-none"
                placeholder="Ex: maria.silva"
              />
            </div>
            
            <div className="space-y-2">
              <label className="text-sm font-bold text-gray-700 dark:text-gray-300">Senha</label>
              <input
                ref={passwordInputRef}
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="text-gray-900 dark:text-white placeholder-gray-400 dark:placeholder-gray-500 bg-white dark:bg-gray-800 w-full p-3 border border-gray-300 dark:border-gray-700 rounded-xl focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all outline-none"
                placeholder="Sua senha"
              />
              <p className="text-xs text-gray-400 dark:text-gray-500 mt-1">
                Dica: No primeiro acesso ou após uma redefinição, use a senha padrão &quot;123456&quot;
              </p>
              <div className="text-right">
                <button
                  type="button"
                  onClick={() => setShowForgotPassword(true)}
                  className="text-sm font-medium text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 hover:underline transition-colors"
                >
                  Esqueci minha senha
                </button>
              </div>
            </div>

            <button
              disabled={loadingAction}
              className="w-full py-3.5 bg-blue-600 hover:bg-blue-700 active:scale-[0.98] text-white font-bold rounded-xl shadow-lg shadow-blue-600/20 transition-all flex items-center justify-center"
            >
              {loadingAction ? (
                 <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
              ) : "Entrar ou Criar Acesso Primeira Vez"}
            </button>
          </form>
        </div>

        {/* COLUNA DIREITA: DIRETÓRIO PÚBLICO DE USUÁRIOS E STATUS */}
        <section className="lg:col-span-7 w-full bg-white dark:bg-gray-900 rounded-3xl shadow-xl border border-gray-100 dark:border-gray-800 overflow-hidden transition-colors flex flex-col">
          <div className="p-5 sm:p-6 border-b border-gray-100 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-800/40 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-indigo-100 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400 flex items-center justify-center border border-indigo-200 dark:border-indigo-800 shrink-0">
                  <Users className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base sm:text-lg font-bold text-gray-900 dark:text-white leading-tight">
                    Lista de Usuários &amp; Logins
                  </h2>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    Clique no seu nome para preencher o login e confira se a senha já foi ativada.
                  </p>
                </div>
              </div>

              {formattedLastSync && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-700">
                  <RefreshCw className="w-3 h-3 text-sky-600 dark:text-sky-400" />
                  SIGEduc: {formattedLastSync}
                </span>
              )}
            </div>

            {/* BUSCA + FILTROS */}
            <div className="space-y-3">
              <div className="relative">
                <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar por nome ou login (ex: Maria ou maria.silva)..."
                  className="w-full pl-10 pr-9 py-2.5 text-sm bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    aria-label="Limpar busca"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setStatusFilter("all")}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors border ${
                    statusFilter === "all"
                      ? "bg-blue-600 text-white border-blue-600 shadow-xs"
                      : "bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-700"
                  }`}
                >
                  Todos ({counts.all})
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter("pending")}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors border inline-flex items-center gap-1.5 ${
                    statusFilter === "pending"
                      ? "bg-amber-600 text-white border-amber-600 shadow-xs"
                      : "bg-white dark:bg-gray-800 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/70 hover:bg-amber-50 dark:hover:bg-amber-950/40"
                  }`}
                >
                  <Clock className="w-3.5 h-3.5" />
                  Falta autenticar ({counts.pending})
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter("authenticated")}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors border inline-flex items-center gap-1.5 ${
                    statusFilter === "authenticated"
                      ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                      : "bg-white dark:bg-gray-800 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Já autenticados ({counts.authenticated})
                </button>
              </div>
            </div>
          </div>

          {/* LISTA */}
          <div className="p-4 sm:p-5">
            {directoryLoading ? (
              <div className="py-12 flex flex-col items-center justify-center gap-3 text-gray-500 dark:text-gray-400">
                <div className="w-7 h-7 border-3 border-blue-600 border-t-transparent rounded-full animate-spin" />
                <p className="text-xs font-semibold">Verificando lista de professores e status de acesso...</p>
              </div>
            ) : directoryError ? (
              <div className="py-8 px-4 text-center space-y-3 bg-gray-50 dark:bg-gray-800/50 rounded-2xl border border-gray-200 dark:border-gray-800">
                <p className="text-xs font-medium text-gray-600 dark:text-gray-300">{directoryError}</p>
                <button
                  type="button"
                  onClick={loadDirectory}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Tentar novamente
                </button>
              </div>
            ) : filteredDirectory.length === 0 ? (
              <div className="py-10 text-center text-xs text-gray-500 dark:text-gray-400">
                Nenhum usuário encontrado para o filtro selecionado.
              </div>
            ) : (
              <div className="max-h-[410px] overflow-y-auto pr-1 space-y-2">
                {filteredDirectory.map((entry) => {
                  const isSelected =
                    username.trim().toLowerCase() === entry.username.toLowerCase();
                  const isAuthenticated = entry.status === "authenticated";
                  const statusLabel =
                    entry.status === "authenticated"
                      ? "Autenticado · Senha alterada"
                      : entry.status === "pending_password_change"
                        ? "Falta autenticar · Senha temporária (123456)"
                        : "Falta autenticar · 1º acesso (123456)";

                  return (
                    <div
                      key={`${entry.role}-${entry.username}`}
                      onClick={() => handleSelectDirectoryUser(entry.username)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          handleSelectDirectoryUser(entry.username);
                        }
                      }}
                      className={`group w-full text-left p-3 rounded-2xl border transition-all cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                        isSelected
                          ? "bg-blue-50/90 dark:bg-blue-950/40 border-blue-400 dark:border-blue-600 ring-2 ring-blue-500/20"
                          : "bg-gray-50/70 dark:bg-gray-800/40 border-gray-200/80 dark:border-gray-800 hover:bg-white dark:hover:bg-gray-800 hover:border-blue-300 dark:hover:border-blue-700"
                      }`}
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-bold text-gray-900 dark:text-white truncate">
                            {entry.name}
                          </span>
                          <RoleBadge
                            role={entry.role}
                            size="xs"
                            customLabel={entry.role === "admin" ? "Coordenação" : undefined}
                          />
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 font-mono text-xs font-bold text-blue-700 dark:text-blue-300">
                            {entry.username}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => handleCopyUsername(e, entry.username)}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-gray-500 dark:text-gray-400 hover:text-blue-600 dark:hover:text-blue-300 transition-colors"
                            title="Copiar login"
                          >
                            {copiedUsername === entry.username ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                                <span className="text-emerald-600 dark:text-emerald-400">Copiado</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                <span>Copiar</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>

                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border shrink-0 self-start sm:self-center ${
                          isAuthenticated
                            ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800"
                            : "bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800"
                        }`}
                      >
                        {isAuthenticated ? (
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <Clock className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>{statusLabel}</span>
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>

      {showForgotPassword && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
          onClick={() => setShowForgotPassword(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="forgot-password-title"
            className="w-full max-w-md bg-white dark:bg-gray-900 rounded-2xl shadow-2xl border border-gray-100 dark:border-gray-800 p-6 transition-colors"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 mb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-blue-100 dark:bg-blue-950/60 flex items-center justify-center shrink-0">
                  <Info className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                </div>
                <h2 id="forgot-password-title" className="text-lg font-bold text-gray-900 dark:text-white">
                  Esqueci minha senha
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowForgotPassword(false)}
                aria-label="Fechar"
                className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-sm text-gray-600 dark:text-gray-300 leading-relaxed">
              Para recuperar ou redefinir sua senha, entre em contato com o professor responsável ou procure a Recepção da Secretária.
            </p>

            <ul className="mt-4 space-y-3">
              <li className="flex items-start gap-2 text-sm text-gray-700 dark:text-gray-300 bg-gray-50 dark:bg-gray-800/60 rounded-xl p-3">
                <span className="mt-0.5 font-bold text-blue-600 dark:text-blue-400">1.</span>
                <span>
                  Contacte o{" "}
                  <a
                    href={buildWhatsAppLink(username)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-bold text-green-600 dark:text-green-400 underline decoration-green-500/50 underline-offset-2 hover:text-green-700 dark:hover:text-green-300 hover:decoration-green-500 transition-colors"
                    title="Enviar mensagem pelo WhatsApp"
                  >
                    Prof. Thauan Silva
                  </a>
                  {" "}
                  <span className="text-xs text-gray-500 dark:text-gray-400">(abre o WhatsApp com a mensagem de solicitação)</span>
                </span>
              </li>
              <li className="flex items-start gap-2 text-sm text-gray-700 dark:text-gray-300 bg-gray-50 dark:bg-gray-800/60 rounded-xl p-3">
                <span className="mt-0.5 font-bold text-blue-600 dark:text-blue-400">2.</span>
                <span>Ou vá até a <strong className="text-gray-900 dark:text-white">Recepção da Secretária</strong> para resetar a senha</span>
              </li>
            </ul>

            <p className="text-xs text-gray-400 dark:text-gray-500 mt-4">
              Após a redefinição, utilize a senha temporária padrão &quot;123456&quot; e crie uma nova senha no primeiro acesso.
            </p>

            <a
              href={buildWhatsAppLink(username)}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-6 w-full py-3 bg-green-600 hover:bg-green-700 active:scale-[0.98] text-white font-bold rounded-xl transition-all flex items-center justify-center gap-2"
            >
              <MessageCircle className="w-5 h-5" />
              Solicitar redefinição pelo WhatsApp
            </a>

            <button
              type="button"
              onClick={() => setShowForgotPassword(false)}
              className="mt-3 w-full py-3 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 active:scale-[0.98] text-gray-700 dark:text-gray-200 font-bold rounded-xl transition-all"
            >
              Fechar
            </button>
          </div>
        </div>
      )}
    </main>
  );
}

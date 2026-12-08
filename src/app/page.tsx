"use client";

export const dynamic = "force-dynamic";

import { useState, useEffect, useCallback, useMemo } from "react";
import {
  GoogleAuthProvider,
  getRedirectResult,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User as FirebaseUser,
} from "firebase/auth";
import { auth } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { useRouter } from "next/navigation";
import {
  CalendarClock,
  CheckCircle2,
  Globe,
  History,
  Search,
  ShieldCheck,
  UserCheck,
  X,
} from "lucide-react";
import { ThemeToggle } from "@/components/ThemeToggle";
import { RoleBadge } from "@/components/RoleBadge";
import type { RosterCandidate } from "@/lib/google-matching";
import Link from "next/link";

interface PendingConfirmationState {
  email: string;
  displayName: string;
  defaultName: string;
  suggestedCandidates: RosterCandidate[];
  allCandidates: RosterCandidate[];
}

function getAuthErrorCode(err: unknown): string {
  if (typeof err === "object" && err !== null && "code" in err) {
    const code = (err as { code?: unknown }).code;
    return typeof code === "string" ? code : "";
  }
  return "";
}

function createGoogleProvider(): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  return provider;
}

export default function LoginPage() {
  const { user, loading, refreshUser } = useAuth();
  const router = useRouter();

  const [error, setError] = useState("");
  const [loadingAction, setLoadingAction] = useState(false);
  const [pendingConfirmation, setPendingConfirmation] =
    useState<PendingConfirmationState | null>(null);
  const [candidateSearch, setCandidateSearch] = useState("");
  const [showAllCandidates, setShowAllCandidates] = useState(false);

  const completeGoogleSession = useCallback(
    async (
      fbUser: FirebaseUser,
      payload?: { confirmCandidateId?: string; useDefaultName?: boolean }
    ) => {
      setLoadingAction(true);
      setError("");

      try {
        const idToken = await fbUser.getIdToken(true);
        const response = await fetch("/api/auth/google-session", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify(payload ?? {}),
        });

        const data = await response.json();

        if (!response.ok) {
          await signOut(auth).catch(() => {});
          setPendingConfirmation(null);
          setError(
            data?.error ||
              "Acesso negado. Utilize seu e-mail institucional (@enova.educacao.ba.gov.br) ou uma conta liberada pela Coordenação."
          );
          return;
        }

        if (data.status === "needs_confirmation") {
          setPendingConfirmation({
            email: data.email || fbUser.email || "",
            displayName: data.displayName || fbUser.displayName || "",
            defaultName: data.defaultName || fbUser.displayName || "Professor",
            suggestedCandidates: Array.isArray(data.suggestedCandidates)
              ? data.suggestedCandidates
              : [],
            allCandidates: Array.isArray(data.allCandidates)
              ? data.allCandidates
              : [],
          });
          return;
        }

        setPendingConfirmation(null);
        await refreshUser();
        router.push("/dashboard");
      } catch (err: unknown) {
        await signOut(auth).catch(() => {});
        setPendingConfirmation(null);
        setError(
          err instanceof Error
            ? err.message
            : "Erro ao validar sua conta Google. Tente novamente."
        );
      } finally {
        setLoadingAction(false);
      }
    },
    [refreshUser, router]
  );

  // Redireciona usuário já ativo para o painel principal
  useEffect(() => {
    if (!loading && user) {
      router.push("/dashboard");
    }
  }, [user, loading, router]);

  // Trata retorno de signInWithRedirect (fallback em PWAs/dispositivos que bloqueiam popup)
  useEffect(() => {
    let active = true;
    getRedirectResult(auth)
      .then((result) => {
        if (!active || !result?.user) return;
        void completeGoogleSession(result.user);
      })
      .catch((err: unknown) => {
        if (!active) return;
        const code = getAuthErrorCode(err);
        if (code && code !== "auth/popup-closed-by-user") {
          setError("Não foi possível concluir o login com o Google. Tente novamente.");
        }
      });

    return () => {
      active = false;
    };
  }, [completeGoogleSession]);

  const handleGoogleLogin = async () => {
    setError("");
    setLoadingAction(true);
    const provider = createGoogleProvider();

    try {
      const result = await signInWithPopup(auth, provider);
      await completeGoogleSession(result.user);
    } catch (err: unknown) {
      const code = getAuthErrorCode(err);

      if (code === "auth/popup-blocked") {
        try {
          await signInWithRedirect(auth, provider);
          return;
        } catch {
          setError(
            "O navegador bloqueou a janela do Google. Permita pop-ups para este site e tente novamente."
          );
        }
      } else if (
        code === "auth/popup-closed-by-user" ||
        code === "auth/cancelled-popup-request"
      ) {
        setError("");
      } else if (code === "auth/operation-not-allowed") {
        setError(
          "O provedor Google ainda não foi ativado no Firebase Authentication deste projeto."
        );
      } else if (code === "auth/unauthorized-domain") {
        const currentHost =
          typeof window !== "undefined" ? window.location.hostname : "este domínio";
        setError(
          `O domínio "${currentHost}" ainda não está autorizado no Firebase Console (Authentication -> Settings -> Authorized domains).`
        );
      } else {
        console.error("[google-login] Erro no Firebase Auth:", code || err);
        setError(
          code
            ? `Falha ao conectar com sua conta Google (${code}). Tente novamente.`
            : "Falha ao conectar com sua conta Google. Tente novamente."
        );
      }
      setLoadingAction(false);
    }
  };

  const handleConfirmCandidate = async (candidateId: string) => {
    if (!auth.currentUser) {
      setPendingConfirmation(null);
      setError("Sessão Google expirada. Clique em Entrar com o Google novamente.");
      return;
    }
    await completeGoogleSession(auth.currentUser, { confirmCandidateId: candidateId });
  };

  const handleUseDefaultGoogleName = async () => {
    if (!auth.currentUser) {
      setPendingConfirmation(null);
      setError("Sessão Google expirada. Clique em Entrar com o Google novamente.");
      return;
    }
    await completeGoogleSession(auth.currentUser, { useDefaultName: true });
  };

  const handleCancelConfirmation = async () => {
    await signOut(auth).catch(() => {});
    setPendingConfirmation(null);
    setCandidateSearch("");
    setShowAllCandidates(false);
    setError("");
  };

  const filteredAllCandidates = useMemo(() => {
    if (!pendingConfirmation) return [];
    const query = candidateSearch.trim().toLowerCase();
    if (!query) return pendingConfirmation.allCandidates;
    return pendingConfirmation.allCandidates.filter((item) =>
      item.name.toLowerCase().includes(query)
    );
  }, [pendingConfirmation, candidateSearch]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-950 transition-colors">
        <div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (user) {
    return null;
  }

  return (
    <div className="min-h-screen relative flex flex-col justify-center items-center p-4 sm:p-6 bg-gray-50 dark:bg-gray-950 transition-colors">
      {/* THEME TOGGLE TOP RIGHT */}
      <div className="fixed top-4 right-4 sm:top-6 sm:right-6 z-40">
        <ThemeToggle variant="icon" />
      </div>

      {/* DECORATIVE AMBIENT GLOW */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-40 -right-40 w-96 h-96 bg-blue-500/10 dark:bg-blue-500/5 rounded-full blur-3xl" />
        <div className="absolute -bottom-40 -left-40 w-96 h-96 bg-indigo-500/10 dark:bg-indigo-500/5 rounded-full blur-3xl" />
      </div>

      <div className="w-full max-w-md relative z-10">
        <div className="bg-white dark:bg-gray-900 rounded-3xl shadow-xl shadow-gray-200/60 dark:shadow-black/40 border border-gray-100 dark:border-gray-800 overflow-hidden transition-colors">
          {/* BRAND HEADER */}
          <div className="bg-gradient-to-br from-blue-600 via-blue-700 to-indigo-800 px-6 py-8 sm:px-8 text-center">
            <div className="w-14 h-14 bg-white/15 backdrop-blur-md rounded-2xl flex items-center justify-center mx-auto mb-3.5 shadow-inner border border-white/20">
              <CalendarClock className="w-8 h-8 text-white" />
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
              AgendaLab
            </h1>
            <p className="text-blue-100 text-xs sm:text-sm font-medium mt-1">
              Gestão de Laboratórios • CETEP Alberto Torres
            </p>
          </div>

          <div className="p-6 sm:p-8 space-y-5">
            {error && (
              <div className="bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 p-3.5 rounded-2xl text-xs sm:text-sm border border-red-200 dark:border-red-900/60 font-medium flex items-start gap-2.5 animate-fade-in">
                <X className="w-4 h-4 shrink-0 mt-0.5 text-red-500" />
                <span>{error}</span>
              </div>
            )}

            {pendingConfirmation ? (
              /* STEP 2: SCHOOL IDENTITY LINKING CONFIRMATION */
              <div className="space-y-4 animate-fade-in">
                <div className="p-3.5 rounded-2xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 space-y-1">
                  <div className="flex items-center gap-2 text-xs font-bold text-blue-800 dark:text-blue-300 uppercase tracking-wider">
                    <UserCheck className="w-4 h-4 shrink-0" />
                    Confirmar Vínculo Escolar
                  </div>
                  <p className="text-xs text-blue-900 dark:text-blue-200 leading-relaxed">
                    Conta Google conectada: <strong className="break-all">{pendingConfirmation.email}</strong>. Confirme seu nome oficial na escola para preservar suas reservas, cotas e perfil:
                  </p>
                </div>

                {pendingConfirmation.suggestedCandidates.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-[11px] font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                      Sugestões encontradas na lista da escola
                    </p>
                    <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                      {pendingConfirmation.suggestedCandidates.map((cand) => (
                        <button
                          key={cand.id}
                          type="button"
                          disabled={loadingAction}
                          onClick={() => void handleConfirmCandidate(cand.id)}
                          className="w-full text-left p-3 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/40 dark:bg-blue-950/20 hover:bg-blue-50 dark:hover:bg-blue-950/50 transition-all flex items-center justify-between gap-2 cursor-pointer disabled:opacity-60"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-gray-900 dark:text-white truncate">
                              {cand.name}
                            </p>
                            <p className="text-[11px] text-gray-500 dark:text-gray-400">
                              Clique para vincular seu Google a este cadastro
                            </p>
                          </div>
                          <RoleBadge role={cand.role} size="xs" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {pendingConfirmation.allCandidates.length > 0 && (
                  <div className="space-y-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setShowAllCandidates((prev) => !prev)}
                      className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                    >
                      {showAllCandidates
                        ? "Ocultar lista completa da escola"
                        : "Meu nome está diferente — buscar na lista completa"}
                    </button>

                    {showAllCandidates && (
                      <div className="space-y-2 p-3 rounded-2xl bg-gray-50 dark:bg-gray-800/70 border border-gray-200 dark:border-gray-700">
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={candidateSearch}
                            onChange={(e) => setCandidateSearch(e.target.value)}
                            placeholder="Buscar nome na lista..."
                            className="w-full pl-8 pr-3 py-2 text-xs rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white outline-none focus:border-blue-500"
                          />
                        </div>
                        <div className="max-h-40 overflow-y-auto space-y-1">
                          {filteredAllCandidates.map((cand) => (
                            <button
                              key={cand.id}
                              type="button"
                              disabled={loadingAction}
                              onClick={() => void handleConfirmCandidate(cand.id)}
                              className="w-full text-left px-3 py-2 rounded-lg bg-white dark:bg-gray-900 hover:bg-blue-50 dark:hover:bg-blue-950/40 border border-gray-100 dark:border-gray-800 flex items-center justify-between gap-2 text-xs cursor-pointer disabled:opacity-60"
                            >
                              <span className="font-semibold text-gray-800 dark:text-gray-200 truncate">
                                {cand.name}
                              </span>
                              <RoleBadge role={cand.role} size="xs" />
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div className="pt-2 border-t border-gray-100 dark:border-gray-800 space-y-2">
                  <button
                    type="button"
                    disabled={loadingAction}
                    onClick={() => void handleUseDefaultGoogleName()}
                    className="w-full py-2.5 px-4 rounded-xl text-xs font-bold bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-800 dark:text-gray-200 transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <span>
                      Não estou na lista — entrar como &quot;{pendingConfirmation.defaultName}&quot;
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={loadingAction}
                    onClick={() => void handleCancelConfirmation()}
                    className="w-full py-2 text-xs font-semibold text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 transition-colors cursor-pointer"
                  >
                    Cancelar e trocar conta Google
                  </button>
                </div>
              </div>
            ) : (
              /* STEP 1: EXCLUSIVE INSTITUTIONAL GOOGLE LOGIN */
              <div className="space-y-5">
                <div className="space-y-2 text-center">
                  <h2 className="text-lg font-bold text-gray-900 dark:text-white">
                    Acesso Institucional
                  </h2>
                  <p className="text-xs sm:text-sm text-gray-600 dark:text-gray-300 leading-relaxed">
                    Entre utilizando sua conta Google institucional da rede estadual{" "}
                    <strong className="text-blue-700 dark:text-blue-400 font-bold">
                      @enova.educacao.ba.gov.br
                    </strong>
                    .
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => void handleGoogleLogin()}
                  disabled={loadingAction}
                  className="w-full py-3.5 px-4 rounded-2xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700/80 text-gray-900 dark:text-white font-bold text-sm shadow-sm hover:shadow transition-all active:scale-[0.98] disabled:opacity-60 flex items-center justify-center gap-3 cursor-pointer"
                >
                  {loadingAction ? (
                    <>
                      <div className="w-5 h-5 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
                      <span>Validando conta Google...</span>
                    </>
                  ) : (
                    <>
                      <svg
                        className="w-5 h-5 shrink-0"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <path
                          fill="#4285F4"
                          d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                        />
                        <path
                          fill="#34A853"
                          d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                        />
                        <path
                          fill="#EA4335"
                          d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                        />
                      </svg>
                      <span>Entrar com o Google</span>
                    </>
                  )}
                </button>

                <div className="rounded-2xl bg-slate-50 dark:bg-gray-800/70 border border-slate-200 dark:border-gray-700/80 p-3.5 flex items-start gap-2.5 text-left">
                  <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                  <p className="text-[11px] sm:text-xs text-gray-600 dark:text-gray-300 leading-relaxed">
                    Não é mais necessário usuário ou senha. Caso utilize um Gmail externo autorizado em caráter de exceção pela Coordenação, basta selecioná-lo no botão acima.
                  </p>
                </div>

                {/* PUBLIC ROUTES */}
                <div className="pt-4 border-t border-gray-100 dark:border-gray-800 grid grid-cols-2 gap-2.5">
                  <Link
                    href="/calendario"
                    className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs font-bold text-blue-700 dark:text-blue-300 bg-blue-50/80 dark:bg-blue-950/50 hover:bg-blue-100 dark:hover:bg-blue-900/50 border border-blue-200/80 dark:border-blue-800/80 transition-colors"
                  >
                    <Globe className="w-3.5 h-3.5 shrink-0" />
                    <span>Painel Público</span>
                  </Link>
                  <Link
                    href="/logs"
                    className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50/80 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 border border-emerald-200/80 dark:border-emerald-800/80 transition-colors"
                  >
                    <History className="w-3.5 h-3.5 shrink-0" />
                    <span>Histórico</span>
                  </Link>
                </div>
              </div>
            )}
          </div>
        </div>

        <footer className="mt-5 text-center space-y-1.5">
          <p className="text-[11px] text-gray-400 dark:text-gray-500">
            AgendaLab • Acesso restrito aos servidores do CETEP Recôncavo II Alberto Torres
          </p>
          <div className="flex items-center justify-center gap-3 text-[11px] text-gray-400 dark:text-gray-500">
            <Link
              href="/privacidade"
              className="hover:text-blue-600 dark:hover:text-blue-400 underline underline-offset-2 transition-colors"
            >
              Política de Privacidade
            </Link>
            <span aria-hidden="true">•</span>
            <Link
              href="/termos"
              className="hover:text-blue-600 dark:hover:text-blue-400 underline underline-offset-2 transition-colors"
            >
              Termos de Uso
            </Link>
          </div>
        </footer>
      </div>
    </div>
  );
}

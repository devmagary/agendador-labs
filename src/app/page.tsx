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
  ArrowRight,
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
import { LABORATORIES } from "@/constants/laboratories";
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
      <div className="min-h-screen flex items-center justify-center bg-bg-primary transition-colors">
        <div
          className="w-8 h-8 border-4 border-neutral-900 dark:border-neutral-100 border-t-transparent rounded-full animate-spin"
          aria-label="Carregando sessão"
        />
      </div>
    );
  }

  if (user) {
    return null;
  }

  return (
    <div className="min-h-screen bg-bg-primary text-text-primary flex flex-col transition-colors">
      {/* TOP BAR */}
      <header className="w-full border-b border-border-default bg-bg-surface/90 backdrop-blur-md">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-950 flex items-center justify-center shrink-0">
              <CalendarClock className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold tracking-tight text-text-primary truncate">
                AgendaLab
              </h1>
              <p className="text-xs text-text-muted truncate">
                CETEP Recôncavo II Alberto Torres
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              href="/calendario"
              className="hidden sm:inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl text-xs font-semibold text-text-secondary hover:text-text-primary hover:bg-bg-secondary border border-transparent hover:border-border-default transition-colors"
            >
              <Globe className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Painel Público</span>
            </Link>
            <ThemeToggle variant="icon" />
          </div>
        </div>
      </header>

      {/* MAIN CONTENT */}
      <main className="flex-1 flex items-center justify-center px-4 sm:px-6 py-8 sm:py-12">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
          {/* LEFT: CALM INSTITUTIONAL OVERVIEW */}
          <section
            aria-label="Visão geral do AgendaLab"
            className="lg:col-span-6 space-y-6 order-2 lg:order-1"
          >
            <div className="space-y-3">
              <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-bg-surface border border-border-default text-text-secondary">
                Gestão de Laboratórios • Tempo Real
              </span>
              <h2 className="text-2xl sm:text-4xl font-bold tracking-tight text-text-primary leading-tight">
                Agendamento simples e sem conflitos para os laboratórios da escola.
              </h2>
              <p className="text-sm sm:text-base text-text-secondary leading-relaxed">
                Consulte horários livres em segundos, reserve turnos e aulas respeitando sua
                cota semanal e acompanhe o histórico operacional com transparência.
              </p>
            </div>

            {/* 6 OFFICIAL LABS */}
            <div className="space-y-2.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-text-muted">
                6 laboratórios integrados
              </p>
              <div className="flex flex-wrap gap-2">
                {LABORATORIES.map((lab) => {
                  const Icon = lab.icon;
                  return (
                    <span
                      key={lab.id}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-bg-surface border border-border-default text-text-primary"
                    >
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${lab.color.dot}`}
                        aria-hidden="true"
                      />
                      <Icon className="w-3.5 h-3.5 text-text-secondary shrink-0" aria-hidden="true" />
                      <span>{lab.shortName}</span>
                    </span>
                  );
                })}
              </div>
            </div>

            {/* QUICK PUBLIC ROUTES */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <Link
                href="/calendario"
                className="min-h-[48px] flex items-center justify-between gap-2 px-4 py-3 rounded-xl bg-bg-surface hover:bg-bg-secondary border border-border-default text-sm font-semibold text-text-primary transition-colors"
              >
                <span className="flex items-center gap-2">
                  <Globe className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" aria-hidden="true" />
                  <span>Painel Público</span>
                </span>
                <ArrowRight className="w-4 h-4 text-text-muted shrink-0" aria-hidden="true" />
              </Link>
              <Link
                href="/logs"
                className="min-h-[48px] flex items-center justify-between gap-2 px-4 py-3 rounded-xl bg-bg-surface hover:bg-bg-secondary border border-border-default text-sm font-semibold text-text-primary transition-colors"
              >
                <span className="flex items-center gap-2">
                  <History className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                  <span>Histórico</span>
                </span>
                <ArrowRight className="w-4 h-4 text-text-muted shrink-0" aria-hidden="true" />
              </Link>
            </div>
          </section>

          {/* RIGHT: CAL.COM-STYLE LOGIN CARD */}
          <section
            aria-label="Autenticação institucional"
            className="lg:col-span-6 order-1 lg:order-2"
          >
            <div className="w-full max-w-md mx-auto lg:ml-auto bg-bg-surface rounded-2xl border border-border-default p-6 sm:p-8 space-y-5 shadow-xs">
              {error && (
                <div
                  role="alert"
                  className="bg-red-50 dark:bg-red-950/50 text-red-800 dark:text-red-200 p-3.5 rounded-xl text-xs sm:text-sm border border-red-200 dark:border-red-800 font-medium flex items-start gap-2.5 animate-fade-in"
                >
                  <X className="w-4 h-4 shrink-0 mt-0.5 text-red-600 dark:text-red-400" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}

              {pendingConfirmation ? (
                /* STEP 2: SCHOOL IDENTITY LINKING CONFIRMATION */
                <div className="space-y-4 animate-fade-in">
                  <div className="p-3.5 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 space-y-1">
                    <div className="flex items-center gap-2 text-xs font-bold text-blue-900 dark:text-blue-200 uppercase tracking-wider">
                      <UserCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                      Confirmar Vínculo Escolar
                    </div>
                    <p className="text-xs text-blue-950 dark:text-blue-100 leading-relaxed">
                      Conta Google conectada:{" "}
                      <strong className="break-all">{pendingConfirmation.email}</strong>.
                      Confirme seu nome oficial na escola para preservar suas reservas, cotas e perfil:
                    </p>
                  </div>

                  {pendingConfirmation.suggestedCandidates.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-xs font-semibold text-text-muted uppercase tracking-wider">
                        Sugestões encontradas na lista da escola
                      </p>
                      <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                        {pendingConfirmation.suggestedCandidates.map((cand) => (
                          <button
                            key={cand.id}
                            type="button"
                            disabled={loadingAction}
                            onClick={() => void handleConfirmCandidate(cand.id)}
                            className="w-full min-h-[52px] text-left p-3 rounded-xl border border-border-default bg-bg-secondary/60 hover:bg-bg-secondary hover:border-border-strong transition-colors flex items-center justify-between gap-2 cursor-pointer disabled:opacity-60"
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-text-primary truncate">
                                {cand.name}
                              </p>
                              <p className="text-xs text-text-muted">
                                Clique para vincular sua conta a este cadastro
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
                        className="min-h-[36px] text-xs font-semibold text-blue-700 dark:text-blue-300 hover:underline cursor-pointer"
                      >
                        {showAllCandidates
                          ? "Ocultar lista completa da escola"
                          : "Meu nome está diferente — buscar na lista completa"}
                      </button>

                      {showAllCandidates && (
                        <div className="space-y-2 p-3 rounded-xl bg-bg-secondary border border-border-default">
                          <div className="relative">
                            <Search
                              className="w-3.5 h-3.5 text-text-muted absolute left-3 top-1/2 -translate-y-1/2"
                              aria-hidden="true"
                            />
                            <input
                              type="text"
                              aria-label="Buscar nome na lista da escola"
                              value={candidateSearch}
                              onChange={(e) => setCandidateSearch(e.target.value)}
                              placeholder="Buscar nome na lista..."
                              className="w-full min-h-[40px] pl-8 pr-3 py-2 text-xs rounded-lg bg-bg-surface border border-border-default text-text-primary outline-none focus:border-border-focus"
                            />
                          </div>
                          <div className="max-h-40 overflow-y-auto space-y-1">
                            {filteredAllCandidates.map((cand) => (
                              <button
                                key={cand.id}
                                type="button"
                                disabled={loadingAction}
                                onClick={() => void handleConfirmCandidate(cand.id)}
                                className="w-full min-h-[40px] text-left px-3 py-2 rounded-lg bg-bg-surface hover:bg-bg-secondary border border-border-default flex items-center justify-between gap-2 text-xs cursor-pointer disabled:opacity-60"
                              >
                                <span className="font-semibold text-text-primary truncate">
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

                  <div className="pt-3 border-t border-border-default space-y-2">
                    <button
                      type="button"
                      disabled={loadingAction}
                      onClick={() => void handleUseDefaultGoogleName()}
                      className="w-full min-h-[44px] py-2.5 px-4 rounded-xl text-xs font-semibold bg-bg-secondary hover:bg-neutral-200 dark:hover:bg-neutral-800 border border-border-default text-text-primary transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                    >
                      <CheckCircle2
                        className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0"
                        aria-hidden="true"
                      />
                      <span>
                        Não estou na lista — entrar como &quot;{pendingConfirmation.defaultName}&quot;
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={loadingAction}
                      onClick={() => void handleCancelConfirmation()}
                      className="w-full min-h-[40px] py-2 text-xs font-semibold text-text-muted hover:text-text-primary transition-colors cursor-pointer"
                    >
                      Cancelar e trocar conta Google
                    </button>
                  </div>
                </div>
              ) : (
                /* STEP 1: INSTITUTIONAL GOOGLE SIGN-IN */
                <div className="space-y-5">
                  <div className="space-y-1.5">
                    <h3 className="text-xl font-bold tracking-tight text-text-primary">
                      Acesso Institucional
                    </h3>
                    <p className="text-sm text-text-secondary leading-relaxed">
                      Entre com sua conta Google da rede estadual{" "}
                      <strong className="text-text-primary font-semibold">
                        @enova.educacao.ba.gov.br
                      </strong>
                      .
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleGoogleLogin()}
                    disabled={loadingAction}
                    className="w-full min-h-[48px] py-3 px-4 rounded-xl bg-neutral-900 hover:bg-neutral-800 dark:bg-neutral-100 dark:hover:bg-neutral-200 text-white dark:text-neutral-950 font-semibold text-sm transition-colors active:scale-[0.99] disabled:opacity-60 flex items-center justify-center gap-3 cursor-pointer"
                  >
                    {loadingAction ? (
                      <>
                        <div
                          className="w-5 h-5 border-2 border-current border-t-transparent rounded-full animate-spin"
                          aria-hidden="true"
                        />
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

                  <div className="rounded-xl bg-bg-secondary border border-border-default p-3.5 flex items-start gap-2.5 text-left">
                    <ShieldCheck
                      className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <p className="text-xs text-text-secondary leading-relaxed">
                      Não é necessário criar senha. Se utilizar um e-mail externo liberado
                      como exceção pela Coordenação, basta selecioná-lo acima.
                    </p>
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>
      </main>

      {/* ACCESSIBLE FOOTER */}
      <footer className="border-t border-border-default bg-bg-surface py-4 px-4">
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-text-muted">
          <p>
            AgendaLab • Acesso restrito aos servidores do CETEP Recôncavo II Alberto Torres
          </p>
          <div className="flex items-center gap-4 font-medium">
            <Link
              href="/privacidade"
              className="hover:text-text-primary underline underline-offset-4 transition-colors"
            >
              Política de Privacidade
            </Link>
            <Link
              href="/termos"
              className="hover:text-text-primary underline underline-offset-4 transition-colors"
            >
              Termos de Uso
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

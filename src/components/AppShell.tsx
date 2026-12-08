"use client";

import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Calendar,
  CalendarClock,
  Globe,
  HelpCircle,
  History,
  LogIn,
  LogOut,
  ShieldAlert,
  type LucideIcon,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { RoleBadge } from "@/components/RoleBadge";
import { ThemeToggle } from "@/components/ThemeToggle";
import { PwaInstallButton } from "@/components/PwaInstallButton";
import type { MobileDrawerUser } from "@/components/MobileDrawer";

export interface AppShellProps {
  currentRoute: "/dashboard" | "/calendario" | "/logs" | "/admin" | string;
  title: string;
  subtitle?: string;
  user?: MobileDrawerUser | null;
  onLogout?: () => Promise<void> | void;
  onStartTour?: () => void;
  headerActions?: React.ReactNode;
  children: React.ReactNode;
}

interface NavItem {
  href: string;
  label: string;
  shortLabel: string;
  icon: LucideIcon;
}

/**
 * Unified Cal.com-style application shell with fixed desktop sidebar,
 * accessible sticky mobile bottom navigation, and minimal top header bar.
 */
export function AppShell({
  currentRoute,
  title,
  subtitle,
  user: explicitUser,
  onLogout,
  onStartTour,
  headerActions,
  children,
}: AppShellProps) {
  const router = useRouter();
  const authContext = useAuth();
  const user = explicitUser !== undefined ? explicitUser : authContext.user;

  const isAuthenticated = Boolean(user);
  const isAdmin = user?.role === "admin";
  const isProfessor = user?.role === "professor";

  const navItems: NavItem[] = [
    ...(isAuthenticated
      ? [{ href: "/dashboard", label: "Agendar", shortLabel: "Agendar", icon: Calendar }]
      : []),
    { href: "/calendario", label: "Calendário Geral", shortLabel: "Calendário", icon: Globe },
    { href: "/logs", label: "Histórico", shortLabel: "Histórico", icon: History },
    ...(isAdmin
      ? [{ href: "/admin", label: "Coordenação", shortLabel: "Admin", icon: ShieldAlert }]
      : []),
  ];

  const handleLogoutClick = async () => {
    if (onLogout) {
      await onLogout();
      return;
    }
    try {
      const { signOut } = await import("firebase/auth");
      const { auth } = await import("@/lib/firebase");
      await signOut(auth);
      router.push("/");
    } catch (err) {
      console.error("Erro ao encerrar sessão", err);
    }
  };

  return (
    <div className="min-h-screen bg-bg-primary text-text-primary flex flex-col lg:flex-row">
      {/* DESKTOP FIXED SIDEBAR */}
      <aside
        aria-label="Navegação lateral"
        className="hidden lg:flex lg:flex-col lg:w-60 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen border-r border-border-default bg-bg-surface"
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-border-default">
          <Link
            href={isAuthenticated ? "/dashboard" : "/"}
            className="flex items-center gap-2.5 min-w-0 group"
          >
            <div className="w-8 h-8 rounded-lg bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-950 flex items-center justify-center shrink-0">
              <CalendarClock className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <span className="block text-sm font-bold tracking-tight text-text-primary truncate">
                AgendaLab
              </span>
              <span className="block text-[11px] font-medium text-text-muted truncate">
                CETEP Alberto Torres
              </span>
            </div>
          </Link>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Menu principal">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = currentRoute === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={`flex items-center gap-2.5 px-3 py-2.5 min-h-[44px] rounded-xl text-sm font-medium transition-colors ${
                  isActive
                    ? "bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-950 font-semibold"
                    : "text-text-secondary hover:bg-bg-secondary hover:text-text-primary"
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}

          {isProfessor && onStartTour && (
            <button
              type="button"
              onClick={onStartTour}
              className="w-full flex items-center gap-2.5 px-3 py-2.5 min-h-[44px] rounded-xl text-sm font-medium text-text-secondary hover:bg-bg-secondary hover:text-text-primary transition-colors cursor-pointer"
            >
              <HelpCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Tour Guiado</span>
            </button>
          )}
        </nav>

        <div className="p-3 border-t border-border-default space-y-2.5">
          <PwaInstallButton />
          {isAuthenticated && user ? (
            <div className="p-2.5 rounded-xl bg-bg-secondary border border-border-default space-y-2">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-text-primary truncate">
                  {user.name || "Servidor"}
                </p>
                {user.email && (
                  <p className="text-[11px] text-text-muted truncate">{user.email}</p>
                )}
              </div>
              <div className="flex items-center justify-between gap-2">
                <RoleBadge role={user.role} size="xs" showIcon />
                <button
                  type="button"
                  onClick={handleLogoutClick}
                  title="Encerrar sessão"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/50 transition-colors cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Sair</span>
                </button>
              </div>
            </div>
          ) : (
            <Link
              href="/"
              className="w-full flex items-center justify-center gap-2 px-3 py-2.5 min-h-[44px] rounded-xl text-xs font-semibold bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-950 hover:opacity-90 transition-opacity"
            >
              <LogIn className="w-4 h-4" aria-hidden="true" />
              <span>Fazer Login</span>
            </Link>
          )}
        </div>
      </aside>

      {/* MAIN COLUMN */}
      <div className="flex-1 flex flex-col min-w-0 pb-20 lg:pb-0">
        <header className="sticky top-0 z-30 h-16 border-b border-border-default bg-bg-surface/90 backdrop-blur-md">
          <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <Link
                href={isAuthenticated ? "/dashboard" : "/"}
                className="lg:hidden w-8 h-8 rounded-lg bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-950 flex items-center justify-center shrink-0"
                aria-label="AgendaLab Início"
              >
                <CalendarClock className="w-4 h-4" aria-hidden="true" />
              </Link>
              <div className="min-w-0">
                <h1 className="text-base sm:text-lg font-bold tracking-tight text-text-primary truncate">
                  {title}
                </h1>
                {subtitle && (
                  <p className="text-xs text-text-muted truncate">{subtitle}</p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {headerActions}
              {isProfessor && onStartTour && (
                <button
                  type="button"
                  onClick={onStartTour}
                  className="lg:hidden inline-flex items-center justify-center min-w-[44px] min-h-[44px] px-2.5 rounded-xl border border-border-default bg-bg-surface text-text-secondary hover:text-text-primary transition-colors cursor-pointer"
                  aria-label="Tour guiado"
                  title="Tour guiado"
                >
                  <HelpCircle className="w-4 h-4" aria-hidden="true" />
                </button>
              )}
              <ThemeToggle variant="icon" />
              {isAuthenticated ? (
                <button
                  type="button"
                  onClick={handleLogoutClick}
                  className="lg:hidden inline-flex items-center justify-center min-w-[44px] min-h-[44px] px-2.5 rounded-xl border border-border-default bg-bg-surface text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
                  aria-label="Sair da conta"
                  title="Sair"
                >
                  <LogOut className="w-4 h-4" aria-hidden="true" />
                </button>
              ) : (
                <Link
                  href="/"
                  className="lg:hidden inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-xl bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-950 text-xs font-semibold"
                >
                  <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Entrar</span>
                </Link>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-7">
          {isAuthenticated && user && (
            <div className="lg:hidden mb-4 flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-bg-surface border border-border-default">
              <span className="text-xs font-semibold text-text-primary truncate">
                {user.name || "Servidor"}
              </span>
              <RoleBadge role={user.role} size="xs" showIcon />
            </div>
          )}
          {children}
        </main>
      </div>

      {/* MOBILE STICKY BOTTOM NAVIGATION (1-THUMB ACCESS) */}
      <nav
        aria-label="Navegação rápida mobile"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-border-default bg-bg-surface/95 backdrop-blur-md px-2 py-1.5"
      >
        <div
          className="grid gap-1 max-w-md mx-auto"
          style={{ gridTemplateColumns: `repeat(${navItems.length}, minmax(0, 1fr))` }}
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = currentRoute === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={`flex flex-col items-center justify-center min-h-[48px] px-1 py-1 rounded-xl text-[11px] font-semibold transition-colors ${
                  isActive
                    ? "bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-950"
                    : "text-text-muted hover:text-text-primary hover:bg-bg-secondary"
                }`}
              >
                <Icon className="w-4 h-4 mb-0.5 shrink-0" aria-hidden="true" />
                <span className="truncate max-w-full">{item.shortLabel}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

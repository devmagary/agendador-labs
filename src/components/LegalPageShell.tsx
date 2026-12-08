import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, CalendarClock } from "lucide-react";
import { ThemeToggle } from "@/components/ThemeToggle";

interface LegalPageShellProps {
  badge: string;
  title: string;
  subtitle: string;
  lastUpdated: string;
  activePage: "privacidade" | "termos";
  children: ReactNode;
}

/**
 * Shared layout shell for public legal and policy pages (/privacidade and /termos).
 */
export function LegalPageShell({
  badge,
  title,
  subtitle,
  lastUpdated,
  activePage,
  children,
}: LegalPageShellProps) {
  return (
    <div className="min-h-screen bg-bg-primary text-text-primary transition-colors flex flex-col">
      <header className="sticky top-0 z-30 border-b border-border-default bg-bg-surface/90 backdrop-blur-md">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <Link href="/" className="flex items-center gap-2.5 group min-w-0">
            <div className="w-8 h-8 rounded-lg bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-950 flex items-center justify-center shrink-0">
              <CalendarClock className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold tracking-tight text-text-primary truncate">
                AgendaLab
              </p>
              <p className="text-xs text-text-muted truncate">
                CETEP Recôncavo II Alberto Torres
              </p>
            </div>
          </Link>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold text-text-primary bg-bg-secondary hover:bg-neutral-200 dark:hover:bg-neutral-800 border border-border-default transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Início</span>
            </Link>
            <ThemeToggle variant="icon" />
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-10">
        <article className="bg-bg-surface rounded-2xl border border-border-default overflow-hidden">
          <div className="px-6 py-8 sm:px-10 border-b border-border-default bg-bg-secondary/60">
            <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-bg-surface border border-border-default text-text-secondary">
              {badge}
            </span>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-text-primary mt-3">
              {title}
            </h1>
            <p className="text-sm text-text-secondary mt-1.5 leading-relaxed max-w-2xl">
              {subtitle}
            </p>
            <p className="text-xs text-text-muted mt-3 font-medium">
              Última atualização: {lastUpdated}
            </p>
          </div>

          <div className="p-6 sm:p-10 space-y-8 text-sm text-text-secondary leading-relaxed">
            {children}
          </div>
        </article>
      </main>

      <footer className="border-t border-border-default bg-bg-surface py-5 px-4">
        <div className="max-w-4xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-text-muted">
          <p>AgendaLab • CETEP Recôncavo II Alberto Torres</p>
          <nav
            aria-label="Rodapé institucional"
            className="flex flex-wrap items-center justify-center gap-4 font-medium"
          >
            <Link href="/" className="hover:text-text-primary transition-colors">
              Login
            </Link>
            <Link href="/calendario" className="hover:text-text-primary transition-colors">
              Painel Público
            </Link>
            <Link href="/logs" className="hover:text-text-primary transition-colors">
              Histórico
            </Link>
            <Link
              href="/privacidade"
              className={
                activePage === "privacidade"
                  ? "text-text-primary font-bold underline underline-offset-4"
                  : "hover:text-text-primary transition-colors"
              }
            >
              Privacidade
            </Link>
            <Link
              href="/termos"
              className={
                activePage === "termos"
                  ? "text-text-primary font-bold underline underline-offset-4"
                  : "hover:text-text-primary transition-colors"
              }
            >
              Termos de Uso
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}

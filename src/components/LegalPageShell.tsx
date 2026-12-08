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
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950 text-gray-900 dark:text-gray-100 transition-colors flex flex-col">
      <header className="sticky top-0 z-30 border-b border-gray-200 dark:border-gray-800 bg-white/85 dark:bg-gray-900/85 backdrop-blur-md">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <Link
            href="/"
            className="flex items-center gap-2.5 group min-w-0"
          >
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-700 flex items-center justify-center shadow-sm shrink-0">
              <CalendarClock className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-black tracking-tight text-gray-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors truncate">
                AgendaLab
              </p>
              <p className="text-[11px] text-gray-500 dark:text-gray-400 truncate">
                CETEP Recôncavo II Alberto Torres
              </p>
            </div>
          </Link>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-gray-700 dark:text-gray-200 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 border border-gray-200 dark:border-gray-700 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Início</span>
            </Link>
            <ThemeToggle variant="icon" />
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-10">
        <article className="bg-white dark:bg-gray-900 rounded-3xl border border-gray-200 dark:border-gray-800 shadow-sm overflow-hidden">
          <div className="bg-gradient-to-br from-blue-600 via-blue-700 to-indigo-800 px-6 py-8 sm:px-10 text-white">
            <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider bg-white/15 border border-white/20 text-blue-50">
              {badge}
            </span>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight mt-3">
              {title}
            </h1>
            <p className="text-sm text-blue-100 mt-1.5 leading-relaxed max-w-2xl">
              {subtitle}
            </p>
            <p className="text-xs text-blue-200/90 mt-3 font-medium">
              Última atualização: {lastUpdated}
            </p>
          </div>

          <div className="p-6 sm:p-10 space-y-8 text-sm text-gray-700 dark:text-gray-300 leading-relaxed">
            {children}
          </div>
        </article>
      </main>

      <footer className="border-t border-gray-200 dark:border-gray-800 bg-white/60 dark:bg-gray-900/60 py-5 px-4">
        <div className="max-w-4xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-gray-500 dark:text-gray-400">
          <p>
            AgendaLab • CETEP Recôncavo II Alberto Torres
          </p>
          <nav className="flex flex-wrap items-center justify-center gap-4 font-medium">
            <Link href="/" className="hover:text-blue-600 dark:hover:text-blue-400 transition-colors">
              Login
            </Link>
            <Link href="/calendario" className="hover:text-blue-600 dark:hover:text-blue-400 transition-colors">
              Painel Público
            </Link>
            <Link href="/logs" className="hover:text-blue-600 dark:hover:text-blue-400 transition-colors">
              Histórico
            </Link>
            <Link
              href="/privacidade"
              className={
                activePage === "privacidade"
                  ? "text-blue-600 dark:text-blue-400 font-bold"
                  : "hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
              }
            >
              Privacidade
            </Link>
            <Link
              href="/termos"
              className={
                activePage === "termos"
                  ? "text-blue-600 dark:text-blue-400 font-bold"
                  : "hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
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

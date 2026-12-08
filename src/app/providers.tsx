"use client";
import { AuthProvider } from "@/contexts/AuthContext";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { StagingBanner } from "@/components/StagingBanner";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider>
      <AuthProvider>
        <StagingBanner />
        {children}
      </AuthProvider>
    </ThemeProvider>
  );
}

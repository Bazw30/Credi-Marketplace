"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

type ThemeMode = "system" | "dark" | "light";
type ThemeContextValue = { mode: ThemeMode; resolvedTheme: "dark" | "light"; setMode: (mode: ThemeMode) => void; toggleTheme: () => void };
const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [mode, setModeState] = useState<ThemeMode>("system");
  const [systemTheme, setSystemTheme] = useState<"dark" | "light">("dark");

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: light)");
    const stored = window.localStorage.getItem("credi-theme");
    if (stored === "dark" || stored === "light" || stored === "system") setModeState(stored);
    setSystemTheme(media.matches ? "light" : "dark");
    const onChange = (event: MediaQueryListEvent) => setSystemTheme(event.matches ? "light" : "dark");
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  const resolvedTheme = mode === "system" ? systemTheme : mode;

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", resolvedTheme === "dark");
    root.classList.toggle("light", resolvedTheme === "light");
    root.dataset.theme = resolvedTheme;
    root.style.colorScheme = resolvedTheme;
  }, [resolvedTheme]);

  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next);
    window.localStorage.setItem("credi-theme", next);
  }, []);
  const toggleTheme = useCallback(() => setMode(resolvedTheme === "dark" ? "light" : "dark"), [resolvedTheme, setMode]);
  const value = useMemo(() => ({ mode, resolvedTheme, setMode, toggleTheme }), [mode, resolvedTheme, setMode, toggleTheme]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useCrediTheme() {
  const context = useContext(ThemeContext);
  if (!context) throw new Error("useCrediTheme must be used within ThemeProvider");
  return context;
}

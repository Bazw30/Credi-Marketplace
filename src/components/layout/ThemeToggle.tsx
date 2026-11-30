"use client";

import { useCrediTheme } from "@/context/ThemeContext";

export default function ThemeToggle() {
  const { resolvedTheme, toggleTheme } = useCrediTheme();
  const isDark = resolvedTheme === "dark";
  return (
    <button
      type="button"
      className="credi-theme-toggle shrink-0"
      onClick={toggleTheme}
      aria-label={isDark ? "Activar modo claro" : "Activar modo oscuro"}
      title={isDark ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
      aria-pressed={!isDark}
    >
      <span aria-hidden="true">{isDark ? "☼" : "◐"}</span>
      <span className="hidden sm:inline">{isDark ? "Modo claro" : "Modo oscuro"}</span>
    </button>
  );
}

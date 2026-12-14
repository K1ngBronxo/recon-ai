import { useCallback, useEffect, useState } from "react";

export type ThemeMode = "light" | "dark";

const THEME_KEY = "recon.theme";

/** Read the active theme from DOM/localStorage; light is the default. */
export function readTheme(): ThemeMode {
  if (typeof document !== "undefined") {
    if (document.documentElement.classList.contains("dark")) return "dark";
    if (document.documentElement.classList.contains("light")) return "light";
  }
  try {
    return localStorage.getItem(THEME_KEY) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

/** Apply theme classes to <html>, update theme-color meta, and persist to localStorage. */
export function applyTheme(theme: ThemeMode): void {
  if (typeof document !== "undefined") {
    const root = document.documentElement;
    root.classList.toggle("light", theme === "light");
    root.classList.toggle("dark", theme === "dark");
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", theme === "light" ? "#f2f1ed" : "#16171a");
  }
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    /* storage unavailable — still applied for the current session */
  }
}

/** React hook keeping theme state synced with <html> classes across tabs/components. */
export function useTheme(): [ThemeMode, () => void, (mode: ThemeMode) => void] {
  const [theme, setThemeState] = useState<ThemeMode>(readTheme);

  useEffect(() => {
    // Ensure <html> has an explicit class matching the resolved default.
    const initial = readTheme();
    const root = document.documentElement;
    if (!root.classList.contains("light") && !root.classList.contains("dark")) {
      root.classList.add(initial);
    }
    setThemeState(initial);

    const observer = new MutationObserver(() => {
      const next: ThemeMode = root.classList.contains("dark") ? "dark" : "light";
      setThemeState((prev) => (prev === next ? prev : next));
    });
    observer.observe(root, { attributes: true, attributeFilter: ["class"] });

    const onStorage = (e: StorageEvent) => {
      if (e.key === THEME_KEY && (e.newValue === "light" || e.newValue === "dark")) {
        applyTheme(e.newValue);
        setThemeState(e.newValue);
      }
    };
    window.addEventListener("storage", onStorage);
    return () => {
      observer.disconnect();
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const setTheme = useCallback((mode: ThemeMode) => {
    applyTheme(mode);
    setThemeState(mode);
  }, []);

  const toggleTheme = useCallback(() => {
    const next: ThemeMode = readTheme() === "dark" ? "light" : "dark";
    applyTheme(next);
    setThemeState(next);
  }, []);

  return [theme, toggleTheme, setTheme];
}

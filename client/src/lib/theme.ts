import { useCallback, useEffect, useRef, useState } from "react";

/* 深色模式偏好鍵（… 選單 toggle，存伺服器）：true 深色、false
   淺色、沒選過（無此鍵）跟隨系統。 */
export const THEME_CHOICE_KEY = "app-theme-choice";

/* 深色模式（… 選單 toggle）：沒選過跟隨系統，選過存伺服器
   偏好（THEME_CHOICE_KEY）重開還原；data-theme 套在 html，
   theme.css 深色變數與 light-dark() 跟著切。 */
export function useDarkMode(
  prefs: Record<string, unknown> | undefined,
  savePref: (key: string, value: unknown, errorText: string) => void,
) {
  const darkTouchedRef = useRef(false);
  const [darkMode, setDarkModeState] = useState<boolean | null>(null);
  const [systemDark, setSystemDark] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches,
  );
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => setSystemDark(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  useEffect(() => {
    if (darkTouchedRef.current || !prefs) return;
    const raw = prefs[THEME_CHOICE_KEY];
    if (raw === "dark" || raw === true) setDarkModeState(true);
    else if (raw === "light" || raw === false) setDarkModeState(false);
  }, [prefs]);
  useEffect(() => {
    if (darkMode == null) delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = darkMode ? "dark" : "light";
  }, [darkMode]);
  const onDarkModeChange = useCallback(
    (v: boolean) => {
      darkTouchedRef.current = true;
      setDarkModeState(v);
      savePref(THEME_CHOICE_KEY, v ? "dark" : "light", "深色模式保存失敗，下次開啟可能未還原");
    },
    [savePref],
  );
  const effectiveDark = darkMode ?? systemDark;
  return { effectiveDark, onDarkModeChange };
}

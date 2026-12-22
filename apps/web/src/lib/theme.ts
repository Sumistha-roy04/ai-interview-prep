export type Theme = "light" | "dark";

const KEY = "theme";

/** Runs in <head> before the page paints: the saved choice, or the device setting if there is none. */
export const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("${KEY}")}catch(e){}if(t!=="light"&&t!=="dark")t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";document.documentElement.classList.toggle("dark",t==="dark")})()`;

export function currentTheme(): Theme {
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

export function setTheme(theme: Theme) {
  const apply = () => document.documentElement.classList.toggle("dark", theme === "dark");
  if (document.startViewTransition) document.startViewTransition(apply);
  else apply();
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    // Private browsing: the choice lasts until the page closes.
  }
}

/** Calls back whenever the theme changes, from any toggle on the page. */
export function subscribeTheme(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributeFilter: ["class"] });
  return () => observer.disconnect();
}

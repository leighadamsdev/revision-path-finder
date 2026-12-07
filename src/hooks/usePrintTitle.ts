import { useEffect, useRef } from "react";

/** Characters that aren't allowed in file names on Windows or macOS. */
const UNSAFE = /[\\/:*?"<>|]+/g;

/** Turns parts like ["Biology", "Enzymes", "Knowledge Checker"] into a tidy file name. */
export function printFileName(parts: Array<string | null | undefined>) {
  return parts
    .map((p) => (p ?? "").replace(UNSAFE, "-").replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join(" - ")
    .slice(0, 120);
}

/**
 * While printing, sets the page title to `title`, because browsers use the title as the
 * suggested file name when saving as PDF. The real title comes back afterwards.
 */
export function usePrintTitle(title: string) {
  const latest = useRef(title);
  latest.current = title;
  useEffect(() => {
    let saved: string | null = null;
    const before = () => {
      if (!latest.current) return;
      saved = document.title;
      document.title = latest.current;
    };
    const after = () => {
      if (saved !== null) document.title = saved;
      saved = null;
    };
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => {
      window.removeEventListener("beforeprint", before);
      window.removeEventListener("afterprint", after);
      after();
    };
  }, []);
}

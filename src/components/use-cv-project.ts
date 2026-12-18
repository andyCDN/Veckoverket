"use client";
import { useState, useEffect } from "react";
import { projectHome, projectKey, projectTransfer } from "@/lib/cv-project";

export function useCvProject(source?: string) {
  const [id, setId] = useState("");
  useEffect(() => {
    const refresh = () => {
      try { setId(localStorage.getItem(projectKey) || ""); }
      catch { setId(""); }
    };
    refresh();
    window.addEventListener("storage", refresh);
    window.addEventListener("cv-project-change", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.removeEventListener("storage", refresh);
      window.removeEventListener("cv-project-change", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  return { id, home: projectHome(id), direct: projectTransfer(id, source) };
}

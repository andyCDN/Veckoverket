"use client";
import { useState } from "react";
import { Modal } from "./modal";
import { projectHome, projectKey, projectTransfer } from "@/lib/cv-project";

export function JobAgent({ id, source = "", label = "Ansökningsagenten", primary = false, onStart }: {
  id: string;
  source?: string;
  label?: string;
  primary?: boolean;
  onStart?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [address, setAddress] = useState("");
  const [error, setError] = useState("");
  const home = projectHome(id);
  const direct = projectTransfer(id, source);
  const target = projectTransfer(id, url);
  if (direct && !open) return (
    <a className={primary ? "button primary" : "button secondary"} href={direct} target="_blank" rel="noopener noreferrer"
      onClick={onStart}>{label} ↗</a>
  );
  return <>
    <button type="button" className={primary ? "button primary" : "button secondary"} onClick={() => {
      setUrl(source); setOpen(true); setError("");
    }}>{label}</button>
    {open && <Modal title="Ansökningsagenten" description="CV, urvalsfrågor och vid behov personligt brev" onClose={() => setOpen(false)}>
      <div className="stack">
        {onStart && <button type="button" className="text-button" onClick={() => { setOpen(false); onStart(); }}>Starta utan agenten</button>}
        {home ? <>
          <label>Offentlig annonslänk
            <input type="url" value={url} onChange={e => setUrl(e.target.value)} placeholder="https://" />
          </label>
          {url && !target && <p role="alert">Kontrollera länken eller öppna projektet och lägg till annonstexten där.</p>}
          <a className="button primary" href={target || home} target="_blank" rel="noopener noreferrer"
            onClick={() => { if (target && url === source) onStart?.(); setOpen(false); }}>
            {target ? "Förbered ansökan i ChatGPT ↗" : "Öppna CV-projektet ↗"}
          </a>
          <a className="text-button" href="./cv-koppling.html" target="_blank" rel="noopener noreferrer">Hantera koppling</a>
        </> : <>
          <p>Koppla ditt privata CV-projekt en gång i den här webbläsaren. Öppna projektets startsida i ChatGPT och ange adressen här.</p>
          <label>Projektlänk
            <input type="url" value={address} onChange={e => setAddress(e.target.value)} placeholder="https://chatgpt.com/g/…" />
          </label>
          <button type="button" className="button primary" onClick={() => {
            const match = address.trim().match(/^https:\/\/chatgpt\.com\/g\/g-p-([a-f0-9]{32})(?:-[\w-]+)?\/project\/?(?:[?#].*)?$/);
            if (!match) { setError("Använd projektets startsida i stället för en enskild chatt."); return; }
            try {
              localStorage.setItem(projectKey, match[1]);
              window.dispatchEvent(new Event("cv-project-change"));
              setAddress(""); setError("");
            } catch { setError("Webbläsaren tillåter inte lokal lagring."); }
          }}>Koppla CV-projekt</button>
          {error && <p role="alert">{error}</p>}
          <a href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer">Öppna ChatGPT ↗</a>
        </>}
      </div>
    </Modal>}
  </>;
}

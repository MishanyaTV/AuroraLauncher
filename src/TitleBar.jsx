import React from "react";
import { Sparkles } from "lucide-react";
export default function TitleBar() {
  const desktop = window.auroraDesktop;
  if (!desktop) return null;
  return (
    <header className={"desktop-titlebar platform-" + desktop.platform}>
      <div className="titlebar-safe-area">
        <Sparkles size={13} strokeWidth={1.7} />
        <span>AuroraLauncher</span>
      </div>
    </header>
  );
}

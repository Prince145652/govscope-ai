"use client";

import Image from "next/image";

export function GovScopeWordmark() {
  return (
    <div className="openui-agent-sidebar-header__agent-name govscope-wordmark">
      <Image
        src="/govscope-mark.svg"
        alt="GovScope AI"
        width={24}
        height={24}
        className="govscope-wordmark__icon"
      />
      <span className="govscope-wordmark__title">GovScope</span>
      <span className="govscope-wordmark__badge">AI</span>
    </div>
  );
}

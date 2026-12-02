"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";

const HelpChatbot = dynamic(() => import("./HelpChatbot"), { ssr: false });

export default function DeferredHelpChatbot() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    if (typeof win.requestIdleCallback === "function") {
      const id = win.requestIdleCallback(() => setReady(true), { timeout: 1500 });
      return () => win.cancelIdleCallback?.(id);
    }

    const timer = setTimeout(() => setReady(true), 600);
    return () => clearTimeout(timer);
  }, []);

  if (!ready) return null;
  return <HelpChatbot />;
}

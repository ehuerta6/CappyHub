"use client";

import type { Route } from "next";
import Link from "next/link";
import { useState, type ReactNode } from "react";

// Keep Next's normal partial prefetch for the row the user is approaching
// without scheduling a request for every visible record.
export function IntentLink<T extends string>(props: {
  href: Route<T>;
  children: ReactNode;
  className?: string;
  title?: string;
  "aria-label"?: string;
}) {
  const [target, setTarget] = useState<string | null>(null);
  const prepare = () => setTarget(props.href);
  return (
    <Link
      {...props}
      prefetch={target === props.href ? null : false}
      onMouseEnter={prepare}
      onFocus={prepare}
      onTouchStart={prepare}
    />
  );
}

import type { ReactNode } from "react";

import { Stamp } from "@/components/Stamp";

export type StubProps = {
  // Light paper printed in black, near-black card with a hairline edge, or
  // the violet stock.
  stock: "light" | "dark" | "violet";
  number: string;
  verified?: boolean;
  when: string;
  venue: string;
  title: string;
  quote: string;
  by: string;
  meta?: string;
  // The passport stamp over the stub's corner: month and day.
  stamp?: [string, string];
  children?: ReactNode;
  className?: string;
};

/** A night as the app prints it: a number row across the top, the venue
 * over a big Anton title, what they wrote, and who posted it under a dashed
 * tear line. Purely illustrative. */
export function Stub({
  stock,
  number,
  verified,
  when,
  venue,
  title,
  quote,
  by,
  meta,
  stamp,
  children,
  className = "",
}: StubProps) {
  return (
    <article className={`stub stub-${stock} ${className}`}>
      <p className="stub-row mono">
        <span>{number}</span>
        {verified && <span className="stub-verified">● Verified</span>}
      </p>
      <div className="stub-rule" />
      <div className="stub-body">
        <p className="mono stub-when">{when}</p>
        <p className="mono stub-venue">{venue}</p>
        <p className="headline stub-title">{title}</p>
        <p className="stub-quote">&ldquo;{quote}&rdquo;</p>
        {children}
      </div>
      <div className="stub-tear" />
      <p className="stub-by mono">
        <span className="avatar">{by[0].toUpperCase()}</span>
        <span>@{by}</span>
        {meta && <span className="stub-meta">{meta}</span>}
      </p>
      {stamp && (
        <Stamp
          lines={stamp}
          rim="LOGGED · FRONT LEFT · LOGGED · FRONT LEFT · "
          label=""
          size={84}
          rotate={-10}
          className="stub-stamp"
        />
      )}
    </article>
  );
}

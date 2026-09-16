import Link from "next/link";
import type { ReactNode } from "react";
import { projectResearchSubject } from "@/lib/research-dashboard/home-presentation";

type ResearchSubjectLinkProps = {
  code?: string | null;
  name?: string | null;
  theme: string;
  date: string;
  children: ReactNode;
  className?: string;
  ariaLabel?: string;
  resolvedHref?: string | null;
  onNavigate?: () => void;
};

export function ResearchSubjectLink({
  code,
  name,
  theme,
  date,
  children,
  className,
  ariaLabel,
  resolvedHref,
  onNavigate,
}: ResearchSubjectLinkProps) {
  const subject = projectResearchSubject({ code, name }, { theme, date });
  const href = resolvedHref === undefined ? subject.href : resolvedHref;
  if (!href) return <span className={className}>{children}</span>;
  return (
    <Link
      href={href}
      prefetch={false}
      className={className}
      aria-label={ariaLabel}
      onNavigate={onNavigate}
      onKeyDown={(event) => {
        if (event.key === " ") {
          event.preventDefault();
          event.currentTarget.click();
        }
      }}
    >
      {children}
    </Link>
  );
}

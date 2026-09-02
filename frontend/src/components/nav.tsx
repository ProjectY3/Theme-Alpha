"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { HOMEPAGE_LINK_FOCUS_EVENT, announceHomepageLinkFocus, buildHeaderHomeLinks, resolveHomepageContext } from "@/lib/research-dashboard/homepage";

export function Nav() {
  const search = useSearchParams();
  const themeValues = search.getAll("theme");
  const dateValues = search.getAll("date");
  const context = resolveHomepageContext({
    theme: themeValues.length > 1 ? themeValues : themeValues[0],
    date: dateValues.length > 1 ? dateValues : dateValues[0],
  });
  const links = buildHeaderHomeLinks(context);
  const announce = (href: string) =>
    announceHomepageLinkFocus(
      href,
      window.location.href,
      (targetId) =>
        window.dispatchEvent(new CustomEvent(HOMEPAGE_LINK_FOCUS_EVENT, { detail: targetId })),
    );
  return (
    <header className="fixed inset-x-0 top-0 z-50 border-b border-white/10 bg-[#020208]/88 pt-[env(safe-area-inset-top)] px-1 text-white backdrop-blur-md sm:px-2">
      <div className="mx-auto flex h-14 min-h-14 w-full max-w-7xl items-center justify-between gap-1 px-1 sm:px-2">
        <Link
          href={links[0].href}
          onNavigate={() => announce(links[0].href)}
          className="inline-flex min-h-11 shrink-0 touch-manipulation items-center pr-1 font-orbitron text-[0.72rem] font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-200 sm:text-xs md:text-sm"
        >
          Theme Alpha
        </Link>
        <nav
          aria-label="Primary navigation"
          className="flex min-w-0 flex-1 items-center justify-end gap-0.5 text-[0.625rem] text-white/70 sm:gap-1 sm:text-xs md:gap-2 md:text-sm"
        >
          {links.map((link) => (
            <Link
              key={link.label}
              href={link.href}
              onNavigate={() => announce(link.href)}
              className="inline-flex min-h-11 shrink-0 touch-manipulation items-center px-1 text-nowrap transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-200"
            >
              {link.label}
            </Link>
          ))}
        </nav>
      </div>
    </header>
  );
}

"use client";
import Link from "next/link";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  HOMEPAGE_LINK_FOCUS_EVENT,
  HOMEPAGE_SEARCH_FOCUS_INTENT_EVENT,
  announceHomepageLinkFocus,
  buildHeaderHomeLinks,
  buildHomepageBrandHref,
  buildHomepageLocaleHref,
  getHomepageCopy,
  resolveHomepageContext,
  resolveHomepageLinkFocusTarget,
  resolveHomepageLocaleQueryRepresentation,
  resolveHomepageNavigationDisclosure,
  resolveProductHeaderPresentation,
  resolveProductRouteKind,
  resolveProductRouteLocale,
  resolveProductRouteTheme,
  type HomepageLocale,
} from "@/lib/research-dashboard/homepage";

function useHomepageChromeLocale() {
  const pathname = usePathname();
  const search = useSearchParams();
  const languageValues = search.getAll("lang");
  const routeKind = resolveProductRouteKind(pathname);
  const isHomepage = routeKind === "homepage";
  const isFullRanking = routeKind === "full-ranking";
  const routeTheme = isFullRanking ? resolveProductRouteTheme(pathname) : null;
  const ownsProductLocale = routeKind !== null;
  const activeLocale = resolveProductRouteLocale(pathname, languageValues);
  const localeQueryRepresentation = ownsProductLocale
    ? isHomepage ? resolveHomepageLocaleQueryRepresentation(languageValues) : activeLocale
    : undefined;
  return { pathname, search, isHomepage, routeTheme, ownsProductLocale, activeLocale, localeQueryRepresentation, copy: getHomepageCopy(activeLocale) };
}

export function HomepageSkipLink() {
  const { copy } = useHomepageChromeLocale();
  return (
    <a href="#main-content" className="fixed left-4 top-3 z-[100] inline-flex min-h-11 min-w-11 -translate-y-20 items-center bg-sky-300 px-4 py-2 text-sm font-semibold text-slate-950 transition-transform motion-reduce:transition-none focus:translate-y-0 focus:outline-2 focus:outline-offset-2 focus:outline-white">
      {copy.skipToContent}
    </a>
  );
}

export function Nav() {
  const { pathname, search, isHomepage, routeTheme, ownsProductLocale, activeLocale, localeQueryRepresentation, copy } = useHomepageChromeLocale();
  const themeValues = search.getAll("theme");
  const dateValues = search.getAll("date");
  const context = resolveHomepageContext({
    theme: routeTheme ?? (themeValues.length > 1 ? themeValues : themeValues[0]),
    date: dateValues.length > 1 ? dateValues : dateValues[0],
  });
  const routeKey = `${pathname}?${search.toString()}`;
  useEffect(() => {
    document.documentElement.lang = copy.htmlLang;
  }, [copy.htmlLang, routeKey]);

  const headerPresentation = resolveProductHeaderPresentation(pathname);
  if (headerPresentation.visualHeader === "suppressed") return null;

  return (
    <HomepageNavigation
      key={routeKey}
      activeLocale={activeLocale}
      localeQueryRepresentation={localeQueryRepresentation}
      context={context}
      copy={copy}
      isHomepage={isHomepage}
      ownsProductLocale={ownsProductLocale}
    />
  );
}

function HomepageNavigation({
  activeLocale,
  localeQueryRepresentation,
  context,
  copy,
  isHomepage,
  ownsProductLocale,
}: {
  activeLocale: HomepageLocale;
  localeQueryRepresentation?: HomepageLocale;
  context: ReturnType<typeof resolveHomepageContext>;
  copy: ReturnType<typeof getHomepageCopy>;
  isHomepage: boolean;
  ownsProductLocale: boolean;
}) {
  const router = useRouter();
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);
  const [disclosure, setDisclosure] = useState(() => ({ open: false }));
  const links = buildHeaderHomeLinks(context, activeLocale, localeQueryRepresentation);
  const brandHref = buildHomepageBrandHref(context, activeLocale, localeQueryRepresentation);
  useEffect(() => {
    const closeForHashRoute = () => {
      setDisclosure((current) => resolveHomepageNavigationDisclosure(current, "ROUTE").state);
    };
    window.addEventListener("hashchange", closeForHashRoute);
    return () => window.removeEventListener("hashchange", closeForHashRoute);
  }, []);
  const switchLocale = (locale: HomepageLocale) => {
    setDisclosure((current) => resolveHomepageNavigationDisclosure(current, "LOCALE").state);
    router.push(buildHomepageLocaleHref(window.location.href, locale));
  };
  const announce = (href: string) => {
    const currentUrl = window.location.href;
    const resolvedTarget = resolveHomepageLinkFocusTarget(href, currentUrl);
    if (resolvedTarget === "configured-research-search") {
      window.dispatchEvent(new CustomEvent(HOMEPAGE_SEARCH_FOCUS_INTENT_EVENT, {
        detail: { href, currentUrl },
      }));
    }
    announceHomepageLinkFocus(
      href,
      currentUrl,
      (targetId) =>
        window.dispatchEvent(new CustomEvent(HOMEPAGE_LINK_FOCUS_EVENT, { detail: targetId })),
    );
    setDisclosure((current) => resolveHomepageNavigationDisclosure(current, "SELECT").state);
  };
  const handleHeaderKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== "Escape") return;
    const next = resolveHomepageNavigationDisclosure(disclosure, "ESCAPE");
    if (!next.restoreTrigger) return;
    event.preventDefault();
    setDisclosure(next.state);
    menuButtonRef.current?.focus();
  };
  return (
    <header
      data-t1-header
      data-product-locale-owner={ownsProductLocale ? "true" : undefined}
      onKeyDown={handleHeaderKeyDown}
      className={`site-header fixed inset-x-0 top-0 z-50 px-6 pt-[env(safe-area-inset-top)] text-white sm:px-10 md:px-14 ${isHomepage ? "bg-transparent" : "border-b border-white/10 bg-[#020208]/88 backdrop-blur-md"}`}
    >
      <div className="site-header__inner mx-auto flex w-full items-center justify-between gap-4 py-4">
        <div className="site-header__identity flex min-h-11 shrink-0 items-center gap-3">
          <Link href={brandHref} onNavigate={() => announce(brandHref)} className="inline-flex min-h-11 shrink-0 touch-manipulation items-center font-orbitron text-xs font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-200 md:text-sm">
            {copy.product.name}
          </Link>
        </div>
        {ownsProductLocale ? (
          <div data-homepage-minimal-header role="group" className="site-header__locale flex min-h-11 shrink-0 items-center text-[0.6875rem]" aria-label={copy.nav.languageLabel}>
            {(["zh", "en"] as const).map((locale, index) => (
              <span key={locale} className="contents">
                {index > 0 ? <span aria-hidden="true" className="px-1 text-white/35">/</span> : null}
                <button type="button" aria-pressed={activeLocale === locale} onClick={() => switchLocale(locale)} className="min-h-11 min-w-11 touch-manipulation px-1 font-semibold text-white/65 aria-pressed:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-200 sm:min-w-0">
                  {locale === "zh" ? <>中</> : <>EN</>}
                </button>
              </span>
            ))}
          </div>
        ) : (
          <div className="site-header__actions flex min-w-0 items-center justify-end gap-3 sm:gap-5">
            <nav
              data-home-desktop-navigation
              aria-label={copy.nav.ariaLabel}
              className="site-header__nav site-header__desktop-nav min-w-0 items-center justify-end gap-2 text-[0.625rem] leading-tight text-white/65 sm:gap-4 sm:text-xs md:gap-6 md:text-sm"
            >
              {links.map((link) => (
                <Link
                  key={link.key}
                  href={link.href}
                  onNavigate={() => announce(link.href)}
                  className="inline-flex min-h-11 min-w-0 touch-manipulation items-center justify-center whitespace-nowrap transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-200"
                >
                  {link.label}
                </Link>
              ))}
            </nav>
            <button
              ref={menuButtonRef}
              type="button"
              className="site-header__mobile-trigger"
              aria-label={disclosure.open ? copy.nav.closeMenu : copy.nav.openMenu}
              aria-expanded={disclosure.open}
              aria-controls="homepage-mobile-navigation"
              onClick={() => setDisclosure(resolveHomepageNavigationDisclosure(disclosure, "TOGGLE").state)}
            >
              {disclosure.open ? copy.nav.closeMenu : copy.nav.openMenu}
            </button>
          </div>
        )}
        {!ownsProductLocale ? <nav
          id="homepage-mobile-navigation"
          data-home-mobile-navigation
          hidden={!disclosure.open}
          aria-label={copy.nav.ariaLabel}
          className="site-header__mobile-panel"
        >
          {links.map((link) => (
            <Link key={link.key} href={link.href} onNavigate={() => announce(link.href)}>
              {link.label}
            </Link>
          ))}
        </nav> : null}
      </div>
    </header>
  );
}

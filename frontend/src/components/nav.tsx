import Link from "next/link";

export function Nav() {
  return (
    <header className="sticky top-0 z-50 glass border-b border-black/5">
      <div className="container mx-auto px-4 h-14 flex items-center gap-6">
        <Link href="/" className="font-bold text-lg gradient-text">
          Theme Alpha
        </Link>
        <nav className="flex gap-4 text-sm text-muted-foreground">
          <Link href="/" className="hover:text-foreground transition-colors">
            主题
          </Link>
          <Link href="/signals" className="hover:text-foreground transition-colors">
            信号
          </Link>
        </nav>
      </div>
    </header>
  );
}

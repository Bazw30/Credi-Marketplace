import Navbar from './Navbar';
import ThemeToggle from './ThemeToggle';

export default function Header() {
  return (
    <header className="credi-glass-nav sticky top-0 z-40 text-[var(--foreground)]">
      <div className="mx-auto flex min-h-16 w-full max-w-[1440px] items-center gap-3 px-4 sm:px-6 lg:px-8">
        <div className="min-w-0 flex-1"><Navbar /></div>
        <ThemeToggle />
      </div>
    </header>
  );
}

"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { Crown, History, LogIn, LogOut, Menu, Moon, Play, Search, Settings, Sun, User, X } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { useSettings } from "@/lib/settings";

const links = [
  { href: "/play", label: "Play", icon: Play },
  { href: "/review", label: "Game Review", icon: Search },
  { href: "/history", label: "History", icon: History },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function NavBar() {
  const path = usePathname();
  const router = useRouter();
  const { user, logout, loading } = useAuth();
  const { settings, update } = useSettings();
  const [open, setOpen] = useState(false);

  const active = (href: string) => path === href || path.startsWith(href + "/");

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-panel/90 backdrop-blur">
      <div className="site-header-inner mx-auto flex h-14 max-w-7xl items-center gap-2 px-3 sm:px-5">
        <Link href="/" className="mr-2 flex items-center gap-2 text-lg font-extrabold tracking-tight">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-accent text-white">
            <Crown size={18} />
          </span>
          Gambit
        </Link>
        <nav className="hidden items-center gap-1 lg:flex">
          {links.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${
                active(href) ? "bg-panel2 text-fg" : "text-muted hover:bg-panel2 hover:text-fg"
              }`}
            >
              <Icon size={16} />
              {label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-1.5">
          <button
            className="btn btn-secondary !min-h-9 !px-2.5"
            aria-label="Toggle theme"
            onClick={() => update({ theme: settings.theme === "dark" ? "light" : "dark" })}
          >
            {settings.theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
          </button>
          {!loading &&
            (user ? (
              <div className="hidden items-center gap-1.5 sm:flex">
                <Link href="/profile" className="btn btn-secondary !min-h-9 !px-3">
                  <User size={16} />
                  {user.username}
                  <span className="text-xs text-muted">{user.rating}</span>
                </Link>
                <button
                  className="btn btn-secondary !min-h-9 !px-2.5"
                  aria-label="Log out"
                  onClick={async () => {
                    await logout();
                    router.push("/");
                  }}
                >
                  <LogOut size={16} />
                </button>
              </div>
            ) : (
              <div className="hidden items-center gap-1.5 sm:flex">
                <Link href="/login" className="btn btn-secondary !min-h-9 !px-3">
                  <LogIn size={16} /> Log in
                </Link>
                <Link href="/register" className="btn btn-primary !min-h-9 !px-3">
                  Sign up
                </Link>
              </div>
            ))}
          <button className="btn btn-secondary !min-h-9 !px-2.5 lg:hidden" aria-label="Menu" onClick={() => setOpen((o) => !o)}>
            {open ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>
      </div>
      {open && (
        <div className="border-t border-line bg-panel px-3 py-2 lg:hidden">
          {links.map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href} onClick={() => setOpen(false)} className="flex items-center gap-3 rounded-lg px-3 py-3 font-semibold hover:bg-panel2">
              <Icon size={18} /> {label}
            </Link>
          ))}
          {user ? (
            <>
              <Link href="/profile" onClick={() => setOpen(false)} className="flex items-center gap-3 rounded-lg px-3 py-3 font-semibold hover:bg-panel2">
                <User size={18} /> {user.username} <span className="text-xs text-muted">{user.rating}</span>
              </Link>
              <button
                className="flex w-full items-center gap-3 rounded-lg px-3 py-3 text-left font-semibold hover:bg-panel2"
                onClick={async () => {
                  setOpen(false);
                  await logout();
                  router.push("/");
                }}
              >
                <LogOut size={18} /> Log out
              </button>
            </>
          ) : (
            <>
              <Link href="/login" onClick={() => setOpen(false)} className="flex items-center gap-3 rounded-lg px-3 py-3 font-semibold hover:bg-panel2">
                <LogIn size={18} /> Log in
              </Link>
              <Link href="/register" onClick={() => setOpen(false)} className="flex items-center gap-3 rounded-lg px-3 py-3 font-semibold hover:bg-panel2">
                <User size={18} /> Sign up
              </Link>
            </>
          )}
        </div>
      )}
    </header>
  );
}

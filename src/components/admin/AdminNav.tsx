"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import logo from "@/assets/logo.png";
import {
  Menu,
  ShoppingCart,
  ClipboardList,
  Receipt,
  Package,
  Boxes,
  Users,
  UserCog,
  Wallet,
  BarChart3,
  Settings,
  Sun,
  Moon,
} from "lucide-react";
import { UserRole } from "@/lib/auth";
import { useTheme } from "@/hooks/useTheme";

type NavLink = { href: string; label: string; icon: typeof ShoppingCart; roles?: UserRole[] };

const operaciones: NavLink[] = [
  { href: "/admin/pos", label: "Punto de venta", icon: ShoppingCart },
  { href: "/admin/orders", label: "Pedidos", icon: ClipboardList },
  { href: "/admin/sales", label: "Ventas", icon: Receipt },
];

const administracion: NavLink[] = [
  { href: "/admin/products", label: "Productos", icon: Package },
  { href: "/admin/inventory", label: "Inventario", icon: Boxes },
  { href: "/admin/customers", label: "Clientes", icon: Users },
  { href: "/admin/users", label: "Personal", icon: UserCog, roles: ["admin"] },
  { href: "/admin/caja", label: "Caja", icon: Wallet },
  { href: "/admin/reports", label: "Reportes", icon: BarChart3 },
  { href: "/admin/settings", label: "Configuración", icon: Settings, roles: ["admin"] },
];

function NavGroup({
  title,
  links,
  role,
  pathname,
  onNavigate,
}: {
  title: string;
  links: NavLink[];
  role: UserRole;
  pathname: string;
  onNavigate: () => void;
}) {
  return (
    <div className="py-2">
      <p className="px-3 pb-1 text-xs uppercase tracking-wide text-[var(--color-text-muted)]">{title}</p>
      {links
        .filter((l) => !l.roles || l.roles.includes(role))
        .map((l) => {
          const Icon = l.icon;
          const active = pathname === l.href || pathname.startsWith(l.href + "/");
          return (
            <Link
              key={l.href}
              href={l.href}
              onClick={onNavigate}
              className={`flex items-center gap-2 px-3 py-2 text-sm font-medium rounded-lg mx-1 transition ${
                active
                  ? "bg-[var(--color-primary)] text-[var(--color-primary-foreground)]"
                  : "text-[var(--color-text)] hover:bg-[var(--color-bg)]"
              }`}
            >
              <Icon size={16} />
              {l.label}
            </Link>
          );
        })}
    </div>
  );
}

export default function AdminNav({ username, role }: { username: string; role: UserRole }) {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, toggle } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", onClickOutside);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onClickOutside);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/admin/login");
    router.refresh();
  };

  return (
    <nav className="bg-[var(--color-surface)] border-b border-[var(--color-border)] px-3 h-12 flex items-center gap-3 shadow-sm relative z-30">
      <div ref={containerRef} className="relative">
        <button
          onClick={() => setMenuOpen((v) => !v)}
          aria-label="Abrir menú"
          aria-expanded={menuOpen}
          className="flex items-center gap-2 text-[var(--color-text)] hover:bg-[var(--color-bg)] rounded-lg px-2 py-1.5"
        >
          <Menu size={20} />
          <Image src={logo} alt="Capitán Alitas" className="h-8 w-auto hidden sm:block" priority />
        </button>

        {menuOpen && (
          <div className="absolute left-0 top-full mt-1 w-64 bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl shadow-lg overflow-hidden">
            <NavGroup
              title="Operaciones"
              links={operaciones}
              role={role}
              pathname={pathname}
              onNavigate={() => setMenuOpen(false)}
            />
            <div className="border-t border-[var(--color-border)]" />
            <NavGroup
              title="Administración"
              links={administracion}
              role={role}
              pathname={pathname}
              onNavigate={() => setMenuOpen(false)}
            />
          </div>
        )}
      </div>

      <div className="ml-auto flex items-center gap-3">
        <button
          onClick={toggle}
          aria-label="Cambiar tema"
          className="text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
        >
          {theme === "light" ? <Moon size={18} /> : <Sun size={18} />}
        </button>
        <span className="text-sm text-[var(--color-text-muted)] hidden sm:inline">
          {username} ({role})
        </span>
        <button
          onClick={handleLogout}
          className="text-sm font-semibold px-3 py-1 rounded-xl bg-[var(--color-surface-secondary)] text-[var(--color-text)] hover:bg-[var(--color-border)]"
        >
          Cerrar sesión
        </button>
      </div>
    </nav>
  );
}

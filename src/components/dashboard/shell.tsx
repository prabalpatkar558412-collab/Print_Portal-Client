"use client";
import { useEffect, useState, useRef, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Grid2X2,
  Wallet,
  Plus,
  History,
  ReceiptText,
  CircleX,
  Headphones,
  MessagesSquare,
  Megaphone,
  UserRound,
  KeyRound,
  LogOut,
  Search,
  Bell,
  Menu,
  X,
  Sun,
  Moon,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ShieldCheck,
  Users,
  Network,
  Settings2,
  Cable,
  ChartNoAxesCombined,
  FileClock,
  CircleHelp,
  CircleCheck,
  CalendarDays,
  BadgeIndianRupee,
  Shield,
} from "lucide-react";
import { Brand } from "@/components/ui/brand";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/dialog";
import { ServiceIcon } from "./icons";
import { PortalProvider, usePortal, api } from "@/hooks/use-portal";
import type { DashboardData } from "@/types/portal";
import { initials, money, dateTime } from "@/lib/utils";
import { toast } from "sonner";
type NavItem = { label: string; href: string; icon: typeof Wallet; count?: number };
export function PortalApp({
  initialData,
  children,
}: {
  initialData: DashboardData;
  children: ReactNode;
}) {
  return (
    <PortalProvider initialData={initialData}>
      <Shell>{children}</Shell>
    </PortalProvider>
  );
}
function Shell({ children }: { children: ReactNode }) {
  const { data, mutate } = usePortal();
  const profile = data.profile;
  const base = `/${profile.role}`;
  const pathname = usePathname();
  const router = useRouter();
  const [mobile, setMobile] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [dark, setDark] = useState(false);
  const [notifications, setNotifications] = useState(false);
  const [search, setSearch] = useState("");
  const [profileMenu, setProfileMenu] = useState(false);
  useEffect(() => {
    const mode = localStorage.getItem("ast-theme") === "dark";
    setDark(mode);
    document.documentElement.classList.toggle("dark", mode);
  }, []);
  useEffect(() => {
    setMobile(false);
    setSearch("");
  }, [pathname]);
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchRef.current?.focus();
      }
      if (event.key === "Escape") setSearch("");
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);
  useEffect(() => {
    if (data.settings.primary_color)
      document.documentElement.style.setProperty(
        "--brand-primary",
        String(data.settings.primary_color),
      );
    const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (icon && data.settings.favicon_data) icon.href = String(data.settings.favicon_data);
  }, [data.settings.primary_color, data.settings.favicon_data]);
  function theme() {
    const next = !dark;
    setDark(next);
    localStorage.setItem("ast-theme", next ? "dark" : "light");
    document.documentElement.classList.toggle("dark", next);
  }
  async function signout() {
    try {
      await api("auth/logout", {});
      router.push("/login");
      router.refresh();
    } catch {
      toast.error("Could not sign out. Please try again.");
    }
  }
  const groups: { label: string; items: NavItem[] }[] =
    profile.role === "admin"
      ? [
          {
            label: "WORKSPACE",
            items: [
              { label: "Overview", href: "", icon: LayoutDashboard },
              { label: "User Management", href: "/users", icon: Users },
              { label: "Retailers", href: "/retailers", icon: UserRound },
              { label: "Distributors", href: "/distributors", icon: Network },
            ],
          },
          {
            label: "OPERATIONS",
            items: [
              { label: "Service Management", href: "/services", icon: Grid2X2 },
              { label: "Service Pricing", href: "/pricing", icon: BadgeIndianRupee },
              { label: "API Providers", href: "/providers", icon: Cable },
              { label: "Wallet Management", href: "/wallet", icon: Wallet },
              { label: "Recharge Requests", href: "/payments", icon: Plus },
              { label: "Transactions", href: "/transactions", icon: ReceiptText },
              { label: "Refund Management", href: "/refunds", icon: History },
              { label: "Commissions", href: "/commissions", icon: BadgeIndianRupee },
              { label: "Reports", href: "/reports", icon: ChartNoAxesCombined },
            ],
          },
          {
            label: "ADMINISTRATION",
            items: [
              { label: "Announcements", href: "/announcements", icon: Megaphone },
              { label: "Support Tickets", href: "/support", icon: MessagesSquare },
              { label: "Audit Logs", href: "/audit", icon: FileClock },
              { label: "Website Settings", href: "/settings", icon: Settings2 },
              { label: "Security Settings", href: "/security", icon: Shield },
            ],
          },
        ]
      : profile.role === "distributor"
        ? [
            {
              label: "WORKSPACE",
              items: [
                { label: "Dashboard", href: "", icon: LayoutDashboard },
                { label: "My Retailers", href: "/retailers", icon: Users },
                { label: "Retailer Activity", href: "/transactions", icon: ReceiptText },
              ],
            },
            {
              label: "BUSINESS",
              items: [
                { label: "Commissions", href: "/commissions", icon: BadgeIndianRupee },
                { label: "Credit Allocation", href: "/allocations", icon: Wallet },
                { label: "Wallet Overview", href: "/wallet", icon: Wallet },
                { label: "Reports", href: "/reports", icon: ChartNoAxesCombined },
              ],
            },
            {
              label: "SUPPORT & ACCOUNT",
              items: [
                { label: "Support Tickets", href: "/support", icon: Headphones },
                { label: "Announcements", href: "/announcements", icon: Megaphone },
                { label: "My Profile", href: "/profile", icon: UserRound },
                { label: "Change Password", href: "/password", icon: KeyRound },
              ],
            },
          ]
        : [
            { label: "MAIN", items: [{ label: "Dashboard", href: "", icon: LayoutDashboard }] },
            {
              label: "SERVICES",
              items: [{ label: "All Services", href: "/services", icon: Grid2X2 }],
            },
            {
              label: "WALLET",
              items: [
                { label: "Wallet Overview", href: "/wallet", icon: Wallet },
                { label: "Add Balance", href: "/wallet/add", icon: Plus },
                { label: "Wallet History", href: "/wallet/history", icon: History },
              ],
            },
            {
              label: "REPORTS",
              items: [
                { label: "Service History", href: "/history", icon: FileClock },
                { label: "Transactions", href: "/transactions", icon: ReceiptText },
                { label: "Failed Transactions", href: "/failed", icon: CircleX },
              ],
            },
            {
              label: "SUPPORT",
              items: [
                { label: "Get Support", href: "/support", icon: Headphones },
                { label: "My Tickets", href: "/tickets", icon: MessagesSquare },
                { label: "Announcements", href: "/announcements", icon: Megaphone },
              ],
            },
            {
              label: "ACCOUNT",
              items: [
                { label: "My Profile", href: "/profile", icon: UserRound },
                { label: "Change Password", href: "/password", icon: KeyRound },
              ],
            },
          ];
  const label =
    pathname === base
      ? "Dashboard"
      : pathname.includes("/services/")
        ? data.services.find((s) => pathname.endsWith(s.code))?.name || "Service"
        : groups.flatMap((g) => g.items).find((i) => `${base}${i.href}` === pathname)?.label ||
          "Workspace";
  return (
    <div className={`portal ${collapsed ? "sidebar-collapsed" : ""}`}>
      {mobile && (
        <button
          className="mobile-overlay"
          aria-label="Close navigation"
          onClick={() => setMobile(false)}
        />
      )}
      <aside className={`sidebar ${mobile ? "is-open" : ""}`}>
        <div className="sidebar-brand">
          <Brand
            compact={collapsed}
            name={String(data.settings.portal_name || "AS TECHNOLOGY")}
            logo={String(data.settings.logo_data || "")}
          />
          <button
            className="icon-button mobile-only"
            aria-label="Close menu"
            onClick={() => setMobile(false)}
          >
            <X size={20} />
          </button>
        </div>
        <div className="workspace-label">
          <span className="workspace-initial">
            {profile.role === "admin" ? <ShieldCheck size={18} /> : <UserRound size={18} />}
          </span>
          <div>
            <strong>
              {profile.role === "admin"
                ? "Admin workspace"
                : profile.role === "distributor"
                  ? "Distributor workspace"
                  : "Retailer workspace"}
            </strong>
            <small>Let&apos;s make things happen</small>
          </div>
          <ChevronDown size={14} />
        </div>
        <nav className="sidebar-nav">
          {groups.map((group) => (
            <div className="nav-group" key={group.label}>
              <p className="nav-group-label">{group.label}</p>
              {group.items.map((item) => (
                <Link
                  key={item.label}
                  title={collapsed ? item.label : undefined}
                  href={`${base}${item.href}`}
                  className={`nav-link ${pathname === `${base}${item.href}` ? "active" : ""}`}
                >
                  <item.icon size={19} strokeWidth={1.7} />
                  <span>{item.label}</span>
                  {item.label === "All Services" && <small>{data.services.length}</small>}
                </Link>
              ))}
              {profile.role === "retailer" &&
                group.label === "SERVICES" &&
                data.services.map((service) => (
                  <Link
                    href={`${base}/services/${service.code}`}
                    className={`nav-link service-nav ${pathname.endsWith(`/services/${service.code}`) ? "active" : ""}`}
                    key={service.id}
                    title={collapsed ? service.name : undefined}
                  >
                    <ServiceIcon icon={service.icon} size={18} />
                    <span>{service.name}</span>
                    {(!service.enabled || service.maintenance) && (
                      <span className="nav-unavailable" title="Unavailable" />
                    )}
                  </Link>
                ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-help">
            <span>
              <Headphones size={22} />
            </span>
            <strong>A little help?</strong>
            <p>We&apos;re here for your business.</p>
            <Link href={`${base}/support`}>
              Talk to support <CircleHelp size={15} />
            </Link>
          </div>
          <button className="nav-link logout" onClick={signout}>
            <LogOut size={18} />
            <span>Log out</span>
          </button>
          <button
            className="collapse-button"
            onClick={() => setCollapsed(!collapsed)}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? (
              <ChevronRight size={16} />
            ) : (
              <>
                <ChevronLeft size={16} />
                <span>Collapse menu</span>
              </>
            )}
          </button>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="topbar-start">
            <button
              className="icon-button mobile-only"
              onClick={() => setMobile(true)}
              aria-label="Open navigation"
            >
              <Menu size={23} />
            </button>
            <span className="breadcrumb">
              Workspace <ChevronRight size={14} />
              <strong>{label}</strong>
            </span>
            <div className="global-search">
              <Search size={18} />
              <input
                ref={searchRef}
                aria-label="Search services"
                placeholder="Search services..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <kbd>Ctrl K</kbd>
              {search && (
                <div className="search-results">
                  {data.services
                    .filter((s) =>
                      `${s.name} ${s.category}`.toLowerCase().includes(search.toLowerCase()),
                    )
                    .map((s) => (
                      <Link key={s.id} href={`${base}/services/${s.code}`}>
                        <ServiceIcon icon={s.icon} size={18} />
                        {s.name}
                        <span>{money(s.price)}</span>
                      </Link>
                    ))}
                  {!data.services.some((s) =>
                    s.name.toLowerCase().includes(search.toLowerCase()),
                  ) && <p>No matching services.</p>}
                </div>
              )}
            </div>
          </div>
          <div className="topbar-actions">
            <Button asChild className="top-wallet" size="sm">
              <Link href={`${base}/wallet`}>
                <Wallet size={17} />
                <span>{money(data.wallet.available)}</span>
                <span className="wallet-plus">
                  <Plus size={13} />
                </span>
              </Link>
            </Button>
            <button
              className="icon-button theme-toggle"
              onClick={theme}
              aria-label="Toggle color theme"
            >
              {dark ? <Sun size={20} /> : <Moon size={20} />}
            </button>
            <button
              className="icon-button notification-button"
              aria-label="Notifications"
              onClick={() => setNotifications(true)}
            >
              <Bell size={20} />
              {data.notifications.some((n) => !n.read) && <i />}
            </button>
            <div className="profile-wrap">
              <button
                className="avatar-button"
                aria-label="Open profile menu"
                onClick={() => setProfileMenu(!profileMenu)}
              >
                <span className="avatar">{initials(profile.full_name)}</span>
                <span className="avatar-online" />
              </button>
              {profileMenu && (
                <div className="profile-dropdown">
                  <strong>{profile.full_name}</strong>
                  <small>{profile.email}</small>
                  <Link href={`${base}/profile`} onClick={() => setProfileMenu(false)}>
                    <UserRound size={16} />
                    My profile
                  </Link>
                  <button onClick={signout}>
                    <LogOut size={16} />
                    Log out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>
        <main className="page-content">
          <div className="workspace-topline">
            <span>
              <span className="tiny-dot" /> YOUR DIGITAL SERVICE WORKSPACE
            </span>
            <span>
              <CalendarDays size={14} />
              {new Intl.DateTimeFormat("en-IN", {
                day: "numeric",
                month: "long",
                year: "numeric",
                timeZone: "Asia/Kolkata",
              }).format(new Date())}
            </span>
          </div>
          <div className="announcement-strip">
            <span className="announcement-icon">
              <Megaphone size={18} />
            </span>
            <span>
              <strong>Service update</strong>
              <span className="announcement-divider">|</span>
              {String(data.settings.announcement_banner || "Welcome to AS TECHNOLOGY.")}
            </span>
            <Badge tone={data.mode === "demo" ? "purple" : "success"}>
              {data.mode === "demo" ? "DEMO ENVIRONMENT" : "SECURE PORTAL"}
            </Badge>
          </div>
          {children}
          <footer className="page-footer">
            <span>© {new Date().getFullYear()} AS TECHNOLOGY. Built for your everyday.</span>
            <div>
              <Link href="/policies/privacy">Privacy</Link>
              <Link href="/policies/terms">Terms</Link>
              <Link href="/policies/refund">Refund policy</Link>
              <span>
                <ShieldCheck size={13} />
                Private service platform · Not a government website
              </span>
            </div>
          </footer>
        </main>
      </div>
      <Dialog
        open={notifications}
        onOpenChange={setNotifications}
        title="Your notifications"
        description="The latest updates from your workspace."
      >
        <div className="notification-list">
          {data.notifications.length ? (
            data.notifications.map((n) => (
              <article key={n.id}>
                <span className="icon-tile purple">
                  <Bell size={18} />
                </span>
                <div>
                  <strong>{String(n.title)}</strong>
                  <p>{String(n.body)}</p>
                  <small>{dateTime(n.created_at)}</small>
                </div>
                {!n.read && <span className="tiny-dot" />}
              </article>
            ))
          ) : (
            <p className="empty-state">You&apos;re all caught up.</p>
          )}
        </div>
        <Button
          variant="outline"
          onClick={async () => {
            try {
              await mutate("notifications/read", {});
              toast.success("Notifications marked as read");
            } catch {}
          }}
        >
          <CircleCheck size={16} />
          Mark all as read
        </Button>
      </Dialog>
    </div>
  );
}

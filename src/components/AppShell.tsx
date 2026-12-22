import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import {
  CalendarDays,
  BookOpen,
  FolderOpen,
  FileText,
  House,
  Pencil,
  Settings,
  Sparkles,
  ClipboardCheck,
  Bot,
  PenLine,
  Gauge,
  GraduationCap,
  Wrench,
  ChevronDown,
  Menu,
  X, Printer } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { useActivePlan } from "@/hooks/useActivePlan";
import { useIsAdmin } from "@/hooks/useRole";
import { usePremium } from "@/hooks/usePremium";
import { PremiumTag } from "@/components/PremiumGate";
import { LogoOnDark } from "@/components/Logo";
import { navHref } from "@/lib/premium-previews";


const MY_REVISION_TABS: readonly NavTab[] = [
  { to: "/library", label: "My Subjects", icon: BookOpen },
  { to: "/topics", label: "My Topics", icon: FolderOpen },
  { to: "/rate-topics", label: "Rate my topics", icon: Gauge },
  { to: "/topic-checker", label: "Topic Checker", icon: Printer },
  { to: "/knowledge-checker", label: "Knowledge Checker", icon: ClipboardCheck, premium: true },
  { to: "/exams", label: "Exam timetable", icon: CalendarDays, premium: true },
  { to: "/plan", label: "Revision Planner", icon: CalendarDays, premium: true },
  { to: "/ai-tutor", label: "Build my AI tutor", icon: Bot, premium: true },
  { to: "/practice-questions", label: "Practice questions", icon: PenLine, premium: true },
];

const FREE_RESOURCE_TABS: readonly NavTab[] = [
  { to: "/revision-guide", label: "Effective Revision", icon: GraduationCap },
  { to: "/papers", label: "Past Papers", icon: FileText },
  { to: "/sites", label: "Revision Links", icon: Sparkles },
  { to: "/revision-tools", label: "Revision Tools", icon: Wrench },
];

import type { LucideIcon } from "lucide-react";

const GROUPS: { label: string; items: readonly NavTab[] }[] = [
  { label: "My revision", items: MY_REVISION_TABS },
  { label: "Free resources", items: FREE_RESOURCE_TABS },
];

const ALL_TABS: readonly NavTab[] = [...MY_REVISION_TABS, ...FREE_RESOURCE_TABS];

type NavTab = { to: string; label: string; icon: LucideIcon; premium?: boolean };

const ADMIN_TAB = { to: "/admin", label: "Admin", icon: Settings } as const;

const MOBILE_PRIMARY = ["/library", "/topics"] as const;

export function AppShell({
  children,
  headerCentre,
}: {
  children: ReactNode;
  headerCentre?: ReactNode;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { plan, plans, setActive } = useActivePlan();
  const { isAdmin } = useIsAdmin();
  const { isPremium, loading: premiumLoading } = usePremium();
  const showUpgrade = !premiumLoading && !isPremium;
  const [moreOpen, setMoreOpen] = useState(false);
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const pathname = useLocation().pathname;

  useEffect(() => {
    if (!moreOpen) return;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, [moreOpen]);

  const isActive = (to: string) => pathname === to || pathname.startsWith(to + "/");
  const groupActive = (items: readonly { to: string }[]) => items.some((item) => isActive(item.to));

  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", search: {}, replace: true });
  }


  return (
    <div className="app-shell min-h-screen bg-background font-sans text-foreground">
      <div className="app-header sticky top-0 z-20 border-b border-border bg-background/90 text-structure-foreground backdrop-blur">
        <div className="mx-auto max-w-5xl px-4 pb-3 pt-4 sm:px-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <Link to="/" aria-label="Home" title="Home">
                <LogoOnDark />
              </Link>
              <div className="min-w-0 leading-none">
                {plan ? (
                  plans.length > 1 ? (
                    <select
                      value={plan.id}
                      onChange={(e) => setActive(e.target.value)}
                      className="mt-1 max-w-[150px] truncate bg-transparent text-[11px] font-semibold text-structure-foreground/75 focus:outline-none"
                    >
                      {plans.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} · {p.weeks} weeks
                        </option>
                      ))}
                    </select>
                  ) : (
                    <p className="mt-1 truncate text-[11px] font-semibold text-structure-foreground/75">
                      {plan.name} · {plan.weeks} weeks
                    </p>
                  )
                ) : null}
              </div>
            </div>

            {headerCentre}

            <div className="flex shrink-0 items-center gap-1">
              {plan ? (
                <Link
                  to="/edit-plan"
                  aria-label="Edit plan"
                  title="Edit plan"
                  className="grid size-9 place-items-center rounded-full text-structure-foreground/75 hover:bg-structure-foreground/10"
                >
                  <Pencil className="size-4" />
                </Link>
              ) : null}

              {showUpgrade ? (
                <Link
                  to="/upgrade"
                  className="hidden rounded-full bg-primary px-4 py-2 text-sm font-bold text-primary-foreground sm:inline-flex"
                >
                  Upgrade to Premium
                </Link>
              ) : (
                <Link
                  to="/setup"
                  className="hidden rounded-full bg-primary px-4 py-2 text-sm font-bold text-primary-foreground sm:inline-flex"
                >
                  {plan ? "Create another plan" : "Create plan"}
                </Link>
              )}
              <Link
                to="/account"
                className="hidden rounded-full px-3 py-2 text-[13px] font-bold text-structure-foreground/75 hover:bg-structure-foreground/10 sm:inline-flex"
              >
                Account
              </Link>
              <button
                onClick={signOut}
                className="hidden rounded-full px-3 py-2 text-[13px] font-bold text-structure-foreground/75 hover:bg-structure-foreground/10 sm:inline-flex"
              >
                Sign out
              </button>
            </div>
          </div>

          <nav className="app-nav mt-3 hidden border-t border-structure-foreground/15 sm:block" aria-label="Main navigation">
            <div className="flex items-stretch gap-1 pt-2">
              <Link
                to="/"
                className="flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-[8px] px-3 py-2 text-center text-structure-foreground/70"
                activeProps={{ className: "bg-structure-foreground/10 text-primary" }}
                activeOptions={{ exact: true }}
              >
                <House className="size-4 shrink-0" strokeWidth={2.5} />
                <span className="whitespace-nowrap text-[11px] font-bold leading-tight">Home</span>
              </Link>
              {GROUPS.map((group) => (
                <div
                  key={group.label}
                  className="relative"
                  onMouseEnter={() => setOpenGroup(group.label)}
                  onMouseLeave={() => setOpenGroup(null)}
                >
                  <button
                    type="button"
                    onClick={() => setOpenGroup(group.label)}
                    aria-expanded={openGroup === group.label}
                    className={`flex min-h-10 shrink-0 items-center gap-1.5 rounded-[8px] px-3 py-2 text-structure-foreground/70 ${
                      groupActive(group.items) ? "bg-structure-foreground/10 text-primary" : "hover:bg-structure-foreground/10"
                    }`}
                  >
                    <span className="whitespace-nowrap text-[11px] font-bold leading-tight">{group.label}</span>
                    <ChevronDown className="size-3.5 shrink-0" strokeWidth={2.5} />
                  </button>
                  {openGroup === group.label ? (
                    <div className="absolute left-0 top-full z-30 min-w-56 rounded-b-[8px] bg-structure p-2 shadow-lg ring-1 ring-structure-foreground/15">
                      {group.items.map((tab) => (
                        <Link
                          key={tab.to}
                          to={navHref(tab.to, tab.premium, showUpgrade)}
                          onClick={() => setOpenGroup(null)}
                          className={`flex items-center gap-3 whitespace-nowrap rounded-[8px] px-3 py-2.5 text-sm font-bold text-structure-foreground/80 hover:bg-structure-foreground/10 ${
                            isActive(tab.to) ? "bg-structure-foreground/10 text-primary" : ""
                          }`}
                        >
                          <tab.icon className="size-4 shrink-0" strokeWidth={2.5} />
                          {tab.label}
                          {tab.premium && showUpgrade ? <PremiumTag className="ml-auto" /> : null}
                        </Link>
                      ))}
                    </div>
                  ) : null}
                </div>
              ))}
              {isAdmin ? (
                <Link
                  to="/admin"
                  className="flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-[8px] px-3 py-2 text-center text-structure-foreground/70"
                  activeProps={{ className: "bg-structure-foreground/10 text-primary" }}
                  activeOptions={{ exact: true }}
                >
                  <Settings className="size-4 shrink-0" strokeWidth={2.5} />
                  <span className="whitespace-nowrap text-[11px] font-bold leading-tight">Admin</span>
                </Link>
              ) : null}
            </div>
          </nav>
          <nav className="relative mt-3 border-t border-structure-foreground/15 pt-2 sm:hidden" aria-label="Mobile navigation">
            <div className="grid grid-cols-4 gap-1">
              <Link to="/" className="flex min-h-12 flex-col items-center justify-center gap-1 rounded-[8px] px-1 text-structure-foreground/70" activeProps={{ className: "bg-structure-foreground/10 text-primary" }} activeOptions={{ exact: true }}>
                <House className="size-4" /><span className="text-[10px] font-bold">Home</span>
              </Link>
              {ALL_TABS.filter((tab) => (MOBILE_PRIMARY as readonly string[]).includes(tab.to)).map((tab) => (
                <Link key={tab.to} to={navHref(tab.to, tab.premium, showUpgrade)} className="flex min-h-12 flex-col items-center justify-center gap-1 rounded-[8px] px-1 text-structure-foreground/70" activeProps={{ className: "bg-structure-foreground/10 text-primary" }} activeOptions={{ exact: true }}>
                  <tab.icon className="size-4" strokeWidth={2.5} />
                  <span className="whitespace-nowrap text-[10px] font-bold">{tab.label}</span>
                </Link>
              ))}
              <button type="button" onClick={() => setMoreOpen((open) => !open)} aria-expanded={moreOpen} className="flex min-h-12 flex-col items-center justify-center gap-1 rounded-[8px] px-1 text-structure-foreground/70 hover:bg-structure-foreground/10">
                {moreOpen ? <X className="size-4" /> : <Menu className="size-4" />}
                <span className="text-[10px] font-bold">More</span>
              </button>
            </div>
            {moreOpen ? (
              <div className="fixed inset-0 z-50 flex flex-col bg-structure text-structure-foreground">
                <div className="flex items-center justify-between border-b border-structure-foreground/15 px-5 py-3">
                  <span className="text-sm font-bold">Menu</span>
                  <button
                    type="button"
                    onClick={() => setMoreOpen(false)}
                    aria-label="Close menu"
                    className="grid size-10 place-items-center rounded-full text-structure-foreground/75 hover:bg-structure-foreground/10"
                  >
                    <X className="size-5" />
                  </button>
                </div>
                <div className="flex-1 overflow-y-auto px-3 pb-10">
                  {GROUPS.map((group) => (
                    <div key={group.label}>
                      <p className="px-3 pb-1 pt-4 text-[10px] font-bold uppercase tracking-wide text-structure-foreground/50">{group.label}</p>
                      {group.items.map((tab) => (
                        <Link key={tab.to} to={navHref(tab.to, tab.premium, showUpgrade)} onClick={() => setMoreOpen(false)} className="flex items-center gap-3 rounded-[8px] px-3 py-3 text-sm font-bold text-structure-foreground/80 hover:bg-structure-foreground/10" activeProps={{ className: "bg-structure-foreground/10 text-primary" }}>
                          <tab.icon className="size-4 shrink-0" />{tab.label}
                          {tab.premium && showUpgrade ? <PremiumTag className="ml-auto" /> : null}
                        </Link>
                      ))}
                    </div>
                  ))}
                  <div className="mt-4 border-t border-structure-foreground/15 pt-2">
                    {isAdmin ? (
                      <Link to="/admin" onClick={() => setMoreOpen(false)} className="flex items-center gap-3 rounded-[8px] px-3 py-3 text-sm font-bold text-structure-foreground/80 hover:bg-structure-foreground/10" activeProps={{ className: "bg-structure-foreground/10 text-primary" }}>
                        <Settings className="size-4 shrink-0" />Admin
                      </Link>
                    ) : null}
                    {showUpgrade ? (
                      <Link to="/upgrade" onClick={() => setMoreOpen(false)} className="mb-2 block rounded-full bg-primary px-4 py-3 text-center text-sm font-bold text-primary-foreground">Upgrade to Premium</Link>
                    ) : null}
                    <Link to="/account" onClick={() => setMoreOpen(false)} className="flex items-center gap-3 rounded-[8px] px-3 py-3 text-sm font-bold text-structure-foreground/80 hover:bg-structure-foreground/10">Account</Link>
                    <button type="button" onClick={() => void signOut()} className="flex w-full items-center gap-3 rounded-[8px] px-3 py-3 text-left text-sm font-bold text-structure-foreground/80 hover:bg-structure-foreground/10">Sign out</button>
                  </div>
                </div>
              </div>
            ) : null}
          </nav>
        </div>
      </div>

      <main className="app-main mx-auto max-w-5xl px-4 pb-12 pt-6 sm:px-6">{children}</main>
    </div>
  );
}

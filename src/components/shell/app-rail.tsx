"use client";

import { cn } from "@/lib/utils";
import {
  BadgeCheck,
  CalendarCheck,
  ChevronsLeft,
  ChevronsRight,
  FilePenLine,
  GitCompareArrows,
  History,
  Info,
  LayoutDashboard,
  PiggyBank,
  ReceiptText,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

interface RailLink {
  href: string;
  label: string;
  icon: LucideIcon;
  isActive: (pathname: string) => boolean;
}

const VIEWS: RailLink[] = [
  {
    href: "/invoices",
    label: "Invoices",
    icon: LayoutDashboard,
    isActive: (pathname) => pathname === "/invoices",
  },
  {
    href: "/invoices/timesheets",
    label: "Timesheets",
    icon: CalendarCheck,
    isActive: (pathname) => pathname.startsWith("/invoices/timesheets"),
  },
  {
    href: "/invoices/costs",
    label: "Costs and margin",
    icon: PiggyBank,
    isActive: (pathname) => pathname.startsWith("/invoices/costs"),
  },
  {
    href: "/invoices/approvals",
    label: "Approvals",
    icon: BadgeCheck,
    isActive: (pathname) => pathname.startsWith("/invoices/approvals"),
  },
  {
    href: "/invoices/reconciliation",
    label: "Reconciliation",
    icon: GitCompareArrows,
    isActive: (pathname) => pathname.startsWith("/invoices/reconciliation"),
  },
  {
    href: "/invoices/activity",
    label: "Audit trail",
    icon: History,
    isActive: (pathname) => pathname.startsWith("/invoices/activity"),
  },
  {
    href: "/",
    label: "Editor",
    icon: FilePenLine,
    isActive: (pathname) => pathname === "/",
  },
];

const MORE: RailLink[] = [
  {
    href: "/en/about",
    label: "About",
    icon: Info,
    isActive: () => false,
  },
];

/**
 * The dark navigation rail. On a desktop it is a slim icon rail that opens
 * over the page into a sidebar with labels; on a phone the same element is the
 * top bar with the views as a row.
 */
export function AppRail() {
  const pathname = usePathname() ?? "/";
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    };

    window.addEventListener("keydown", onKeyDown);

    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen]);

  return (
    <>
      {isOpen ? (
        <button
          type="button"
          aria-label="Close the sidebar"
          className="fixed inset-0 z-40 hidden cursor-default bg-[#0d0f18]/25 backdrop-blur-[1px] lg:block"
          onClick={() => setIsOpen(false)}
        />
      ) : null}

      <aside
        aria-label="Main navigation"
        className={cn(
          "relative z-50 flex shrink-0 flex-col bg-rail text-white",
          "lg:fixed lg:inset-y-0 lg:left-0 lg:py-4 lg:transition-[width,box-shadow] lg:duration-300 lg:ease-out",
          isOpen
            ? "lg:w-[248px] lg:shadow-[24px_0_60px_-20px_rgb(13_15_24/0.5)]"
            : "lg:w-[76px]",
        )}
      >
        <div
          className={cn(
            "flex items-center gap-3 px-4 pt-3 lg:pt-0",
            isOpen ? "lg:px-4" : "lg:justify-center lg:px-0",
          )}
        >
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[12px] bg-brand shadow-[0_8px_18px_-8px_rgb(91_108_242/0.9)]">
            <ReceiptText className="h-[22px] w-[22px]" aria-hidden="true" />
          </span>
          <span
            className={cn("min-w-0 leading-tight", isOpen ? "" : "lg:hidden")}
          >
            <span className="block text-[16px] font-semibold tracking-[-0.01em]">
              EasyInvoice
            </span>
            <span className="block truncate text-[12px] text-rail-text">
              Invoices and payments
            </span>
          </span>
        </div>

        <div
          className={cn(
            "mt-4 hidden lg:flex",
            isOpen ? "px-3" : "justify-center",
          )}
        >
          <button
            type="button"
            onClick={() => setIsOpen((open) => !open)}
            aria-expanded={isOpen}
            aria-label={isOpen ? "Collapse the sidebar" : "Expand the sidebar"}
            title={isOpen ? "Collapse" : "Expand"}
            className={cn(
              "focus-ring flex h-9 items-center gap-3 rounded-[11px] text-rail-text transition-colors hover:bg-rail-2 hover:text-white",
              isOpen ? "w-full px-3" : "w-11 justify-center",
            )}
          >
            {isOpen ? (
              <ChevronsLeft className="h-[18px] w-[18px]" aria-hidden="true" />
            ) : (
              <ChevronsRight className="h-[18px] w-[18px]" aria-hidden="true" />
            )}
            {isOpen ? (
              <span className="text-[13px] font-medium">Collapse</span>
            ) : null}
          </button>
        </div>

        <nav
          aria-label="Views"
          className={cn(
            "mt-3 flex gap-1.5 overflow-x-auto px-4 pb-3 lg:mt-5 lg:flex-col lg:overflow-visible lg:pb-0",
            isOpen ? "lg:px-3" : "lg:items-center lg:px-0",
          )}
        >
          {VIEWS.map((link) => (
            <RailItem
              key={link.href}
              link={link}
              isOpen={isOpen}
              isActive={link.isActive(pathname)}
              onNavigate={() => setIsOpen(false)}
            />
          ))}
        </nav>

        <div
          className={cn(
            "mx-auto my-4 hidden h-px bg-rail-3 lg:block",
            isOpen ? "w-[calc(100%-24px)]" : "w-8",
          )}
        />

        <div
          className={cn(
            "hidden flex-col gap-1.5 lg:flex",
            isOpen ? "px-3" : "items-center",
          )}
        >
          {MORE.map((link) => (
            <RailItem
              key={link.href}
              link={link}
              isOpen={isOpen}
              isActive={false}
              onNavigate={() => setIsOpen(false)}
            />
          ))}
        </div>

        {isOpen ? (
          <div className="mt-auto hidden px-3 lg:block">
            <p className="rounded-[14px] bg-rail-2 p-3.5 text-[12px] leading-[17px] text-rail-text">
              Invoices are stored on the server against your access key. Keep
              the key safe: it is the only way back to them.
            </p>
          </div>
        ) : null}
      </aside>
    </>
  );
}

function RailItem({
  link,
  isOpen,
  isActive,
  onNavigate,
}: {
  link: RailLink;
  isOpen: boolean;
  isActive: boolean;
  onNavigate: () => void;
}) {
  const Icon = link.icon;

  return (
    <Link
      href={link.href}
      aria-label={link.label}
      aria-current={isActive ? "page" : undefined}
      title={link.label}
      onClick={onNavigate}
      className={cn(
        "focus-ring relative flex h-10 shrink-0 items-center gap-2.5 rounded-[12px] px-3.5 text-[13.5px] font-medium transition-colors lg:h-11",
        isOpen ? "lg:w-full lg:px-3" : "lg:w-11 lg:justify-center lg:px-0",
        isActive
          ? "bg-brand text-white shadow-[0_8px_18px_-10px_rgb(91_108_242/0.9)]"
          : "text-rail-text hover:bg-rail-2 hover:text-white",
      )}
    >
      <Icon
        className="h-[18px] w-[18px] shrink-0"
        strokeWidth={1.9}
        aria-hidden="true"
      />
      <span className={cn("whitespace-nowrap", isOpen ? "" : "lg:hidden")}>
        {link.label}
      </span>
    </Link>
  );
}

import { AppRail } from "@/components/shell/app-rail";

/**
 * The working app (editor and invoices) sits beside the dark rail. Marketing
 * pages live outside this group and keep their own layout.
 */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-canvas lg:block">
      <AppRail />
      <div className="min-w-0 flex-1 lg:pl-[76px]">{children}</div>
    </div>
  );
}

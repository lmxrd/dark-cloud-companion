import { Fragment, useEffect, useState, type ReactNode } from "react";
import { cn } from "cn";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Separator } from "@/components/ui/separator";
import { SidebarInset, SidebarProvider, SidebarTrigger, useSidebar } from "@/components/ui/sidebar";
import { AppSidebar, ProfileButton } from "@/components/AppSidebar";
import { AppLinks } from "@/components/AppLinks";
import { BottomNav } from "@/components/BottomNav";
import { InstallPrompt } from "@/components/InstallPrompt";
import { MovedBanner } from "@/components/MovedBanner";
import { StorageBanner } from "@/components/StorageBanner";
import { UpdatePrompt } from "@/components/UpdatePrompt";
import { useStore } from "@nanostores/react";
import { crumbsFor, type Crumb } from "@/components/nav";
import { $pageName } from "@/lib/app/page-name";
import { withBase, withRoot } from "@/lib/app/base";
import { useTranslations } from "@/i18n";

function AppHeader({
  pathname,
  page,
  parents,
}: {
  pathname: string;
  page?: string;
  parents?: Crumb[];
}) {
  const t = useTranslations();
  const { state } = useSidebar();
  // A page that learns its name in the browser says it here (a guide opened by its id).
  const named = useStore($pageName);
  const crumbs = crumbsFor(t, pathname, named ?? page, parents);
  return (
    <header
      className={cn(
        "flex shrink-0 items-center gap-2 px-4 transition-[height] duration-200 ease-linear",
        state === "collapsed" ? "h-12" : "h-16",
      )}
    >
      {/* Phones navigate with the bottom tab bar instead of the sidebar sheet. */}
      <SidebarTrigger className="hidden md:inline-flex" />
      <Separator
        orientation="vertical"
        className="hidden data-vertical:h-4 data-vertical:self-center md:block"
      />
      <a href={withBase("/")} className="shrink-0 md:hidden" aria-label={t("app.name")}>
        <img src={withRoot("/logo.svg")} alt="" className="size-7" />
      </a>
      <Breadcrumb className="min-w-0">
        <BreadcrumbList>
          {crumbs.map((crumb, i) => (
            <Fragment key={`${crumb.label}-${i}`}>
              {i > 0 && <BreadcrumbSeparator />}
              <BreadcrumbItem>
                {crumb.href && i < crumbs.length - 1 ? (
                  <BreadcrumbLink render={<a href={withBase(crumb.href)} />}>
                    {crumb.label}
                  </BreadcrumbLink>
                ) : (
                  <BreadcrumbPage>{crumb.label}</BreadcrumbPage>
                )}
              </BreadcrumbItem>
            </Fragment>
          ))}
        </BreadcrumbList>
      </Breadcrumb>
      <AppLinks className="ml-auto md:hidden" />
      <ProfileButton className="md:hidden" />
    </header>
  );
}

/**
 * Sidebar shell around every page: flat sidebar (icon rail when collapsed, sheet on mobile), a
 * slim header with a breadcrumb, and the plain page area.
 */
export function AppShell({
  pathname,
  page,
  parents,
  wide = false,
  children,
}: {
  pathname: string;
  /** The current page's name for the breadcrumb, when the path doesn't say it (a weapon's id). */
  page?: string;
  /** Crumbs between a database list and the page (a monster form's class). */
  parents?: Crumb[];
  /** The whole width for the page (an editor), not the reading width. */
  wide?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(true);
  useEffect(() => {
    // The sidebar persists its state in a cookie, but a static site can only read it on the client.
    const match = document.cookie.match(/(?:^|;\s*)sidebar_state=([^;]*)/);
    if (match) setOpen(decodeURIComponent(match[1]) !== "false");
  }, []);

  return (
    <SidebarProvider open={open} onOpenChange={setOpen}>
      <AppSidebar pathname={pathname} />
      {/* min-w-0: a row that scrolls sideways (the category chips) must not widen the page. */}
      <SidebarInset className="min-w-0">
        <MovedBanner />
        <AppHeader pathname={pathname} page={page} parents={parents} />
        {/* On phones, leave room for the fixed tab bar and the home indicator below it. */}
        <div
          className={cn(
            "mx-auto w-full px-4 pt-6 pb-[calc(6rem+env(safe-area-inset-bottom))] md:pb-6",
            !wide && "max-w-5xl",
          )}
        >
          <StorageBanner />
          {children}
        </div>
        <BottomNav pathname={pathname} />
        <UpdatePrompt />
        <InstallPrompt />
      </SidebarInset>
    </SidebarProvider>
  );
}

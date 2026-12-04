
import { NavigationLink } from "./NavigationLink";
import { useLocation } from "react-router-dom";
import { useEffect, useRef, useState } from "react";
import { ChevronRight, Clock3, Folder, House, MoreHorizontal, Settings, ShieldCheck, Star, Trash2, UsersRound, X } from "lucide-react";
import { MeghVaultLogo } from "@/components/brand/MeghVaultLogo";
import { useCurrentUserProfile } from "@/lib/hooks/use-current-user-profile";
import { MOBILE_NAVIGATION_MEDIA_QUERY } from "./mobile-navigation-breakpoint";
import styles from "./MobileNavigation.module.css";

const primaryLinks = [
  { href: "/", label: "Home", Icon: House, tone: "blue" },
  { href: "/directory", label: "My Drive", Icon: Folder, tone: "violet" },
  { href: "/shared", label: "Shared", Icon: UsersRound, tone: "green" },
  { href: "/trash", label: "Trash", Icon: Trash2, tone: "red" },
];
const moreLinks = [
  { href: "/recent", label: "Recent", description: "Your latest workspace activity", Icon: Clock3, tone: "violet" },
  { href: "/starred", label: "Starred", description: "Important files, close at hand", Icon: Star, tone: "pink" },
  { href: "/admin", label: "Admin", description: "Manage users, roles and storage", Icon: ShieldCheck, tone: "blue" },
  { href: "/settings", label: "Settings", description: "Personalize your MeghVault", Icon: Settings, tone: "slate" },
];
export function MobileNavigation() {
  const { pathname } = useLocation();
  const profileQuery = useCurrentUserProfile();
  const isAdmin = !profileQuery.isFetching && !profileQuery.isError && profileQuery.data?.role === "Admin";
  const visibleMoreLinks = isAdmin ? moreLinks : moreLinks.filter((link) => link.href !== "/admin");
  const dialogRef = useRef<HTMLDialogElement>(null);
  const moreRef = useRef<HTMLButtonElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const isActive = (href: string) => href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`) || (href === "/admin" && pathname.startsWith("/user/"));
  const moreActive = visibleMoreLinks.some(({ href }) => isActive(href));

  function closeSheet() { dialogRef.current?.close(); }
  function openSheet() {
    if (!dialogRef.current?.open) { dialogRef.current?.showModal(); setIsOpen(true); }
  }

  useEffect(() => {
    const media = window.matchMedia(MOBILE_NAVIGATION_MEDIA_QUERY);
    const closeOnDesktop = () => { if (!media.matches) dialogRef.current?.close(); };
    media.addEventListener("change", closeOnDesktop);
    return () => media.removeEventListener("change", closeOnDesktop);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previousOverflow; };
  }, [isOpen]);

  return <>
    <nav className={styles.bottomBar} aria-label="Mobile workspace navigation">
      {primaryLinks.map(({ href, label, Icon, tone }) => <NavigationLink key={href} href={href}
        className={`${styles.navItem} ${styles[tone]} ${isActive(href) ? styles.active : ""}`}
        aria-current={isActive(href) ? "page" : undefined}>
        <span className={styles.navIcon}><Icon aria-hidden="true" /></span><span>{label}</span>
      </NavigationLink>)}
      <button ref={moreRef} className={`${styles.navItem} ${styles.moreItem} ${moreActive || isOpen ? styles.active : ""}`}
        type="button" aria-label="More navigation options" aria-haspopup="dialog" aria-expanded={isOpen} aria-controls="mobile-more-sheet" onClick={openSheet}>
        <span className={styles.navIcon}><MoreHorizontal aria-hidden="true" /></span><span>More</span>
      </button>
    </nav>

    <dialog ref={dialogRef} className={styles.sheet} data-radius-surface="panel" id="mobile-more-sheet" aria-labelledby="more-sheet-title"
      onClose={() => { setIsOpen(false); moreRef.current?.focus(); }}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) closeSheet();
      }}>
      <div className={styles.sheetContent}>
        <span className={styles.handle} aria-hidden="true" />
        <div className={styles.sheetHeader}>
          <MeghVaultLogo compact className={styles.logo} />
          <div><h2 id="more-sheet-title">Your workspace</h2><p>Everything else, in one place.</p></div>
          <button className={styles.closeButton} type="button" aria-label="Close more navigation" onClick={closeSheet} autoFocus><X aria-hidden="true" /></button>
        </div>
        <nav className={styles.moreLinks} aria-label="More workspace pages">
          {visibleMoreLinks.map(({ href, label, description, Icon, tone }) => <NavigationLink key={href} href={href} onClick={closeSheet}
            className={`${styles.moreLink} ${styles[tone]} ${isActive(href) ? styles.current : ""}`} aria-current={isActive(href) ? "page" : undefined}>
            <span className={styles.linkIcon}><Icon aria-hidden="true" /></span>
            <span className={styles.linkCopy}><strong>{label}</strong><span>{description}</span></span>
            <ChevronRight className={styles.chevron} aria-hidden="true" />
          </NavigationLink>)}
        </nav>
      </div>
    </dialog>
  </>;
}

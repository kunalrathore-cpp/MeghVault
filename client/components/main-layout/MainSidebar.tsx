
import { NavigationLink } from "./NavigationLink";
import { createPortal } from "react-dom";
import { StorageMeter } from "@/components/account-storage/StorageMeter";
import { useLocation } from "react-router-dom";
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent } from "react";
import {
  ChevronsLeft, ChevronsRight, ChevronRight, Clock3, Folder, House,
  ShieldCheck, Settings, Star, Trash2, UsersRound,
} from "lucide-react";
import { MeghVaultLogo } from "@/components/brand/MeghVaultLogo";
import { resolveProfileImageSrc } from "@/lib/api/user-profile";
import { useCurrentUserProfile } from "@/lib/hooks/use-current-user-profile";
import {
  getFullSidebarWidth,
  SIDEBAR_COLLAPSE_THRESHOLD,
  useMainLayoutStore,
} from "@/stores/main-layout.store";
import styles from "./MainSidebar.module.css";

type ProfilePopoverPosition = { top: number; left: number };

const primaryNavigation = [
  { href: "/", label: "Home", icon: House, danger: false },
  { href: "/directory", label: "My Drive", icon: Folder, danger: false },
  { href: "/shared", label: "Shared", icon: UsersRound, danger: false },
  { href: "/recent", label: "Recent", icon: Clock3, danger: false },
  { href: "/starred", label: "Starred", icon: Star, danger: false },
  { href: "/admin", label: "Admin", icon: ShieldCheck, danger: false },
  { href: "/trash", label: "Trash", icon: Trash2, danger: true },
] as const;

export function MainSidebar() {
  const { pathname } = useLocation();
  const isCollapsed = useMainLayoutStore((state) => state.isSidebarCollapsed);
  const sidebarWidth = useMainLayoutStore((state) => state.sidebarWidth);
  const isMobileSidebarOpen = useMainLayoutStore((state) => state.isMobileSidebarOpen);
  const toggleSidebar = useMainLayoutStore((state) => state.toggleSidebar);
  const expandSidebar = useMainLayoutStore((state) => state.expandSidebar);
  const expandSidebarFully = useMainLayoutStore((state) => state.expandSidebarFully);
  const collapseSidebar = useMainLayoutStore((state) => state.collapseSidebar);
  const setSidebarWidth = useMainLayoutStore((state) => state.setSidebarWidth);
  const persistSidebarWidth = useMainLayoutStore((state) => state.persistSidebarWidth);
  const setSidebarResizing = useMainLayoutStore((state) => state.setSidebarResizing);
  const closeMobileSidebar = useMainLayoutStore((state) => state.closeMobileSidebar);
  const [isBrandSwapHovering, setIsBrandSwapHovering] = useState(false);
  const [isResizeTooltipVisible, setIsResizeTooltipVisible] = useState(false);
  const [profilePopoverOpen, setProfilePopoverOpen] = useState(false);
  const [profilePopoverPosition, setProfilePopoverPosition] = useState<ProfilePopoverPosition>({ top: 12, left: 110 });
  const profilePopoverId = useId();
  const profileTriggerRef = useRef<HTMLButtonElement>(null);
  const profilePopoverRef = useRef<HTMLDivElement>(null);
  const profileCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const profilePointerTypeRef = useRef<string | null>(null);
  const profileKeyboardFocusedRef = useRef(false);
  const profileQuery = useCurrentUserProfile();
  const profile = profileQuery.data ?? null;
  const [profileImageFailed, setProfileImageFailed] = useState(false);

  useEffect(() => {
    function handleSidebarShortcut(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "b") {
        event.preventDefault();
        setIsBrandSwapHovering(false);
        toggleSidebar();
      }
    }
    window.addEventListener("keydown", handleSidebarShortcut);
    return () => window.removeEventListener("keydown", handleSidebarShortcut);
  }, [toggleSidebar]);

  function showCollapsedExpandControl() {
    if (isCollapsed) setIsBrandSwapHovering(true);
  }

  function handleResizePointerDown(event: PointerEvent<HTMLButtonElement>) {
    if (event.button !== 0) return;
    event.preventDefault();
    setIsResizeTooltipVisible(true);
    const resizeHandle = event.currentTarget;
    const startX = event.clientX;
    const wasCollapsed = isCollapsed;
    const startWidth = wasCollapsed ? SIDEBAR_COLLAPSE_THRESHOLD : Math.max(sidebarWidth, SIDEBAR_COLLAPSE_THRESHOLD);
    let isCurrentlyCollapsed = wasCollapsed;
    let latestClientX = startX;
    let lastAppliedWidth = startWidth;
    let animationFrame: number | null = null;
    setSidebarResizing(true);

    const applyResize = () => {
      animationFrame = null;
      const delta = latestClientX - startX;
      if (Math.abs(delta) < 4) return;
      if (wasCollapsed && isCurrentlyCollapsed && delta < 12) return;
      const nextWidth = startWidth + delta;
      if (!isCurrentlyCollapsed && nextWidth <= SIDEBAR_COLLAPSE_THRESHOLD) {
        collapseSidebar();
        isCurrentlyCollapsed = true;
        setIsBrandSwapHovering(false);
        return;
      }
      if (isCurrentlyCollapsed && nextWidth <= SIDEBAR_COLLAPSE_THRESHOLD) return;
      if (isCurrentlyCollapsed) {
        setIsBrandSwapHovering(false);
        expandSidebar();
        isCurrentlyCollapsed = false;
      }
      const boundedWidth = Math.min(Math.max(nextWidth, SIDEBAR_COLLAPSE_THRESHOLD), getFullSidebarWidth());
      if (boundedWidth !== lastAppliedWidth) {
        lastAppliedWidth = boundedWidth;
        setSidebarWidth(boundedWidth);
      }
    };

    const handlePointerMove = (moveEvent: globalThis.PointerEvent) => {
      if (moveEvent.pointerId !== event.pointerId) return;
      latestClientX = moveEvent.clientX;
      if (animationFrame === null) animationFrame = window.requestAnimationFrame(applyResize);
    };

    const cleanup = () => {
      if (animationFrame !== null) {
        window.cancelAnimationFrame(animationFrame);
        applyResize();
      }
      persistSidebarWidth();
      setSidebarResizing(false);
      setIsResizeTooltipVisible(false);
      resizeHandle.removeEventListener("pointermove", handlePointerMove);
      resizeHandle.removeEventListener("pointerup", cleanup);
      resizeHandle.removeEventListener("pointercancel", cleanup);
      resizeHandle.removeEventListener("lostpointercapture", cleanup);
      if (resizeHandle.hasPointerCapture(event.pointerId)) resizeHandle.releasePointerCapture(event.pointerId);
    };

    resizeHandle.setPointerCapture(event.pointerId);
    resizeHandle.addEventListener("pointermove", handlePointerMove);
    resizeHandle.addEventListener("pointerup", cleanup, { once: true });
    resizeHandle.addEventListener("pointercancel", cleanup, { once: true });
    resizeHandle.addEventListener("lostpointercapture", cleanup, { once: true });
  }

  function handleResizeKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    if (event.key === "Home") collapseSidebar();
    else if (event.key === "End") expandSidebarFully();
    else if (event.key === "ArrowLeft" && !isCollapsed) {
      const nextWidth = sidebarWidth - 20;
      if (nextWidth <= SIDEBAR_COLLAPSE_THRESHOLD) collapseSidebar();
      else setSidebarWidth(nextWidth);
    } else if (event.key === "ArrowRight") {
      if (isCollapsed) {
        expandSidebar();
        setSidebarWidth(SIDEBAR_COLLAPSE_THRESHOLD + 20);
      } else setSidebarWidth(sidebarWidth + 20);
    }
  }

  function handleToggleSidebar() {
    setIsBrandSwapHovering(false);
    toggleSidebar();
  }
  const fullSidebarWidth = getFullSidebarWidth();
  const isSidebarFullyExpanded = !isCollapsed && sidebarWidth >= fullSidebarWidth;
  const profileName = profile?.name || "Account";
  const profileEmail = profile?.email || "";
  const profileInitial = (profile?.name || profile?.email || "A").charAt(0).toUpperCase();
  const profileImageSrc = resolveProfileImageSrc(profile?.profile);
  const isCompactProfile = isCollapsed && !isMobileSidebarOpen;

  const updateProfilePopoverPosition = useCallback(() => {
    const trigger = profileTriggerRef.current;
    if (!trigger || typeof window === "undefined") return;

    const rect = trigger.getBoundingClientRect();
    const popoverWidth = Math.min(280, Math.max(220, window.innerWidth - 24));
    const popoverHeight = 150;
    const maxLeft = Math.max(12, window.innerWidth - popoverWidth - 12);
    const maxTop = Math.max(12, window.innerHeight - popoverHeight - 12);
    setProfilePopoverPosition({
      left: Math.min(Math.max(rect.right + 12, 12), maxLeft),
      top: Math.min(Math.max(rect.top + rect.height / 2 - popoverHeight / 2, 12), maxTop),
    });
  }, []);

  function openProfilePopover() {
    if (profileCloseTimerRef.current) clearTimeout(profileCloseTimerRef.current);
    profileCloseTimerRef.current = null;
    updateProfilePopoverPosition();
    setProfilePopoverOpen(true);
  }

  function closeProfilePopover() {
    if (profileCloseTimerRef.current) clearTimeout(profileCloseTimerRef.current);
    profileCloseTimerRef.current = null;
    setProfilePopoverOpen(false);
  }

  function scheduleProfilePopoverClose() {
    if (profileKeyboardFocusedRef.current) return;
    if (profileCloseTimerRef.current) clearTimeout(profileCloseTimerRef.current);
    profileCloseTimerRef.current = setTimeout(() => {
      setProfilePopoverOpen(false);
      profileCloseTimerRef.current = null;
    }, 180);
  }

  useEffect(() => useMainLayoutStore.subscribe((state) => {
    if (!state.isSidebarCollapsed || state.isMobileSidebarOpen) {
      setProfilePopoverOpen(false);
    }
  }), []);

  useEffect(() => {
    if (!isCompactProfile || !profilePopoverOpen) return;

    const handleOutsidePointerDown = (event: globalThis.PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (profileTriggerRef.current?.contains(target) || profilePopoverRef.current?.contains(target)) return;
      setProfilePopoverOpen(false);
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setProfilePopoverOpen(false);
    };
    const reposition = () => updateProfilePopoverPosition();

    document.addEventListener("pointerdown", handleOutsidePointerDown);
    document.addEventListener("keydown", handleEscape);
    window.addEventListener("resize", reposition);
    window.addEventListener("scroll", reposition, true);
    return () => {
      document.removeEventListener("pointerdown", handleOutsidePointerDown);
      document.removeEventListener("keydown", handleEscape);
      window.removeEventListener("resize", reposition);
      window.removeEventListener("scroll", reposition, true);
    };
  }, [isCompactProfile, profilePopoverOpen, updateProfilePopoverPosition]);

  useEffect(() => () => {
    if (profileCloseTimerRef.current) clearTimeout(profileCloseTimerRef.current);
  }, []);

  return (
    <>
      <aside className={`${styles.sidebar} ${isCollapsed ? styles.collapsed : ""} ${isSidebarFullyExpanded ? styles.sidebarFullyExpanded : ""} ${isMobileSidebarOpen ? styles.mobileOpen : ""}`} data-radius-surface="panel" data-glass-appearance="custom" aria-label="Main navigation">
        <div className={styles.sidebarHeader}>
          <div className={`${styles.brandSwap} ${isBrandSwapHovering ? styles.brandSwapHovering : ""}`} onFocus={showCollapsedExpandControl} onPointerEnter={showCollapsedExpandControl} onPointerLeave={() => setIsBrandSwapHovering(false)} onPointerMove={showCollapsedExpandControl}>
            <MeghVaultLogo className={styles.brandLogo} compact={isCollapsed} />
            <button className={styles.collapseButton} type="button" aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"} title={isCollapsed ? "Expand sidebar" : "Collapse sidebar"} onClick={handleToggleSidebar}>
              {isCollapsed ? <ChevronsRight aria-hidden="true" /> : <ChevronsLeft aria-hidden="true" />}
            </button>
          </div>
        </div>

        <nav className={styles.navigation} aria-label="Workspace navigation">
          <div className={styles.navigationGroup}>
            {primaryNavigation.map(({ href, label, icon: Icon, danger }) => {
              const isActive = href === "/" ? pathname === "/" : pathname.startsWith(href) || (href === "/admin" && pathname.startsWith("/user/"));
              if (href === "/admin" && profile?.role !== "Admin") return null;
              return (
                <NavigationLink className={`${styles.navigationLink} ${isActive ? styles.active : ""} ${danger ? styles.danger : ""}`} href={href} key={href} aria-current={isActive ? "page" : undefined} title={isCollapsed ? label : undefined} onClick={closeMobileSidebar}>
                  <span className={styles.navigationIconWrap} aria-hidden="true"><Icon className={styles.navigationIcon} /></span>
                  <span className={styles.navigationLabel}>{label}</span>
                  {isActive ? <ChevronRight className={styles.navigationArrow} aria-hidden="true" /> : null}
                </NavigationLink>
              );
            })}
          </div>
          <div className={styles.navigationDivider} />
          <NavigationLink className={`${styles.navigationLink} ${styles.settingsLink} ${pathname.startsWith("/settings") ? styles.active : ""}`} href="/settings" aria-current={pathname.startsWith("/settings") ? "page" : undefined} title={isCollapsed ? "Settings" : undefined} onClick={closeMobileSidebar}>
            <span className={styles.navigationIconWrap} aria-hidden="true"><Settings className={styles.navigationIcon} /></span>
            <span className={styles.navigationLabel}>Settings</span>
          </NavigationLink>
        </nav>

        <div className={styles.sidebarBottom}>
          <StorageMeter className={styles.storageCard} storage={profileQuery.data?.storage} collapsed={isCollapsed && !isMobileSidebarOpen} />
          {isCompactProfile ? (
            <button
              ref={profileTriggerRef}
              className={styles.profileCard}
              data-radius-surface="card"
              type="button"
              aria-label={`${profileName}${profileEmail ? `, ${profileEmail}` : ""}. Hover or focus for account details.`}
              aria-describedby={profilePopoverOpen ? profilePopoverId : undefined}
              aria-expanded={profilePopoverOpen}
              onPointerDown={(event) => { profilePointerTypeRef.current = event.pointerType; }}
              onPointerEnter={(event) => { if (event.pointerType === "mouse") openProfilePopover(); }}
              onPointerLeave={(event) => { if (event.pointerType === "mouse") scheduleProfilePopoverClose(); }}
              onFocus={(event) => {
                if (event.currentTarget.matches(":focus-visible")) {
                  profileKeyboardFocusedRef.current = true;
                  openProfilePopover();
                }
              }}
              onBlur={() => {
                profileKeyboardFocusedRef.current = false;
                scheduleProfilePopoverClose();
              }}
              onClick={(event) => {
                if (profilePointerTypeRef.current === "touch") {
                  if (profilePopoverOpen) closeProfilePopover();
                  else openProfilePopover();
                } else if (event.detail === 0 && !profileKeyboardFocusedRef.current) {
                  openProfilePopover();
                }
              }}
            >
              {profileImageSrc && !profileImageFailed ? (
                <img className={styles.profileImage} src={profileImageSrc} alt="" width={42} height={42} decoding="async" referrerPolicy="no-referrer" onError={() => setProfileImageFailed(true)} />
              ) : <span className={`${styles.profileImage} ${styles.profileFallback}`} aria-hidden="true">{profileInitial}</span>}
            </button>
          ) : (
            <div className={styles.profileCard} data-radius-surface="card" aria-label="Signed-in account">
            {profileImageSrc && !profileImageFailed ? (
              <img className={styles.profileImage} src={profileImageSrc} alt="" width={42} height={42} decoding="async" referrerPolicy="no-referrer" onError={() => setProfileImageFailed(true)} />
            ) : <span className={`${styles.profileImage} ${styles.profileFallback}`} aria-hidden="true">{profileInitial}</span>}
            <div className={styles.profileDetails}>
              <strong>{profileName}</strong>
              <span>{profileEmail}</span>
            </div>
            </div>
          )}
        </div>

        <button className={styles.resizeHandle} type="button" aria-label="Resize sidebar. Drag or use arrow keys" onPointerDown={handleResizePointerDown} onKeyDown={handleResizeKeyDown} onPointerEnter={() => setIsResizeTooltipVisible(true)} onPointerLeave={() => setIsResizeTooltipVisible(false)} onFocus={() => setIsResizeTooltipVisible(true)} onBlur={() => setIsResizeTooltipVisible(false)} />
      </aside>
      {isCompactProfile && profilePopoverOpen && typeof document !== "undefined" ? createPortal(
        <div
          ref={profilePopoverRef}
          id={profilePopoverId}
          className={styles.profilePopover}
          role="tooltip"
          style={{ top: profilePopoverPosition.top, left: profilePopoverPosition.left }}
          onPointerEnter={() => {
            if (profileCloseTimerRef.current) clearTimeout(profileCloseTimerRef.current);
            profileCloseTimerRef.current = null;
          }}
          onPointerLeave={scheduleProfilePopoverClose}
        >
          <div className={styles.profilePopoverIdentity}>
            {profileImageSrc && !profileImageFailed ? (
              <img className={styles.profilePopoverImage} src={profileImageSrc} alt="" width={44} height={44} decoding="async" referrerPolicy="no-referrer" />
            ) : <span className={`${styles.profilePopoverImage} ${styles.profileFallback}`} aria-hidden="true">{profileInitial}</span>}
            <div className={styles.profilePopoverDetails}>
              <strong>{profileName}</strong>
              <span>{profile?.role || "User"}</span>
            </div>
          </div>
          <p className={styles.profilePopoverEmail}>{profileEmail || "Email unavailable"}</p>
        </div>,
        document.body,
      ) : null}
      <span className={`${styles.resizeTooltip} ${isResizeTooltipVisible ? styles.resizeTooltipVisible : ""}`} role="tooltip">Resize sidebar <kbd>Ctrl+B</kbd></span>
    </>
  );
}




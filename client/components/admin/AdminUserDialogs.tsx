
import { useEffect, useId, useState } from "react";
import { CalendarDays, KeyRound, ShieldCheck, Trash2, X } from "lucide-react";
import type { AdminUser, AdminUserRole } from "./admin.types";
import styles from "./AdminUserDialogs.module.css";

type AdminUserDialogsProps = {
  roleUser: AdminUser | null;
  deleteUser: AdminUser | null;
  isUpdatingRole: boolean;
  isDeleting: boolean;
  onCloseRole: () => void;
  onCloseDelete: () => void;
  onSaveRole: (userId: string, nextRole: AdminUserRole) => void;
  onConfirmDelete: (user: AdminUser) => void;
};

function useEscapeClose(open: boolean, onClose: () => void) {
  useEffect(() => {
    if (!open) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [open, onClose]);
}

function UserRoleDialog({ user, isUpdating, onClose, onSave }: {
  user: AdminUser;
  isUpdating: boolean;
  onClose: () => void;
  onSave: (userId: string, role: AdminUserRole) => void;
}) {
  const titleId = useId();
  const [role, setRole] = useState<AdminUserRole>(user.role);
  useEscapeClose(true, onClose);
  const roles: { value: AdminUserRole; label: string; description: string }[] = [
    { value: "admin", label: "Admin", description: "Manage users, sessions and workspace access." },
    { value: "user", label: "User", description: "Use files and collaboration features." },
  ];

  return <div className={styles.backdrop} onMouseDown={(event) => { if (event.target === event.currentTarget && !isUpdating) onClose(); }}>
    <section className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <header className={styles.header}>
        <div className={styles.title}><span className={styles.headerIcon}><ShieldCheck aria-hidden="true" /></span><div><h2 id={titleId}>User role and access</h2><p>Update permissions for this account.</p></div></div>
        <button className={styles.close} type="button" aria-label="Close dialog" disabled={isUpdating} onClick={onClose}><X /></button>
      </header>
      <div className={styles.body}>
        <div className={styles.userSummary}>
          <strong>{user.name}</strong><span>{user.email}</span>
          <div><span><KeyRound aria-hidden="true" />{user.role === "admin" ? "Admin" : "User"} now</span><span><CalendarDays aria-hidden="true" />Joined {user.createdAt && Number.isFinite(Date.parse(user.createdAt)) ? new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric" }).format(new Date(user.createdAt)) : "date unavailable"}</span></div>
        </div>
        <fieldset className={styles.roleOptions}>
          <legend>Assign role</legend>
          {roles.map((entry) => <label className={`${styles.roleOption} ${role === entry.value ? styles.roleSelected : ""}`} key={entry.value}>
            <input type="radio" name="admin-user-role" value={entry.value} checked={role === entry.value} onChange={() => setRole(entry.value)} />
            <span className={styles.radioMark} aria-hidden="true" />
            <span className={styles.roleCopy}><strong>{entry.label}{user.role === entry.value ? <small>Current</small> : null}</strong><span>{entry.description}</span></span>
          </label>)}
        </fieldset>
      </div>
      <footer className={styles.footer}>
        <button className={styles.secondaryButton} type="button" disabled={isUpdating} onClick={onClose}>Cancel</button>
        <button className={styles.primaryButton} type="button" disabled={isUpdating || role === user.role} onClick={() => onSave(user.id, role)}>{isUpdating ? "Saving…" : "Save role"}</button>
      </footer>
    </section>
  </div>;
}

function DeleteUserDialog({ user, isDeleting, onClose, onConfirm }: {
  user: AdminUser;
  isDeleting: boolean;
  onClose: () => void;
  onConfirm: (user: AdminUser) => void;
}) {
  const titleId = useId();
  useEscapeClose(true, onClose);
  return <div className={styles.backdrop} onMouseDown={(event) => { if (event.target === event.currentTarget && !isDeleting) onClose(); }}>
    <section className={styles.dialog} role="alertdialog" aria-modal="true" aria-labelledby={titleId}>
      <header className={styles.header}>
        <div className={styles.title}><span className={`${styles.headerIcon} ${styles.dangerIcon}`}><Trash2 aria-hidden="true" /></span><div><h2 id={titleId}>Delete user account?</h2><p>This permanently removes the account and its stored files.</p></div></div>
        <button className={styles.close} type="button" aria-label="Close dialog" disabled={isDeleting} onClick={onClose}><X /></button>
      </header>
      <div className={styles.body}>
        <div className={styles.userSummary}><strong>{user.name}</strong><span>{user.email}</span></div>
        <p className={styles.warning}>Sessions will be revoked and the account’s files and folders will be deleted. This cannot be undone.</p>
        {!user.canDelete ? <p className={styles.error} role="alert">{user.isCurrentUser ? "You cannot delete your own administrator account." : "Administrator accounts are protected from deletion."}</p> : null}
      </div>
      <footer className={styles.footer}>
        <button className={styles.secondaryButton} type="button" disabled={isDeleting} onClick={onClose}>Cancel</button>
        {user.canDelete ? <button className={styles.deleteButton} type="button" disabled={isDeleting} onClick={() => onConfirm(user)}><Trash2 aria-hidden="true" />{isDeleting ? "Deleting…" : "Delete account"}</button> : null}
      </footer>
    </section>
  </div>;
}

export function AdminUserDialogs(props: AdminUserDialogsProps) {
  return <>
    {props.roleUser ? <UserRoleDialog key={props.roleUser.id} user={props.roleUser} isUpdating={props.isUpdatingRole} onClose={props.onCloseRole} onSave={props.onSaveRole} /> : null}
    {props.deleteUser ? <DeleteUserDialog key={props.deleteUser.id} user={props.deleteUser} isDeleting={props.isDeleting} onClose={props.onCloseDelete} onConfirm={props.onConfirmDelete} /> : null}
  </>;
}

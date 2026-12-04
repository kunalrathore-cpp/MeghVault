import styles from "./MeghVaultLogo.module.css";

type MeghVaultLogoProps = {
  compact?: boolean;
  className?: string;
};

export function MeghVaultLogo({ compact = false, className = "" }: MeghVaultLogoProps) {
  return (
    <div className={`${styles.logo} ${compact ? styles.compact : ""} ${className}`} aria-label="MeghVault">
      <img
        className={styles.mark}
        src="/icons/meghvault-logo.svg"
        alt=""
        width={36}
        height={36} loading="eager" fetchPriority="high"
      />
      <span className={styles.name}>MeghVault</span>
    </div>
  );
}

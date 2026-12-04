import { MeghVaultLogo } from "@/components/brand/MeghVaultLogo";
import { AuthForm } from "@/components/auth/AuthForm";
import { BoltIcon, CloudIcon, ShieldIcon, UsersIcon } from "@/components/ui/Icons";
import styles from "./AuthPage.module.css";

const features = [
  { icon: ShieldIcon, tone: "blue", title: "Secure & private", copy: "Your files are protected with industry-leading encryption." },
  { icon: BoltIcon, tone: "green", title: "Access anywhere", copy: "Your files, on every device, always in sync." },
  { icon: UsersIcon, tone: "purple", title: "Built for productivity", copy: "Organize, share, and collaborate effortlessly." },
  { icon: CloudIcon, tone: "orange", title: "A simpler, focused workspace", copy: "Everything you need, without the clutter." },
] as const;

const featureIconStyles = {
  blue: styles.featureIconBlue,
  green: styles.featureIconGreen,
  purple: styles.featureIconPurple,
  orange: styles.featureIconOrange,
} as const;

export function AuthPage({ returnTo = "/" }: { returnTo?: string }) {
  return (
    <main className={styles.page}>
      <section
        className={styles.shell}
        data-radius-surface="full-viewport-panel"
        aria-label="Sign in or create your MeghVault account"
      >
        <aside className={styles.brandPanel} data-radius-surface="card" data-glass-appearance="custom">
          <MeghVaultLogo />
          <div className={styles.brandCopy}>
            <p className={styles.eyebrow}>Secure cloud storage</p>
            <h1 className={styles.headline}>Your files,<br />safer and more<br /><span className={styles.headlineAccent}>organized.</span></h1>
            <p className={styles.description}>Join thousands who trust MeghVault to store, sync, and manage their files in one secure place.</p>
            <div className={styles.featureList}>
              {features.map(({ icon: Icon, tone, title, copy }) => (
                <div className={styles.featureItem} key={title}>
                  <div className={`${styles.featureIcon} ${featureIconStyles[tone]}`} aria-hidden="true"><Icon /></div>
                  <div><h2 className={styles.featureTitle}>{title}</h2><p className={styles.featureDescription}>{copy}</p></div>
                </div>
              ))}
            </div>
          </div>
        </aside>
        <AuthForm returnTo={returnTo} />
      </section>
    </main>
  );
}



import { useQuery } from "@tanstack/react-query";
import { BadgeCheck, Check, Layers } from "lucide-react";
import type { CurrentUserProfile } from "@/lib/api/user-profile";
import { getSubscription } from "@/lib/api/subscription";
import { currentUserQueryKeys } from "@/lib/query-keys";
import { formatFileSize } from "@/components/files/file-format";
import { StorageMeter } from "@/components/account-storage/StorageMeter";
import { ImportAllowanceMeter } from "@/components/account-storage/ImportAllowanceMeter";
import styles from "./SubscriptionPage.module.css";

export function SubscriptionPage({ profile }: { profile: CurrentUserProfile | undefined }) {
  const query = useQuery({ queryKey: currentUserQueryKeys.subscription(profile?.id || "signed-out"), queryFn: ({ signal }) => getSubscription(signal), enabled: Boolean(profile?.id), staleTime: 60_000, refetchOnWindowFocus: true, retry: false });
  const plan = query.data;
  if (query.isPending) return <section className={styles.card} role="status">Loading your subscription…</section>;
  if (query.isError || !plan) return <section className={styles.card} role="alert"><h2>Subscription unavailable</h2><p>We couldn’t load your plan. Please try again.</p><button className={styles.retry} onClick={() => void query.refetch()} type="button">Try again</button></section>;
  const limits = [
    ["Storage", formatFileSize(plan.limits.storageInBytes)], ["Maximum file size", formatFileSize(plan.limits.uploadInBytes)],
    [`Imports / ${plan.limits.importCycleDays} days`, formatFileSize(plan.limits.importInBytes)], ["Profile image size", formatFileSize(plan.limits.profileImageInBytes)],
    ["Profile image changes", `Every ${plan.limits.profileImageCooldownSeconds} seconds`], ["Active sessions", `${plan.limits.maxSessions} devices`],
  ];
  return <div className={styles.page}>
    <section className={`${styles.card} ${styles.plan}`} data-radius-surface="card" aria-labelledby="subscription-plan-title">
      <div className={styles.planHeader}><span className={styles.icon} aria-hidden="true"><Layers /></span><div><p className={styles.eyebrow}>Your current subscription</p><h2 id="subscription-plan-title">{plan.name} plan</h2></div><span className={styles.badge}><BadgeCheck aria-hidden="true" />Current plan</span></div>
      <div className={styles.account}><div><strong>{profile?.name || "Your account"}</strong><p>{plan.account.email}</p><span>Free tier account</span></div><div className={styles.price}><strong>₹{plan.priceInRupees}</strong><span>No paid subscription</span></div></div>
    </section>
    <section className={styles.card} data-radius-surface="card" aria-labelledby="subscription-limits-title"><h2 id="subscription-limits-title">Your plan limits</h2><p className={styles.description}>These are your account’s current limits. Import allowance renews every {plan.limits.importCycleDays} days from registration; unused allowance does not roll over.</p><dl className={styles.limits}>{limits.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></section>
    <section className={styles.card} data-radius-surface="card" aria-labelledby="subscription-features-title"><h2 id="subscription-features-title">Included with Free</h2><ul className={styles.features}>{plan.features.map((feature) => <li key={feature.id}><Check aria-hidden="true" /><div><h3>{feature.title}</h3><p>{feature.description}</p></div></li>)}</ul></section>
    <div className={styles.usage}><StorageMeter storage={profile?.storage} /><ImportAllowanceMeter userId={profile?.id} /></div>
  </div>;
}

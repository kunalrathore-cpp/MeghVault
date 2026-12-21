import { Link } from "react-router-dom";
import type { LegalDocument } from "./LegalPage";

export const termsDocument: LegalDocument = {
  title: "Terms of Service",
  description: "The rules for using MeghVault, your account, and the files you choose to store or share.",
  summary: "By creating an account or using MeghVault, you agree to these terms. Please also read our Privacy Policy to understand how the service handles your information.",
  sections: [
    {
      id: "service",
      title: "Using MeghVault",
      content: <>
        <p>MeghVault provides a personal cloud drive with file uploads, downloads, previews, folders, stars, recent activity, Trash, sharing, and optional imports from Google Drive, Google Photos, and GitHub. Settings let you manage your profile, appearance, sessions, and Free plan details.</p>
        <p>You must have permission to use the email address and connected accounts you register with. Keep your account information accurate and use the service only where you can lawfully agree to these terms.</p>
      </>,
    },
    {
      id: "account-security",
      title: "Your account and security",
      content: <>
        <p>Sign-in uses email verification codes or supported Google and GitHub sign-in methods. Never share verification codes, session cookies, or provider credentials. You are responsible for activity you authorize through your account.</p>
        <p>Review active sessions in Settings and sign out devices you do not recognize. Sessions expire and can be revoked. The current default allows two active device sessions; signing in again may sign out an older session.</p>
        <p>We use verification, bot checks, rate limits, and other abuse controls. Attempts to evade these controls, create abusive accounts, or use disposable email addresses to bypass account restrictions may be blocked.</p>
      </>,
    },
    {
      id: "free-plan",
      title: "Free plan and limits",
      content: <>
        <p>New accounts start on the Free plan at ₹0 with these default limits:</p>
        <ul>
          <li><strong>500 MiB of storage</strong> (524,288,000 bytes), shared by device uploads and imported files.</li>
          <li><strong>300 MiB per file</strong>, subject to your remaining storage and any applicable upload limits.</li>
          <li><strong>1 GiB of import allowance every 31 days</strong>, shared across Google Drive, Google Photos, and GitHub.</li>
        </ul>
        <p>The import cycle is anchored to your registration date. Unused allowance does not roll over. Active imports reserve allowance, and data already transferred during a failed or cancelled import may still count. Deleting imported files frees storage after permanent deletion but does not refund consumed import allowance.</p>
        <p>Files in Trash still count toward storage. Active uploads can reserve capacity. Older accounts or accounts with administrator-adjusted allocations may have different limits; Settings → Subscription shows your account’s current allocation. Provider availability and operational limits may change to manage capacity or abuse.</p>
      </>,
    },
    {
      id: "your-content",
      title: "Your files and permissions",
      content: <>
        <p>You retain ownership of your content. You give MeghVault permission to store, copy, process, preview, and deliver that content as needed to provide the features you use, including sharing and imports. This permission also covers the service providers needed to operate those features.</p>
        <p>Upload or import only content you own or are authorized to use. Keep a separate backup of important files. MeghVault is not an end-to-end encrypted vault; authorized administrators and infrastructure providers may technically access stored content to operate, secure, or maintain the service.</p>
      </>,
    },
    {
      id: "sharing",
      title: "Sharing and access controls",
      content: <>
        <p>You choose when to share files and folders with registered accounts or through links. Review recipient permissions, link access, expiry, security keys, and download settings before sharing. People with editor access may change content within the permissions granted.</p>
        <p>Anyone who receives an accessible public link may be able to open it and pass it on. Treat a link security key like a password. Removing access blocks subsequent requests but cannot recall copies someone already downloaded or stop a transfer that has already been authorized.</p>
        <p>Disabling downloads does not prevent screenshots or copying content that a recipient can view. Do not use sharing controls as a guarantee against redistribution.</p>
      </>,
    },
    {
      id: "imports",
      title: "Connected accounts and imports",
      content: <>
        <p>Connecting a provider authorizes the access shown on its permission screen. MeghVault uses that access to list available content and import what you select. An import creates a copy in MeghVault; it does not transfer ownership or remove the original from the provider.</p>
        <p>Imports depend on provider permissions, file formats, quotas, and service availability. Administrators can disable individual providers or all new imports; already running imports may finish. An interrupted import may leave completed files that you can review or delete.</p>
        <p>Disconnecting an integration stops future use of its saved credentials but does not delete imported copies. You can also revoke permissions in the provider’s account settings. Google, GitHub, and other external services have their own terms and privacy policies.</p>
      </>,
    },
    {
      id: "acceptable-use",
      title: "Acceptable use",
      content: <>
        <p>Do not use MeghVault to:</p>
        <ul>
          <li>Store or distribute unlawful content, malware, or material that infringes someone else’s rights.</li>
          <li>Harass others, impersonate another person, or share content without permission.</li>
          <li>Access another account, exploit a vulnerability, steal credentials, or bypass permissions, quotas, or abuse controls.</li>
          <li>Disrupt the service through spam, excessive automated requests, or misuse of uploads and imports.</li>
        </ul>
        <p>Administrators may restrict access, revoke sessions, pause imports, or remove accounts or content to address abuse, security issues, or legal requirements.</p>
      </>,
    },
    {
      id: "deletion",
      title: "Trash, deletion, and leaving",
      content: <>
        <p>You can restore items from Trash before permanent deletion. Permanently deleting a file or folder removes it from the application and schedules its stored objects for deletion. Storage cleanup can take longer during provider or network failures and is retried.</p>
        <p>You can delete your account through Settings after completing the required verification. Download anything you want to keep first. Account deletion removes application records and schedules storage cleanup; it does not erase copies already held by recipients or originals in connected services. See the <Link to="/privacy#retention">Privacy Policy</Link> for retention details.</p>
      </>,
    },
    {
      id: "availability",
      title: "Availability and responsibility",
      content: <>
        <p>MeghVault is provided on an “as available” basis. Maintenance, outages, provider changes, or security controls can interrupt access. We do not promise uninterrupted operation, permanent availability, or recovery of deleted or lost files.</p>
        <p>To the extent permitted by applicable law, the service is provided without warranties of fitness for a particular purpose or freedom from errors, and we are not responsible for indirect losses from outages, lost files, or your use of the service. These terms do not exclude rights or responsibilities that applicable law does not allow to be excluded.</p>
      </>,
    },
    {
      id: "terms-changes",
      title: "Changes to these terms",
      content: <p>These terms may be updated as features, limits, or operational needs change. The date at the top identifies the current version. Review the terms before continuing to use the service after an update; if you do not agree, stop using MeghVault and use the account controls to download your files or close your account.</p>,
    },
  ],
};

export const privacyDocument: LegalDocument = {
  title: "Privacy Policy",
  description: "What MeghVault processes, why it is needed, and the controls available to you.",
  summary: "MeghVault processes account information, files, and operational data to run your cloud drive. Sharing and connected imports are controlled by your actions. Your files are not end-to-end encrypted, and this policy explains the limits of those controls.",
  sections: [
    {
      id: "information",
      title: "Information we process",
      content: <ul>
        <li><strong>Account and profile:</strong> email address, display name, profile image, connected sign-in identifiers, account role, plan, limits, and registration details.</li>
        <li><strong>Files and organization:</strong> uploaded or imported content, names, types, sizes, folders, source information, stars, Trash state, and sharing permissions.</li>
        <li><strong>Activity and preferences:</strong> actions such as uploads, views, downloads, sharing, and changes to files, plus your appearance and interface preferences.</li>
        <li><strong>Sessions and security:</strong> session identifiers, sign-in method, sign-in and activity times, expiry, browser and operating system estimates, masked IP addresses, verification records, and abuse-control identifiers.</li>
        <li><strong>Connected integrations:</strong> provider account identifiers and credentials needed to access the integration you authorize, together with selected import metadata and usage.</li>
      </ul>,
    },
    {
      id: "purposes",
      title: "How information is used",
      content: <>
        <p>We use this information to verify sign-ins, deliver files and previews, organize your drive, enforce access permissions, process imports, display usage and sessions, save preferences, and send verification or account-security emails.</p>
        <p>Operational data also helps enforce storage and import limits, prevent abuse, troubleshoot failures, and complete deletion jobs. MeghVault does not sell your personal information or use your stored files for targeted advertising or to train AI models.</p>
      </>,
    },
    {
      id: "storage-processing",
      title: "Where files and records are processed",
      content: <>
        <p>File objects are stored in Cloudflare R2. Account records, file metadata, sharing settings, sessions, preferences, and usage records are stored in MongoDB. Device uploads can transfer directly to R2 through short-lived signed URLs. Private previews and downloads pass through an authenticated application gateway, which can run on the backend or at Cloudflare’s edge.</p>
        <p>Cloud imports are processed through the application backend before being stored in R2. Temporary files or upload staging objects may exist while an import or upload is being completed or cleaned up.</p>
        <p>Application hosts and service providers process network traffic and operational logs. Processing locations depend on the deployment and provider infrastructure and may be outside your country; this service does not promise a particular data-residency location.</p>
      </>,
    },
    {
      id: "providers",
      title: "Providers that support the service",
      content: <ul>
        <li><strong>Cloudflare R2</strong> stores and delivers file objects. <strong>Cloudflare Turnstile</strong> processes browser and security signals to help detect automated abuse.</li>
        <li><strong>Resend</strong> delivers verification and account-security emails and receives the recipient address and message content needed for delivery.</li>
        <li><strong>Google and GitHub</strong> process sign-in and integration requests when you choose those features.</li>
        <li><strong>Application and database hosting providers</strong> process the records and traffic necessary to run MeghVault.</li>
      </ul>,
    },
    {
      id: "connected-data",
      title: "Google and GitHub data",
      content: <>
        <p>Provider sign-in can supply your verified email, name, avatar, and account identifier. Connecting an import integration is a separate authorization with the permissions presented by that provider.</p>
        <ul>
          <li><strong>Google Drive:</strong> authorized read access can list accessible file and folder metadata and retrieve content you select for import. Google’s picker may receive a short-lived access token in your browser.</li>
          <li><strong>Google Photos:</strong> when you select photos or videos in the Google Photos Picker, MeghVault retrieves those selected media items and the metadata needed to import them.</li>
          <li><strong>GitHub:</strong> authorized access lists repositories and branches and retrieves selected repository content. Requested repository permissions may include private repositories, depending on your authorization.</li>
        </ul>
        <p>Saved provider access and refresh tokens are encrypted at rest by the application. We use provider data for the sign-in and import features you request, not advertising or AI training. Use of Google API data is subject to the <a href="https://developers.google.com/terms/api-services-user-data-policy">Google API Services User Data Policy</a>, including its Limited Use requirements.</p>
        <p>You can disconnect an integration in MeghVault and revoke its authorization through Google or GitHub. Imported files remain in your drive until you delete them; disconnecting does not remove originals or copies already imported.</p>
      </>,
    },
    {
      id: "sharing-privacy",
      title: "Who can see your information",
      content: <>
        <p>People you share with can see the content and identifying information needed to use the share, such as the file name and owner’s display name. A public link can be forwarded. Permissions, expiry, security keys, and download settings affect access but cannot recall copies already saved by a recipient.</p>
        <p>Authorized administrators can manage accounts, roles, limits, sessions, and stored resources. Administrators and infrastructure providers may technically access content for operation, maintenance, security, abuse handling, or legal requirements. MeghVault is not end-to-end encrypted.</p>
        <p>Information may also be disclosed when required by applicable law or necessary to address fraud, abuse, or a security incident. Private-file requests require a valid session and permission; public links follow their sharing rules. Original-file responses are not intentionally cached by the gateway. Small thumbnails may remain in a private browser cache briefly after a permission change.</p>
      </>,
    },
    {
      id: "cookies",
      title: "Cookies and local settings",
      content: <>
        <p>MeghVault uses an HTTP-only session cookie to keep you signed in and temporary cookies or tokens for sign-in, verification, and sharing flows. Production session cookies use secure transport settings. Cloudflare Turnstile may use browser storage or cookies as part of its security checks.</p>
        <p>Your browser stores appearance and layout preferences locally so they can apply when pages load. Signed-in preferences are also saved to your account. Clearing browser storage removes local settings and may sign you out, but does not delete your account or server-side files.</p>
      </>,
    },
    {
      id: "security",
      title: "Security and abuse prevention",
      content: <>
        <p>Controls include server-side session and permission checks, role-based administration, validation, verification codes, rate and concurrency limits, bot checks, and expiring access URLs. Link security keys and verification codes are stored as hashes or digests rather than readable values.</p>
        <p>Session device details are estimates from request headers. Session IP addresses are masked before storage; abuse controls also use hashed network identifiers. The server and infrastructure providers still process your IP address when handling requests.</p>
        <p>No system can guarantee complete security. Keep verification codes and share keys private, review active sessions, and keep your own backup of important content.</p>
      </>,
    },
    {
      id: "retention",
      title: "Retention and deletion",
      content: <>
        <p>Account records, files, preferences, sharing settings, and connected credentials remain while needed to provide their features. Session and verification records expire; recent activity is configured for automatic database cleanup after 24 hours, which can occur later because cleanup runs asynchronously.</p>
        <p>Trash is recoverable until you permanently delete its contents and continues to use storage. Permanent deletion removes application records and queues deletion of stored objects. Physical storage cleanup is retried after failures and may finish later than the visible deletion.</p>
        <p>Account deletion removes associated application records and schedules object cleanup. Temporary uploads, security counters, usage records, or operational logs may persist for their expiry or cleanup period; some records may need to be retained for security or legal obligations. Deletion does not remove copies held by other people or originals in Google Drive, Google Photos, or GitHub.</p>
      </>,
    },
    {
      id: "controls",
      title: "Your controls",
      content: <ul>
        <li>Update your display name, profile image, verified email, and appearance through Settings.</li>
        <li>Review active sessions and sign out individual devices or other sessions.</li>
        <li>Manage recipients and share links; remove access or change their restrictions.</li>
        <li>Disconnect integrations and revoke provider permissions through the provider’s own security settings.</li>
        <li>Download files you want to keep, permanently delete items from Trash, or delete your account after verification.</li>
      </ul>,
    },
    {
      id: "privacy-changes",
      title: "Changes to this policy",
      content: <p>This policy may change as MeghVault’s features and providers change. The date at the top identifies the current version. Read it together with the <Link to="/terms">Terms of Service</Link> and review your sharing, integration, and account settings regularly.</p>,
    },
  ],
};

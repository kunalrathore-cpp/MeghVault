import { LegalPage } from "@/components/legal/LegalPage";
import {
  privacyDocument,
  termsDocument,
} from "@/components/legal/legal-content";
export default function Legal({ active }: { active: "privacy" | "terms" }) {
  return (
    <LegalPage
      active={active}
      document={active === "privacy" ? privacyDocument : termsDocument}
    />
  );
}

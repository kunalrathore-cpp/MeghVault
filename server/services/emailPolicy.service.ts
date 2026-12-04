import { readFileSync } from "node:fs";
import { domainToASCII } from "node:url";
import { z } from "zod";

export class EmailPolicyError extends Error {
  readonly status = 400;
  readonly code = "EMAIL_DOMAIN_NOT_ALLOWED";
  constructor(message = "Temporary email addresses cannot be used to create or update a MeghVault account. Use a permanent email address.") { super(message); }
}
export function normalizedDomain(value: string) {
  const domain = domainToASCII(value.trim().toLowerCase());
  if (!domain || domain.length > 253 || !domain.includes(".") || !domain.split(".").every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) throw new EmailPolicyError("Enter a valid email domain.");
  return domain;
}
export function parseDomainList(text: string) {
  return new Set(text.split(/\r?\n|,/).map((line) => line.trim()).filter((line) => line && !line.startsWith("#")).map(normalizedDomain));
}
const blockedDomains = parseDomainList(readFileSync(new URL("../data/email-policy/disposable-domains.txt", import.meta.url), "utf8"));
if (blockedDomains.size < 1000) throw new Error("Disposable-email blocklist is missing or unexpectedly small.");
const matches = (domain: string, set: Set<string>) => {
  const labels = domain.split(".");
  for (let i = 0; i < labels.length - 1; i++) if (set.has(labels.slice(i).join("."))) return true;
  return false;
};
export function assertAllowedEmail(email: string) {
  const trimmed = email.trim();
  const at = trimmed.lastIndexOf("@");
  const domain = normalizedDomain(trimmed.slice(at + 1));
  if (at < 1 || !z.email().safeParse(`${trimmed.slice(0, at)}@${domain}`).success) throw new EmailPolicyError("Enter a valid email address.");
  // Explicit manual allow exceptions override the snapshot and manual deny list.
  if (matches(domain, parseDomainList(process.env.EMAIL_DOMAIN_ALLOWLIST || ""))) return;
  if (matches(domain, parseDomainList(process.env.EMAIL_DOMAIN_BLOCKLIST || "")) || matches(domain, blockedDomains)) throw new EmailPolicyError();
}

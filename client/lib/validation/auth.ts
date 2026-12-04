import * as z from "zod/mini";

const emailAddressSchema = z.string().check(
  z.trim(),
  z.toLowerCase(),
  z.email("Enter a valid email address."),
  z.maxLength(254, "Your email address is too long."),
);

export const emailSchema = z.object({ email: emailAddressSchema });

export type EmailInput = z.infer<typeof emailSchema>;

export const verificationCodeSchema = z.string().check(z.regex(
  /^\d{6}$/,
  "Enter the 6-digit verification code.",
));

export function getEmailError(value: string) {
  const result = emailSchema.safeParse({ email: value });
  return result.success ? null : result.error.issues[0]?.message ?? "Enter a valid email address.";
}

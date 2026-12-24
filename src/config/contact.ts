/**
 * Public contact details and social profiles (approved footer content,
 * docs/design/README.md, Dec 2026). Public values, not secrets.
 */
export const CONTACT = {
  email: "info@theadmissionarchitect.com",
  phone: "+92 339 7114725",
  phoneHref: "tel:+923397114725",
  whatsappHref: "https://wa.me/923397114725",
} as const;

/**
 * How a personal email from the team ends (owner decision, 24 Dec 2026).
 * New-enquiry alerts also go to CONTACT.email.
 */
export const EMAIL_SIGNATURE: readonly string[] = [
  "The Admission Architect Team",
  "Study Abroad Admissions & Guidance",
  CONTACT.email,
  CONTACT.phone,
  "theadmissionarchitect.com",
];

export type SocialNetwork = "instagram" | "linkedin" | "facebook" | "tiktok";

export const SOCIAL_LINKS: readonly { network: SocialNetwork; label: string; href: string }[] = [
  { network: "instagram", label: "Instagram", href: "https://www.instagram.com/theadmissionarchitect/" },
  { network: "linkedin", label: "LinkedIn", href: "https://www.linkedin.com/company/the-admission-architect/" },
  { network: "facebook", label: "Facebook", href: "https://www.facebook.com/TheAdmissionArchitect/" },
  { network: "tiktok", label: "TikTok", href: "https://www.tiktok.com/@theadmissionarchitect" },
];

export const TAGLINE = "Building futures, together.";

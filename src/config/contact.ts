/**
 * Public contact details and social profiles (approved footer content,
 * docs/design/README.md, Dec 2026). Public values, not secrets.
 */
export const CONTACT = {
  email: "info@theadmissionarchitect.com",
  phone: "+92 319 1015697",
  phoneHref: "tel:+923191015697",
  whatsappHref: "https://wa.me/923191015697",
} as const;

export type SocialNetwork = "instagram" | "linkedin" | "facebook" | "tiktok";

export const SOCIAL_LINKS: readonly { network: SocialNetwork; label: string; href: string }[] = [
  { network: "instagram", label: "Instagram", href: "https://www.instagram.com/theadmissionarchitect/" },
  { network: "linkedin", label: "LinkedIn", href: "https://www.linkedin.com/company/the-admission-architect/" },
  { network: "facebook", label: "Facebook", href: "https://www.facebook.com/413343328536815" },
  { network: "tiktok", label: "TikTok", href: "https://www.tiktok.com/@theadmissionarchitect" },
];

export const TAGLINE = "Building futures, together.";

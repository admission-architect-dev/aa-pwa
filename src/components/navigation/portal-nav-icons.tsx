import {
  Briefcase,
  ClipboardList,
  CreditCard,
  FileSignature,
  FolderLock,
  GraduationCap,
  HelpCircle,
  Home,
  type LucideIcon,
  MessageCircle,
  NotebookPen,
  Users,
} from "lucide-react";

/** Icons for the portal's primary destinations; every link also shows its text label. */
export const PORTAL_ICONS: Readonly<Record<string, LucideIcon>> = {
  "/dashboard": Home,
  "/command-center": ClipboardList,
  "/university-finder": GraduationCap,
  "/documents": FolderLock,
  "/documents/forms": FileSignature,
  "/payments": CreditCard,
  "/help": HelpCircle,
  "/mock-tests": NotebookPen,
  "/mentorship": Users,
  "/internships": Briefcase,
  "/ai-assistant": MessageCircle,
};

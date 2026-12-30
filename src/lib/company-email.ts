export const allowedCompanyEmailDomains = [
  "msi.com.np",
  "msi.com",
  "mahavirshree.com",
  "msipl.com.np",
  "msipl.com",
] as const;

export function isCompanyEmailAllowed(value: string): boolean {
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return false;
  const initialAdminEmail = (process.env.INITIAL_ADMIN_EMAIL || "").trim().toLowerCase();
  if (initialAdminEmail && email === initialAdminEmail) return true;
  const domain = email.slice(email.lastIndexOf("@") + 1);
  return allowedCompanyEmailDomains.some((allowed) => domain === allowed);
}

export const companyEmailHint = "Only MSI company email domains are allowed: @msi.com.np, @msi.com, @mahavirshree.com, @msipl.com.np, and @msipl.com.";

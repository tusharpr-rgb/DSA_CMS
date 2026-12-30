import Image from "next/image";

type BrandLogoProps = {
  /**
   * "full" renders variation-2a (light) / variation-2b (dark) switched purely via
   * [data-theme="dark"] CSS so there is zero flash on load.
   * "mark" renders the crisp circular red emblem (works on both light & dark).
   * "lockup" renders the mark paired with crisp HTML typography.
   */
  variant?: "full" | "mark" | "lockup";
  className?: string;
  markClassName?: string;
  textClassName?: string;
  compact?: boolean;
};

/**
 * Brand logo tuned for both light and dark modes with zero hydration flash.
 */
export function BrandLogo({
  variant = "full",
  className = "",
  markClassName = "h-9 w-9",
  textClassName = "",
  compact = false,
}: BrandLogoProps) {
  if (variant === "mark") {
    return (
      <Image
        src="/brand/mark.png"
        alt="Mahavir Shree International"
        width={160}
        height={160}
        sizes="40px"
        className={`shrink-0 select-none object-contain ${markClassName} ${className}`}
        draggable={false}
      />
    );
  }

  if (variant === "lockup") {
    return (
      <span
        role="img"
        aria-label="Mahavir Shree International"
        className={`inline-flex items-center gap-2.5 select-none ${className}`}
      >
        <Image
          src="/brand/mark.png"
          alt=""
          width={160}
          height={160}
          sizes="40px"
          className={`shrink-0 object-contain ${markClassName}`}
          draggable={false}
        />
        <span className={`min-w-0 leading-tight ${textClassName}`}>
          <span className={`block font-bold tracking-tight text-slate-900 ${compact ? "text-[14px]" : "text-[16px]"}`}>
            Mahavir Shree
          </span>
          <span className={`block font-normal tracking-[0.06em] text-slate-500 ${compact ? "text-[11px]" : "text-[12px]"}`}>
            International
          </span>
        </span>
      </span>
    );
  }

  return (
    <span
      role="img"
      aria-label="Mahavir Shree International"
      className={`brand-logo-full inline-block shrink-0 select-none ${className}`}
    >
    </span>
  );
}

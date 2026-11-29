import { Printer, Zap } from "lucide-react";
import Link from "next/link";
import Image from "next/image";
export function Brand({
  compact = false,
  name = "AS TECHNOLOGY",
  logo = "",
  tagline = "India's SuperFast Print Portal",
}: {
  compact?: boolean;
  name?: string;
  logo?: string;
  tagline?: string | null;
}) {
  return (
    <Link href="/" className="brand" aria-label={`${name} home`}>
      {logo ? (
        <Image
          src={logo}
          alt="Portal logo"
          width={39}
          height={40}
          unoptimized
          className="brand-custom-logo"
        />
      ) : (
        <span className="brand-symbol">
          <Printer size={23} strokeWidth={2.2} />
          <Zap className="brand-bolt" size={13} fill="currentColor" />
        </span>
      )}
      {!compact && (
        <span>
          <strong>{name}</strong>
          {tagline && <small>{tagline}</small>}
        </span>
      )}
    </Link>
  );
}

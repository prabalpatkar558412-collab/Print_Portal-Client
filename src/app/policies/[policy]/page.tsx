import { notFound } from "next/navigation";
import type { Metadata } from "next";
import Link from "next/link";
import { Brand } from "@/components/ui/brand";
import { repository } from "@/server/repositories";
export const dynamic = "force-dynamic";
const policies: Record<string, { title: string; key?: string; sections: [string, string][] }> = {
  privacy: {
    title: "Privacy policy",
    key: "privacy_policy",
    sections: [
      [
        "Your information",
        "AS TECHNOLOGY processes account and shop contact details, customer consent records, masked service references, payment metadata and support conversations to provide portal services. We do not ask for passwords or OTPs in support messages.",
      ],
      [
        "Documents and retention",
        "Documents are stored privately. Owner-bound links are short-lived, and files expire according to the portal retention setting. Expired downloads are blocked immediately; scheduled maintenance removes expired files. Financial and audit records are retained separately for accountability.",
      ],
      [
        "Your choices",
        "Update your profile in account settings. Contact portal support to request access, correction or account closure. Statutory records may require a different retention period. Approved providers process information under their own published terms.",
      ],
      [
        "Demo environment",
        "The local demo stores synthetic data on the computer running the app. Do not submit real personal identifiers. Demo payment and PDF outputs have no official or monetary value.",
      ],
    ],
  },
  terms: {
    title: "Terms of service",
    key: "terms",
    sections: [
      [
        "Private service platform",
        "AS TECHNOLOGY is a private digital service portal. It is not a government website, government agency, or an issuer of official identity documents. Services are available only where an approved provider supports authorized access.",
      ],
      [
        "Authorized use",
        "Retailers must obtain customer authorization and complete the verification required by the approved provider. Unauthorized identity lookups, falsifying documents, bypassing OTPs or CAPTCHA, and sharing account access are prohibited.",
      ],
      [
        "Service credits",
        "Wallet funds are closed-loop service credits. Charges are reserved when requests start and finalized only after fulfillment. Unresolved provider outcomes may keep funds reserved during review. There is no cash withdrawal or unrestricted transfer facility.",
      ],
      [
        "Availability and support",
        "Services may be disabled or placed into maintenance. Prices shown before submission are authoritative at reservation time. Open a support ticket with the request reference when help is needed.",
      ],
    ],
  },
  refund: {
    title: "Refund policy",
    key: "refund_policy",
    sections: [
      [
        "Confirmed service failure",
        "A confirmed provider failure releases the reserved service charge automatically back to the available portal wallet. No duplicate debit is created for an idempotent request.",
      ],
      [
        "Pending requests",
        "A timeout or ambiguous result is held for reconciliation. A pending charge is not released until the provider outcome is confirmed, to avoid duplicate fulfillment or incorrect refunds.",
      ],
      [
        "Fulfilled requests",
        "If a fulfilled request requires a correction, submit a support ticket. An authorized administrator may issue a reasoned service-credit refund. A request can be refunded only once, with an immutable financial record.",
      ],
      [
        "Payment disputes",
        "Payment gateway refunds and refunds to bank accounts require the operator's approved gateway process. This portal implements service-credit refunds only. Demo credits and demo payments have no cash value.",
      ],
    ],
  },
  consent: {
    title: "Customer authorization",
    sections: [
      [
        "What you authorize",
        "The customer authorizes the retailer to submit the selected service request, use the minimum information required by the approved provider, and retrieve the permitted document for the stated service.",
      ],
      [
        "Verification",
        "Ownership, identity and official authentication must follow the approved provider's documented workflow. Consent alone does not replace OTP or other required verification. The portal never bypasses these checks.",
      ],
      [
        "Storage and access",
        "The portal records the consent version, retailer, service and timestamp. Documents use private storage with limited retention and authenticated downloads. The customer may contact portal support about their request.",
      ],
      [
        "Synthetic demonstration",
        "In demo mode, the retailer confirms a synthetic request only. The output reads DEMO - NOT AN OFFICIAL DOCUMENT and contains no real identity details.",
      ],
    ],
  },
};
type Props = { params: Promise<{ policy: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const policy = policies[(await params).policy];
  if (!policy) notFound();
  return { title: policy.title };
}
export default async function PolicyPage({ params }: Props) {
  const policy = policies[(await params).policy];
  if (!policy) notFound();
  let settings: Record<string, unknown> | null = null;
  try {
    settings = await repository().get("application_settings", "portal");
  } catch {
    /* Default policy remains readable while backend is being configured. */
  }
  const custom = policy.key ? String(settings?.[policy.key] || "") : "";
  return (
    <main className="policy-page">
      <Brand />
      <article className="card policy-content">
        <h1>{policy.title}</h1>
        {custom ? (
          <p>{custom}</p>
        ) : (
          policy.sections.map(([title, text]) => (
            <section key={title}>
              <h2>{title}</h2>
              <p>{text}</p>
            </section>
          ))
        )}
        <Link className="text-link" href="/">
          Return to the portal
        </Link>
      </article>
    </main>
  );
}

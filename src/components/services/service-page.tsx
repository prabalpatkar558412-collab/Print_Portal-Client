"use client";
import { useState } from "react";
import Link from "next/link";
import { useForm, type FieldValues } from "react-hook-form";
import {
  FileDown,
  ShieldCheck,
  Wallet,
  Info,
  CircleCheck,
  CircleAlert,
  Clock3,
  LoaderCircle,
  Search,
  Grid2X2,
  LockKeyhole,
} from "lucide-react";
import { usePortal } from "@/hooks/use-portal";
import { PageHeading, ServiceCard } from "@/components/dashboard/overview";
import { ServiceIcon } from "@/components/dashboard/icons";
import { Button } from "@/components/ui/button";
import { Badge, Status } from "@/components/ui/badge";
import { TransactionTable, downloadDocument } from "@/components/tables/transactions";
import { money, shortId } from "@/lib/utils";
import type { Service, ServiceRequest } from "@/types/portal";
import { toast } from "sonner";
export function ServiceCatalog() {
  const { data } = usePortal();
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All services");
  const services = data.services.filter(
    (s) =>
      (!search || s.name.toLowerCase().includes(search.toLowerCase())) &&
      (category === "All services" || s.category === category),
  );
  return (
    <>
      <PageHeading
        title="Every service. One workspace."
        description="Discover fast, reliable services that make your customers' day easier."
        action={
          <Badge tone="success">
            {data.services.filter((s) => s.enabled && !s.maintenance).length} services available
          </Badge>
        }
      />
      <div className="catalog-toolbar">
        <div className="tabs">
          {["All services", "Documents", "Utilities", "Recharge"].map((c) => (
            <button
              className={category === c ? "selected" : ""}
              key={c}
              onClick={() => setCategory(c)}
            >
              {c}
            </button>
          ))}
        </div>
        <div className="table-search">
          <Search size={17} />
          <input
            aria-label="Search service catalog"
            placeholder="Find a service..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>
      <div className="service-grid catalog-grid">
        {services.map((service) => (
          <ServiceCard service={service} key={service.id} />
        ))}
      </div>
      {!services.length && (
        <div className="card empty-state">
          <Grid2X2 size={30} />
          <h2>No matching services</h2>
          <p>Try a different name or category.</p>
          <Button
            variant="outline"
            onClick={() => {
              setSearch("");
              setCategory("All services");
            }}
          >
            Clear filters
          </Button>
        </div>
      )}
      <div className="catalog-note">
        <ShieldCheck size={18} />
        Documents are retrieved only through approved, consent-based workflows. All current document
        outputs are synthetic demos.
      </div>
    </>
  );
}
export function ServicePage({ code }: { code: string }) {
  const { data } = usePortal();
  const service = data.services.find((s) => s.code === code);
  if (!service)
    return (
      <div className="card empty-state">
        <h1>Service not found</h1>
        <Button asChild>
          <Link href={`/${data.profile.role}/services`}>Browse services</Link>
        </Button>
      </div>
    );
  return <ServiceForm key={service.id} service={service} />;
}
function ServiceForm({ service }: { service: Service }) {
  const { data, mutate, busy } = usePortal();
  const {
    register,
    handleSubmit,
    formState: { errors },
    reset,
  } = useForm();
  const [result, setResult] = useState<ServiceRequest | null>(null);
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [submitted, setSubmitted] = useState(false);
  const unavailable = !service.enabled || service.maintenance;
  const price = data.profile.role === "distributor" ? service.distributor_price : service.price;
  const insufficient = data.wallet.available < price;
  const rc = service.code === "rc-pdf";
  async function submit(values: FieldValues) {
    if (submitted || busy) return;
    setSubmitted(true);
    const fields: Record<string, string> = {};
    for (const field of service.input_schema)
      if (values[field.name]) fields[field.name] = String(values[field.name]).trim().toUpperCase();
    // Provider option values are case sensitive; preserve the selected option exactly.
    for (const field of service.input_schema)
      if (field.options) fields[field.name] = String(values[field.name]);
    try {
      const response = await mutate<ServiceRequest>(
        "requests",
        {
          service_id: service.id,
          fields,
          server: values.server,
          card_type: "demo-pdf",
          consent: values.consent,
          verification: values.verification,
          scenario: values.scenario || "success",
        },
        key,
      );
      setResult(response);
      if (response.status === "success") toast.success("Your demo PDF is ready");
      else if (response.status === "failed")
        toast.error("Demo request failed. The reserved charge was released.");
      else toast.info("Request pending. Your charge remains reserved.");
    } catch {
      setSubmitted(false);
    }
  }
  function another() {
    reset();
    setResult(null);
    setKey(crypto.randomUUID());
    setSubmitted(false);
  }
  return (
    <>
      <PageHeading
        title={rc ? "RC PDF AUTO" : service.name}
        description={
          rc ? "Authorized registration document retrieval, without the wait." : service.description
        }
        action={
          <Link className="text-link" href={`/${data.profile.role}/services`}>
            <Grid2X2 size={15} />
            All services
          </Link>
        }
      />
      <div className="service-workspace">
        <section className="card service-form-card">
          <div className="card-heading">
            <div className="service-title">
              <span className={`service-icon icon-${service.icon}`}>
                <ServiceIcon icon={service.icon} />
              </span>
              <div>
                <h2>{rc ? "RC PDF Auto Fetch" : `${service.name} Request`}</h2>
                <p>A few details. One simple request.</p>
              </div>
            </div>
            <Badge tone={unavailable ? "warning" : "success"}>
              {unavailable ? "Unavailable" : "Server online"}
            </Badge>
          </div>
          {unavailable ? (
            <div className="service-unavailable">
              <CircleAlert size={38} />
              <h3>Service temporarily unavailable.</h3>
              <p>
                {service.maintenance
                  ? "This service is undergoing maintenance. Please check back soon."
                  : "An approved provider has not been enabled for this service."}
              </p>
              <Button asChild variant="outline">
                <Link href={`/${data.profile.role}/services`}>Explore available services</Link>
              </Button>
            </div>
          ) : (
            <form className="service-form" onSubmit={handleSubmit(submit)}>
              <div className="demo-callout">
                <Info size={18} />
                <div>
                  <strong>You&apos;re in the document sandbox</strong>
                  <p>
                    Use a synthetic reference beginning with <code>DEMO</code>. The PDF is visibly
                    marked “DEMO – NOT AN OFFICIAL DOCUMENT”.
                  </p>
                </div>
              </div>
              <div className="form-grid">
                {service.input_schema.map((field) => (
                  <label key={field.name}>
                    {field.label}
                    {field.required && <span className="required"> *</span>}
                    {field.options ? (
                      <select
                        {...register(field.name, { required: `${field.label} is required` })}
                        defaultValue=""
                      >
                        <option value="" disabled>
                          {field.placeholder}
                        </option>
                        {field.options.map((option) => (
                          <option key={option} value={option}>
                            {option}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        placeholder={field.placeholder}
                        autoComplete="off"
                        maxLength={120}
                        {...register(field.name, {
                          required: field.required ? `${field.label} is required` : false,
                          ...(field.pattern
                            ? {
                                pattern: {
                                  value: new RegExp(field.pattern),
                                  message: `Enter a valid ${field.label.toLowerCase()}`,
                                },
                              }
                            : {}),
                        })}
                      />
                    )}
                    {errors[field.name] && (
                      <span className="field-error">{String(errors[field.name]?.message)}</span>
                    )}
                  </label>
                ))}
                <label>
                  Select Server<span className="required"> *</span>
                  <select {...register("server")} defaultValue="main">
                    <option value="main">Main Server</option>
                    <option value="backup" disabled>
                      Backup Server — not configured
                    </option>
                  </select>
                  <small className="field-help">
                    <span className="tiny-dot" />
                    Main server is operational
                  </small>
                </label>
                <label>
                  Select Card Type<span className="required"> *</span>
                  <select aria-label="Select Card Type" defaultValue="demo-pdf">
                    <option value="demo-pdf">Synthetic demo PDF</option>
                  </select>
                  <small className="field-help">Only supported provider formats are shown.</small>
                </label>
                <label className="span-full">
                  Demo outcome
                  <select {...register("scenario")} defaultValue="success">
                    <option value="success">Success — create a synthetic PDF</option>
                    <option value="failed">Confirmed failure — release reserved credits</option>
                    <option value="pending">Pending — keep credits reserved for review</option>
                  </select>
                </label>
              </div>
              <div className="charge-summary">
                <div>
                  <span className="icon-tile purple small">
                    <FileDown size={18} />
                  </span>
                  <span>
                    Service charge<strong>{money(price)}</strong>
                  </span>
                </div>
                <span className="charge-separator" />
                <div>
                  <span className="icon-tile green small">
                    <Wallet size={18} />
                  </span>
                  <span>
                    Available wallet balance<strong>{money(data.wallet.available)}</strong>
                  </span>
                </div>
                <Badge tone="purple">Pay on fulfillment</Badge>
              </div>
              <div className="consent-options">
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    {...register("consent", { required: "Customer authorization is required" })}
                  />
                  <span>
                    I confirm that the customer has authorized this request and agreed to the{" "}
                    <Link href="/policies/consent" target="_blank">
                      customer consent terms
                    </Link>
                    .
                  </span>
                </label>
                {errors.consent && (
                  <span className="field-error">{String(errors.consent.message)}</span>
                )}
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    {...register("verification", {
                      required: "Ownership verification is required",
                    })}
                  />
                  <span>
                    I confirm this is a synthetic demo and ownership verification has been
                    acknowledged. A live service must complete the approved provider&apos;s official
                    verification.
                  </span>
                </label>
                {errors.verification && (
                  <span className="field-error">{String(errors.verification.message)}</span>
                )}
              </div>
              {insufficient && (
                <div className="error-box">
                  <CircleAlert size={18} />
                  Insufficient balance for this request.{" "}
                  <Link href={`/${data.profile.role}/wallet/add`}>Add balance</Link>
                </div>
              )}
              {result && (
                <div className={`request-result result-${result.status}`} role="status">
                  {result.status === "success" ? (
                    <CircleCheck size={24} />
                  ) : result.status === "failed" ? (
                    <CircleAlert size={24} />
                  ) : (
                    <Clock3 size={24} />
                  )}
                  <div>
                    <strong>
                      {result.status === "success"
                        ? "Your demo PDF is ready to download"
                        : result.status === "failed"
                          ? "Request failed. Your charge was released."
                          : "Request received. Awaiting confirmed outcome."}
                    </strong>
                    <p>
                      {shortId(result.id)} · {money(result.amount)} ·{" "}
                      <Status status={result.status} />
                    </p>
                  </div>
                </div>
              )}
              <div className="form-actions">
                {result ? (
                  <>
                    <Button type="button" variant="outline" onClick={another}>
                      Start another request
                    </Button>
                    {result.status === "success" && (
                      <Button type="button" onClick={() => downloadDocument(result.id)}>
                        <FileDown size={17} />
                        Download demo PDF
                      </Button>
                    )}
                  </>
                ) : (
                  <Button type="submit" disabled={busy || submitted || insufficient}>
                    {busy || submitted ? (
                      <LoaderCircle className="spin" size={18} />
                    ) : (
                      <FileDown size={18} />
                    )}
                    {busy || submitted ? "Processing your request..." : "Fetch & Download PDF"}
                  </Button>
                )}
                <span>
                  <LockKeyhole size={14} />
                  Encrypted. Authorized. Accounted for.
                </span>
              </div>
            </form>
          )}
        </section>
        <aside className="service-guide">
          <section className="card">
            <span className="icon-tile purple">
              <ShieldCheck size={25} />
            </span>
            <h3>
              Simple steps.
              <br />
              Secure service.
            </h3>
            <ol>
              <li>
                <span>1</span>
                <div>
                  <strong>Enter the details</strong>
                  <p>Use the reference supported by your service provider.</p>
                </div>
              </li>
              <li>
                <span>2</span>
                <div>
                  <strong>Confirm authorization</strong>
                  <p>Consent and ownership verification come first.</p>
                </div>
              </li>
              <li>
                <span>3</span>
                <div>
                  <strong>Fetch your document</strong>
                  <p>Download securely when the request is fulfilled.</p>
                </div>
              </li>
            </ol>
            <div className="guide-note">
              <Info size={17} />
              <p>
                Your service charge is reserved once. A confirmed failure releases it automatically.
              </p>
            </div>
          </section>
          <section className="help-note">
            <h3>A little assistance?</h3>
            <p>We&apos;re here to help with your requests.</p>
            <Link href={`/${data.profile.role}/support`}>Contact support</Link>
          </section>
        </aside>
      </div>
      <section className="card service-records">
        <div className="card-heading">
          <div>
            <span className="eyebrow">YOUR RECENT ACTIVITY</span>
            <h2>LAST 10 RECORDS</h2>
          </div>
          <Badge>
            {data.requests.filter((r) => r.service_id === service.id).length} total requests
          </Badge>
        </div>
        <TransactionTable compact serviceId={service.id} />
      </section>
    </>
  );
}

"use client";
import { useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import {
  UserRound,
  ShieldCheck,
  KeyRound,
  LoaderCircle,
  Save,
  Mail,
  MapPin,
  Store,
} from "lucide-react";
import { toast } from "sonner";
import { usePortal, api } from "@/hooks/use-portal";
import { PageHeading } from "./overview";
import { Button } from "@/components/ui/button";
import { Status, Badge } from "@/components/ui/badge";
import { initials, dateTime } from "@/lib/utils";
export function ProfilePage() {
  const { data, mutate, busy } = usePortal();
  const p = data.profile;
  const { register, handleSubmit } = useForm({
    defaultValues: {
      full_name: p.full_name,
      shop_name: p.shop_name,
      mobile: p.mobile,
      state: p.state,
      district: p.district,
      pin_code: p.pin_code,
    },
  });
  return (
    <>
      <PageHeading
        title="Make yourself at home."
        description="Keep your business and contact details up to date."
      />
      <div className="profile-page-grid">
        <section className="card profile-card">
          <span className="avatar large">{initials(p.full_name)}</span>
          <h2>{p.full_name}</h2>
          <p>{p.shop_name}</p>
          <Badge tone="purple">{p.role}</Badge>
          <Status status={p.status} />
          <dl className="profile-facts">
            <dt>
              <Mail size={16} />
              Email
            </dt>
            <dd>{p.email}</dd>
            <dt>
              <MapPin size={16} />
              Location
            </dt>
            <dd>
              {p.district}, {p.state}
            </dd>
            <dt>
              <Store size={16} />
              Member since
            </dt>
            <dd>{dateTime(p.created_at)}</dd>
          </dl>
          <Link className="text-link" href={`/${p.role}/password`}>
            <KeyRound size={15} />
            Change your password
          </Link>
        </section>
        <section className="card">
          <div className="card-heading">
            <div>
              <h2>Profile details</h2>
              <p>The essentials for your everyday business.</p>
            </div>
            <UserRound size={21} />
          </div>
          <form
            className="padded-form"
            onSubmit={handleSubmit(async (values) => {
              try {
                await mutate("profile", values);
                toast.success("Your profile has been updated");
              } catch {}
            })}
          >
            <div className="form-grid">
              <label>
                Full name
                <input required minLength={2} maxLength={100} {...register("full_name")} />
              </label>
              <label>
                Shop name
                <input required minLength={2} maxLength={150} {...register("shop_name")} />
              </label>
              <label>
                Mobile number
                <input required maxLength={10} {...register("mobile")} />
              </label>
              <label>
                Email address
                <input value={p.email} readOnly />
                <small className="field-help">Contact support to change your verified email.</small>
              </label>
              <label>
                State
                <input required maxLength={60} {...register("state")} />
              </label>
              <label>
                District
                <input required maxLength={60} {...register("district")} />
              </label>
              <label>
                PIN code
                <input required pattern="[1-9][0-9]{5}" {...register("pin_code")} />
              </label>
            </div>
            <div className="form-actions">
              <Button disabled={busy}>
                <Save size={16} />
                Save profile
              </Button>
            </div>
          </form>
        </section>
      </div>
    </>
  );
}
export function PasswordPage() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <>
      <PageHeading
        title="A little security goes a long way."
        description="Choose a strong, unique password for your account."
      />
      <section className="card password-card">
        <div className="card-heading">
          <div className="service-title">
            <span className="icon-tile purple">
              <KeyRound size={23} />
            </span>
            <div>
              <h2>Change password</h2>
              <p>All active sessions will be signed out.</p>
            </div>
          </div>
        </div>
        <form
          className="padded-form"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            if (form.get("password") !== form.get("confirm_password")) {
              setError("Passwords do not match");
              return;
            }
            setError("");
            setBusy(true);
            try {
              const result = await api<{ redirect: string }>(
                "profile/password",
                Object.fromEntries(form),
              );
              toast.success("Password updated. Please sign in again.");
              window.location.assign(result.redirect);
            } catch (err) {
              setError(err instanceof Error ? err.message : "Could not change password");
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>
            Current password
            <input
              autoComplete="current-password"
              type="password"
              name="current_password"
              required
            />
          </label>
          <label>
            New password
            <input
              autoComplete="new-password"
              type="password"
              name="password"
              required
              minLength={10}
              maxLength={128}
            />
          </label>
          <label>
            Confirm new password
            <input
              autoComplete="new-password"
              type="password"
              name="confirm_password"
              required
              minLength={10}
            />
          </label>
          <div className="info-box">
            <ShieldCheck size={18} />
            Use at least 10 characters with uppercase and lowercase letters, a number, and a symbol.
          </div>
          {error && (
            <p className="field-error" role="alert">
              {error}
            </p>
          )}
          <Button disabled={busy}>
            {busy ? <LoaderCircle className="spin" size={16} /> : <KeyRound size={16} />}Update
            password
          </Button>
        </form>
      </section>
    </>
  );
}

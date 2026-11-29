"use client";
import { useState, type FormEvent } from "react";
import {
  Users,
  Plus,
  Search,
  Pencil,
  Save,
  ShieldCheck,
  Wallet,
  Cable,
  Megaphone,
  ClipboardCopy,
  Network,
  BadgeIndianRupee,
  FileClock,
  CircleCheck,
  Activity,
  Download,
  Link2,
} from "lucide-react";
import { toast } from "sonner";
import Link from "next/link";
import { usePortal } from "@/hooks/use-portal";
import { PageHeading, Stat, UsageChart } from "./overview";
import { Button } from "@/components/ui/button";
import { Badge, Status } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/dialog";
import { ServiceIcon } from "./icons";
import { CreateService } from "@/components/services/create-service";
import { BrandAsset } from "@/components/forms/brand-assets";
import { money, dateTime, shortId, initials } from "@/lib/utils";
import type { Profile, Service, Provider, Announcement } from "@/types/portal";
function ConfirmReason() {
  return (
    <div className="confirmation-box">
      <label>
        Reason for this change
        <textarea
          name="reason"
          required
          minLength={5}
          maxLength={500}
          placeholder="Add a clear reason for the audit log"
          rows={2}
        />
      </label>
      <label className="checkbox-label">
        <input type="checkbox" required />
        <span>I have reviewed these details and confirm this change.</span>
      </label>
    </div>
  );
}
function formValues(e: FormEvent<HTMLFormElement>) {
  e.preventDefault();
  return Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
}
export function UsersPage({ type }: { type?: string }) {
  const { data, mutate, busy } = usePortal();
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Profile | null>(null);
  const [invite, setInvite] = useState(false);
  const [inviteUrl, setInviteUrl] = useState("");
  const [assign, setAssign] = useState(false);
  const distributor = data.profile.role === "distributor";
  const users = data.users.filter(
    (u) =>
      (!type || u.role === type) &&
      (distributor ? u.id !== data.profile.id : true) &&
      `${u.full_name} ${u.email} ${u.shop_name}`.toLowerCase().includes(search.toLowerCase()),
  );
  const title = distributor
    ? "Good business starts with good people."
    : type === "retailer"
      ? "Your retailer network"
      : type === "distributor"
        ? "Your distribution network"
        : "People make it possible.";
  return (
    <>
      <PageHeading
        title={title}
        description={
          distributor
            ? "Manage your assigned retailers and track their activity."
            : "Approve accounts, manage access, and keep your network in good shape."
        }
        action={
          distributor ? (
            <Button
              onClick={() => {
                setInvite(true);
                setInviteUrl("");
              }}
            >
              <Plus size={16} />
              Invite retailer
            </Button>
          ) : (
            <Button variant="outline" onClick={() => setAssign(true)}>
              <Network size={16} />
              Assign retailer
            </Button>
          )
        }
      />
      <div className="card">
        <div className="card-heading">
          <div>
            <h2>
              {type === "retailer" || distributor
                ? "Retailers"
                : type === "distributor"
                  ? "Distributors"
                  : "All users"}{" "}
              <span className="count-chip">{users.length}</span>
            </h2>
            <p>
              {distributor
                ? "Only retailers assigned to your account are visible."
                : "New registrations require administrator approval."}
            </p>
          </div>
          <div className="table-search">
            <Search size={17} />
            <input
              aria-label="Search users"
              placeholder="Search your network..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Name / Shop</th>
                <th>Contact</th>
                <th>Role</th>
                <th>Status</th>
                <th>Wallet balance</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td>
                    <div className="table-service">
                      <span className="avatar small">{initials(u.full_name)}</span>
                      <div>
                        <strong>{u.full_name}</strong>
                        <small className="table-subtext">{u.shop_name}</small>
                      </div>
                    </div>
                  </td>
                  <td>
                    {u.email}
                    <small className="table-subtext">
                      {u.mobile === "0000000000" ? "Synthetic account" : u.mobile}
                    </small>
                  </td>
                  <td>
                    <Badge tone="purple">{u.role}</Badge>
                  </td>
                  <td>
                    <Status status={u.status} />
                  </td>
                  <td>{money(data.wallets.find((w) => w.user_id === u.id)?.available || 0)}</td>
                  <td>
                    {distributor ? (
                      <Link className="text-link" href="/distributor/allocations">
                        Allocate credits
                      </Link>
                    ) : (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setSelected(u)}
                        disabled={u.id === data.profile.id}
                      >
                        <Pencil size={14} />
                        Manage
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
              {!users.length && (
                <tr>
                  <td colSpan={6}>
                    <div className="empty-state">
                      <Users size={30} />
                      <h3>No users to display</h3>
                      <p>
                        {distributor
                          ? "Create an invitation to start your retailer network."
                          : "Try a different search."}
                      </p>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      <Dialog
        open={Boolean(selected)}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
        title="Manage account access"
        description={selected?.email}
      >
        {selected && (
          <form
            className="stack-form"
            onSubmit={async (e) => {
              const v = formValues(e);
              try {
                await mutate("admin/user", { ...v, id: selected.id });
                setSelected(null);
                toast.success("Account access updated");
              } catch {}
            }}
          >
            <label>
              Account status
              <select name="status" defaultValue={selected.status}>
                <option value="active">Active / approve account</option>
                <option value="pending">Approval pending</option>
                <option value="suspended">Suspended</option>
              </select>
            </label>
            <label>
              Role
              <select name="role" defaultValue={selected.role}>
                <option value="retailer">Retailer</option>
                <option value="distributor">Distributor</option>
                <option value="admin">Super Admin</option>
              </select>
            </label>
            <ConfirmReason />
            <div className="dialog-actions">
              <Button variant="outline" type="button" onClick={() => setSelected(null)}>
                Cancel
              </Button>
              <Button disabled={busy}>
                <ShieldCheck size={16} />
                Confirm access change
              </Button>
            </div>
          </form>
        )}
      </Dialog>
      <Dialog
        open={invite}
        onOpenChange={setInvite}
        title="Grow your retailer network"
        description="Create a seven-day invitation link. Share it with your retailer yourself."
      >
        {inviteUrl ? (
          <div className="stack-form">
            <div className="info-box">
              <CircleCheck size={20} />
              Your invitation is ready. No message has been sent.
            </div>
            <label>
              Invitation link
              <input readOnly value={inviteUrl} />
            </label>
            <Button
              onClick={async () => {
                await navigator.clipboard.writeText(inviteUrl);
                toast.success("Invitation link copied");
              }}
            >
              <ClipboardCopy size={16} />
              Copy invitation link
            </Button>
          </div>
        ) : (
          <form
            className="stack-form"
            onSubmit={async (e) => {
              const v = formValues(e);
              try {
                const result = await mutate<{ url: string }>("distributor/invite", v);
                setInviteUrl(result.url);
              } catch {}
            }}
          >
            <label>
              Retailer / shop name
              <input
                name="name"
                required
                minLength={2}
                maxLength={100}
                placeholder="Enter the retailer's shop name"
              />
            </label>
            <div className="info-box">
              The retailer registers using this link and waits for administrator approval. They are
              assigned only to your account.
            </div>
            <Button disabled={busy}>
              <Link2 size={16} />
              Create invitation link
            </Button>
          </form>
        )}
      </Dialog>
      <Dialog
        open={assign}
        onOpenChange={setAssign}
        title="Assign a retailer"
        description="The selected distributor will be able to view this retailer's activity and allocate credits."
      >
        <form
          className="stack-form"
          onSubmit={async (e) => {
            const v = formValues(e);
            try {
              await mutate("admin/assignment", { ...v, id: "assignment" });
              setAssign(false);
              toast.success("Retailer assignment updated");
            } catch {}
          }}
        >
          <label>
            Retailer
            <select name="retailer_id" required>
              <option value="">Select retailer</option>
              {data.users
                .filter((u) => u.role === "retailer")
                .map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.full_name} · {u.shop_name}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Distributor
            <select name="distributor_id" required>
              <option value="">Select distributor</option>
              {data.users
                .filter((u) => u.role === "distributor")
                .map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.full_name}
                  </option>
                ))}
            </select>
          </label>
          <ConfirmReason />
          <Button disabled={busy}>Confirm assignment</Button>
        </form>
      </Dialog>
    </>
  );
}
export function ServiceManagement() {
  const { data, mutate, busy } = usePortal();
  const [selected, setSelected] = useState<Service | null>(null);
  return (
    <>
      <PageHeading
        title="The services behind your business."
        description="Manage availability, ordering and prices from one place."
        action={<CreateService />}
      />
      <section className="card">
        <div className="card-heading">
          <div>
            <h2>Service catalog & pricing</h2>
            <p>Prices are server-managed and stored as integer paise.</p>
          </div>
          <Badge tone="purple">{data.services.length} services</Badge>
        </div>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Service</th>
                <th>Retailer price</th>
                <th>Distributor price</th>
                <th>Provider cost</th>
                <th>Availability</th>
                <th>Order</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {data.services.map((s) => (
                <tr key={s.id}>
                  <td>
                    <div className="table-service">
                      <span className={`icon-tile icon-${s.icon}`}>
                        <ServiceIcon icon={s.icon} />
                      </span>
                      <div>
                        <strong>{s.name}</strong>
                        <small className="table-subtext mono">{s.code}</small>
                      </div>
                    </div>
                  </td>
                  <td>{money(s.price)}</td>
                  <td>{money(s.distributor_price)}</td>
                  <td>{money(s.provider_cost)}</td>
                  <td>
                    <Status
                      status={s.maintenance ? "pending" : s.enabled ? "active" : "disabled"}
                    />
                  </td>
                  <td>{s.sort_order}</td>
                  <td>
                    <Button variant="outline" size="sm" onClick={() => setSelected(s)}>
                      <Pencil size={14} />
                      Edit service
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <Dialog
        open={Boolean(selected)}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
        title="Edit service & pricing"
        description={selected?.name}
        wide
      >
        {selected && (
          <form
            className="stack-form"
            onSubmit={async (e) => {
              const v = formValues(e);
              try {
                await mutate("admin/service", {
                  ...v,
                  id: selected.id,
                  provider_id: v.provider_id || null,
                  price: Math.round(Number(v.price) * 100),
                  distributor_price: Math.round(Number(v.distributor_price) * 100),
                  provider_cost: Math.round(Number(v.provider_cost) * 100),
                  enabled: v.enabled === "on",
                  maintenance: v.maintenance === "on",
                  sort_order: Number(v.sort_order),
                });
                toast.success("Service settings updated");
                setSelected(null);
              } catch {}
            }}
          >
            <div className="form-grid">
              <label>
                Service name
                <input name="name" defaultValue={selected.name} required minLength={2} />
              </label>
              <label>
                Approved provider
                <select name="provider_id" defaultValue={selected.provider_id || ""}>
                  <option value="">No provider configured</option>
                  {data.providers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Display order
                <input
                  name="sort_order"
                  type="number"
                  min="1"
                  max="1000"
                  defaultValue={selected.sort_order}
                  required
                />
              </label>
              <label className="span-full">
                Description
                <input
                  name="description"
                  defaultValue={selected.description}
                  maxLength={250}
                  required
                />
              </label>
              <label>
                Retailer price (INR)
                <input
                  name="price"
                  type="number"
                  min="0.01"
                  step="0.01"
                  defaultValue={selected.price / 100}
                  required
                />
              </label>
              <label>
                Distributor price (INR)
                <input
                  name="distributor_price"
                  type="number"
                  min="0.01"
                  step="0.01"
                  defaultValue={selected.distributor_price / 100}
                  required
                />
              </label>
              <label>
                Provider cost (INR)
                <input
                  name="provider_cost"
                  type="number"
                  min="0"
                  step="0.01"
                  defaultValue={selected.provider_cost / 100}
                  required
                />
              </label>
              <div className="stack-form">
                <label className="checkbox-label">
                  <input type="checkbox" name="enabled" defaultChecked={selected.enabled} />
                  <span>Service enabled</span>
                </label>
                <label className="checkbox-label">
                  <input type="checkbox" name="maintenance" defaultChecked={selected.maintenance} />
                  <span>Maintenance mode</span>
                </label>
              </div>
            </div>
            <ConfirmReason />
            <Button disabled={busy}>
              <Save size={16} />
              Confirm service changes
            </Button>
          </form>
        )}
      </Dialog>
    </>
  );
}
export function ProvidersPage() {
  const { data, mutate, busy } = usePortal();
  const [selected, setSelected] = useState<Provider | null>(null);
  const [create, setCreate] = useState(false);
  return (
    <>
      <PageHeading
        title="Reliable connections. Better service."
        description="Manage approved providers, priority and service availability."
        action={
          <Button onClick={() => setCreate(true)}>
            <Plus size={16} />
            Register provider
          </Button>
        }
      />
      <div className="info-box provider-info">
        <ShieldCheck size={21} />
        <div>
          <strong>Live providers stay disabled until an approved adapter is installed.</strong>
          <p>
            Credentials are read from server environment variables. Only the environment variable
            names are stored here.
          </p>
        </div>
      </div>
      <div className="provider-grid">
        {data.providers.map((p) => (
          <section className="card provider-card" key={p.id}>
            <div className="card-heading">
              <span className="icon-tile purple">
                <Cable size={25} />
              </span>
              <Status status={p.status} />
            </div>
            <h2>{p.name}</h2>
            <Badge tone="purple">
              {p.mode === "demo" ? "Synthetic sandbox" : "Live adapter disabled"}
            </Badge>
            <dl className="details-list">
              <dt>Provider code</dt>
              <dd className="mono">{p.code}</dd>
              <dt>Priority</dt>
              <dd>{p.priority}</dd>
              <dt>Request timeout</dt>
              <dd>{p.timeout_ms / 1000} seconds</dd>
              <dt>Credential reference</dt>
              <dd className="mono">{p.credential_reference || "None"}</dd>
              <dt>Health</dt>
              <dd>
                {p.enabled && p.code === "mock"
                  ? "Operational · local adapter"
                  : "Disabled until integration review"}
              </dd>
            </dl>
            <Button variant="outline" onClick={() => setSelected(p)}>
              <Pencil size={15} />
              Configure provider
            </Button>
          </section>
        ))}
      </div>
      <Dialog
        open={Boolean(selected)}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
        title="Provider configuration"
        description={selected?.name}
      >
        {selected && (
          <form
            className="stack-form"
            onSubmit={async (e) => {
              const v = formValues(e);
              try {
                await mutate("admin/provider", {
                  ...v,
                  id: selected.id,
                  enabled: v.enabled === "on",
                  priority: Number(v.priority),
                  timeout_ms: Number(v.timeout_ms),
                });
                setSelected(null);
                toast.success("Provider configuration saved");
              } catch {}
            }}
          >
            <label>
              Priority
              <input
                name="priority"
                type="number"
                defaultValue={selected.priority}
                min="1"
                max="100"
                required
              />
            </label>
            <label>
              Timeout (milliseconds)
              <input
                name="timeout_ms"
                type="number"
                defaultValue={selected.timeout_ms}
                min="1000"
                max="60000"
                required
              />
            </label>
            <label className="checkbox-label">
              <input
                name="enabled"
                type="checkbox"
                defaultChecked={selected.enabled}
                disabled={selected.code !== "mock"}
              />
              <span>Provider enabled</span>
            </label>
            <ConfirmReason />
            <Button disabled={busy}>Confirm provider change</Button>
          </form>
        )}
      </Dialog>
      <Dialog
        open={create}
        onOpenChange={setCreate}
        title="Register an approved provider"
        description="This creates a disabled provider record. A documented, reviewed server adapter is required before activation."
      >
        <form
          className="stack-form"
          onSubmit={async (e) => {
            const v = formValues(e);
            try {
              await mutate("admin/provider-create", v);
              setCreate(false);
              toast.success("Provider registered in disabled state");
            } catch {}
          }}
        >
          <label>
            Provider name
            <input name="name" required minLength={3} maxLength={100} />
          </label>
          <label>
            Unique provider code
            <input name="code" required pattern="[a-z0-9-]{3,40}" placeholder="approved-provider" />
          </label>
          <label>
            Credential environment variable
            <input
              name="credential_reference"
              required
              pattern="[A-Z_][A-Z0-9_]{2,80}"
              placeholder="APPROVED_PROVIDER_API_KEY"
            />
          </label>
          <ConfirmReason />
          <Button disabled={busy}>Register disabled provider</Button>
        </form>
      </Dialog>
    </>
  );
}
export function AllocationPage() {
  const { data, mutate, busy } = usePortal();
  const [selected, setSelected] = useState<Profile | null>(null);
  const distributor = data.profile.role === "distributor";
  const users = data.users.filter((u) =>
    distributor ? data.assignments.some((a) => a.retailer_id === u.id) : true,
  );
  return (
    <>
      <PageHeading
        title={
          distributor
            ? "Give your network a little momentum."
            : "Wallets, with full accountability."
        }
        description={
          distributor
            ? "Allocate your existing service credits to assigned retailers."
            : "Review balances and record authorized adjustments with a clear audit trail."
        }
      />
      <div className="stats-grid support-stats">
        <Stat
          label={distributor ? "Your available credits" : "Wallet liabilities"}
          value={money(distributor ? data.wallet.available : data.reconciliation.walletLiability)}
          icon={Wallet}
        />
        <Stat label="Eligible accounts" value={users.length} icon={Users} color="blue" />
        <Stat
          label="Ledger integrity"
          value={data.reconciliation.balanced ? "Balanced" : "Review required"}
          icon={ShieldCheck}
          color="green"
        />
      </div>
      <section className="card">
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Account</th>
                <th>Available</th>
                <th>Reserved</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => {
                const w = data.wallets.find((w) => w.user_id === u.id);
                return (
                  <tr key={u.id}>
                    <td>
                      <strong>{u.full_name}</strong>
                      <small className="table-subtext">{u.shop_name}</small>
                    </td>
                    <td>{money(w?.available || 0)}</td>
                    <td>{money(w?.reserved || 0)}</td>
                    <td>
                      <Status status={u.status} />
                    </td>
                    <td>
                      <Button variant="outline" size="sm" onClick={() => setSelected(u)}>
                        <Plus size={14} />
                        {distributor ? "Allocate credits" : "Adjust balance"}
                      </Button>
                    </td>
                  </tr>
                );
              })}
              {!users.length && (
                <tr>
                  <td colSpan={5}>
                    <div className="empty-state">No assigned accounts yet.</div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
      <Dialog
        open={Boolean(selected)}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
        title={distributor ? "Allocate service credits" : "Adjust wallet balance"}
        description={selected?.full_name}
      >
        {selected && (
          <form
            className="stack-form"
            onSubmit={async (e) => {
              const v = formValues(e);
              const amount =
                Math.round(Number(v.amount) * 100) * (v.direction === "debit" ? -1 : 1);
              try {
                await mutate(
                  distributor ? "wallet/allocate" : "wallet/adjust",
                  { user_id: selected.id, amount, reason: v.reason },
                  crypto.randomUUID(),
                );
                setSelected(null);
                toast.success(
                  distributor ? "Service credits allocated" : "Wallet adjustment recorded",
                );
              } catch {}
            }}
          >
            <label>
              Amount (INR)
              <input type="number" name="amount" min="0.01" max="100000" step="0.01" required />
            </label>
            {!distributor && (
              <label>
                Adjustment type
                <select name="direction">
                  <option value="credit">Credit wallet</option>
                  <option value="debit">Debit available balance</option>
                </select>
              </label>
            )}
            {distributor && (
              <div className="info-box">
                Credits are deducted from your available wallet and added to this assigned retailer.
                Only portal services can use these credits.
              </div>
            )}
            <ConfirmReason />
            <Button disabled={busy}>
              <ShieldCheck size={16} />
              Confirm {distributor ? "allocation" : "adjustment"}
            </Button>
          </form>
        )}
      </Dialog>
    </>
  );
}
export function AnnouncementsPage() {
  const { data, mutate, busy } = usePortal();
  const [selected, setSelected] = useState<Announcement | "new" | null>(null);
  const isAdmin = data.profile.role === "admin";
  return (
    <>
      <PageHeading
        title="A little news from your workspace."
        description="Service updates, useful information, and everything in between."
        action={
          isAdmin && (
            <Button onClick={() => setSelected("new")}>
              <Plus size={16} />
              New announcement
            </Button>
          )
        }
      />
      <div className="announcement-grid">
        {data.announcements.map((a) => (
          <article className="card announcement-article" key={a.id}>
            <div>
              <span className="icon-tile purple">
                <Megaphone size={23} />
              </span>
              <Badge tone={a.tone}>{a.enabled ? "Published" : "Hidden"}</Badge>
            </div>
            <h2>{a.title}</h2>
            <p>{a.body}</p>
            <footer>
              <small>{dateTime(a.created_at)}</small>
              {isAdmin && (
                <Button size="sm" variant="outline" onClick={() => setSelected(a)}>
                  <Pencil size={14} />
                  Edit
                </Button>
              )}
            </footer>
          </article>
        ))}
        {!data.announcements.length && (
          <section className="card empty-state">
            <Megaphone size={30} />
            <h2>You&apos;re all caught up.</h2>
            <p>Portal updates will appear here.</p>
          </section>
        )}
      </div>
      <Dialog
        open={Boolean(selected)}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
        title={selected === "new" ? "Create announcement" : "Edit announcement"}
        description="Publish or hide updates across the portal."
      >
        {selected && (
          <form
            className="stack-form"
            onSubmit={async (e) => {
              const v = formValues(e);
              try {
                await mutate("admin/announcement", {
                  ...v,
                  id: selected === "new" ? "new" : selected.id,
                  enabled: v.enabled === "on",
                });
                setSelected(null);
                toast.success("Announcement saved");
              } catch {}
            }}
          >
            <label>
              Title
              <input
                name="title"
                minLength={3}
                maxLength={150}
                required
                defaultValue={selected === "new" ? "" : selected.title}
              />
            </label>
            <label>
              Message
              <textarea
                name="body"
                minLength={5}
                maxLength={2000}
                rows={4}
                required
                defaultValue={selected === "new" ? "" : selected.body}
              />
            </label>
            <label>
              Type
              <select name="tone" defaultValue={selected === "new" ? "info" : selected.tone}>
                <option value="info">Information</option>
                <option value="warning">Service warning</option>
                <option value="success">Good news</option>
              </select>
            </label>
            <label className="checkbox-label">
              <input
                name="enabled"
                type="checkbox"
                defaultChecked={selected === "new" || selected.enabled}
              />
              <span>Publish announcement</span>
            </label>
            <ConfirmReason />
            <Button disabled={busy}>Save announcement</Button>
          </form>
        )}
      </Dialog>
    </>
  );
}
export function CommissionsPage() {
  const { data } = usePortal();
  const total = data.commissions
    .filter((c) => c.status === "earned")
    .reduce((s, c) => s + Number(c.amount), 0);
  return (
    <>
      <PageHeading
        title="Your network. Your progress."
        description="Commissions calculated on the backend from completed retailer services."
      />
      <div className="stats-grid support-stats">
        <Stat
          label="Earned commission"
          value={money(total)}
          icon={BadgeIndianRupee}
          color="green"
        />
        <Stat label="Commission records" value={data.commissions.length} icon={FileClock} />
        <Stat
          label="Assigned retailers"
          value={data.assignments.length}
          icon={Users}
          color="blue"
        />
      </div>
      <section className="card">
        <div className="card-heading">
          <h2>Commission history</h2>
          <Badge>Accrued · No cash withdrawal</Badge>
        </div>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Reference</th>
                <th>Retailer</th>
                <th>Commission</th>
                <th>Status</th>
                <th>Date</th>
              </tr>
            </thead>
            <tbody>
              {data.commissions.map((c) => (
                <tr key={c.id}>
                  <td className="mono">{shortId(String(c.request_id))}</td>
                  <td>
                    {data.users.find((u) => u.id === c.retailer_id)?.full_name ||
                      "Assigned retailer"}
                  </td>
                  <td className="positive">{money(Number(c.amount))}</td>
                  <td>
                    <Status status={String(c.status)} />
                  </td>
                  <td>{dateTime(c.created_at)}</td>
                </tr>
              ))}
              {!data.commissions.length && (
                <tr>
                  <td colSpan={5}>
                    <div className="empty-state">
                      Completed retailer services will create commission entries here.
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
export function ReportsPage() {
  const { data } = usePortal();
  const successful = data.requests.filter((r) => r.status === "success");
  const revenue = successful.reduce((s, r) => s + r.amount, 0);
  const expenses = successful.reduce((s, r) => s + r.provider_cost, 0);
  return (
    <>
      <PageHeading
        title="See the bigger picture."
        description="Database-backed service activity, revenue and ledger reconciliation."
        action={
          <Button asChild variant="outline">
            <a href="/api/transactions/export" download>
              <Download size={16} />
              Export transactions
            </a>
          </Button>
        }
      />
      <div className="stats-grid support-stats">
        <Stat
          label={data.profile.role === "retailer" ? "Service spending" : "Service revenue"}
          value={money(revenue)}
          icon={Wallet}
        />
        <Stat
          label="Success rate"
          value={`${data.requests.length ? Math.round((successful.length / data.requests.length) * 100) : 0}%`}
          icon={Activity}
          color="green"
        />
        <Stat label="Total requests" value={data.requests.length} icon={FileClock} color="blue" />
      </div>
      <div className="report-grid">
        <UsageChart />
        <section className="card">
          <div className="card-heading">
            <h2>Service breakdown</h2>
          </div>
          <div className="report-service-list">
            {data.services
              .filter((s) => data.requests.some((r) => r.service_id === s.id))
              .map((s) => {
                const rows = successful.filter((r) => r.service_id === s.id);
                return (
                  <div key={s.id}>
                    <span className={`icon-tile small icon-${s.icon}`}>
                      <ServiceIcon icon={s.icon} size={18} />
                    </span>
                    <span>
                      {s.name}
                      <small>{rows.length} completed requests</small>
                    </span>
                    <strong>{money(rows.reduce((sum, r) => sum + r.amount, 0))}</strong>
                  </div>
                );
              })}
          </div>
        </section>
      </div>
      {data.profile.role === "admin" && (
        <section className="card reconciliation-card">
          <div className="card-heading">
            <div>
              <h2>Reconciliation</h2>
              <p>Immutable ledger journals and outstanding wallet liabilities.</p>
            </div>
            <Status status={data.reconciliation.balanced ? "success" : "manual_review"} />
          </div>
          <dl className="details-list">
            <dt>Wallet / account mismatches</dt>
            <dd>{data.reconciliation.walletMismatches}</dd>
            <dt>Payment / ledger mismatches</dt>
            <dd>{data.reconciliation.paymentMismatches}</dd>
            <dt>Unbalanced journals</dt>
            <dd>{data.reconciliation.unbalancedJournals}</dd>
            <dt>Unresolved requests older than 15 minutes</dt>
            <dd>{data.reconciliation.staleRequests}</dd>
            <dt>Global journal total (must be zero)</dt>
            <dd>{money(data.reconciliation.ledgerTotal)}</dd>
            <dt>Outstanding wallet liabilities</dt>
            <dd>{money(data.reconciliation.walletLiability)}</dd>
            <dt>Verified payment credits</dt>
            <dd>{money(data.reconciliation.paymentTotal)}</dd>
            <dt>Provider expenses</dt>
            <dd>{money(expenses)}</dd>
            <dt>Accrued commissions</dt>
            <dd>
              {money(
                data.commissions
                  .filter((c) => c.status === "earned")
                  .reduce((s, c) => s + Number(c.amount), 0),
              )}
            </dd>
          </dl>
        </section>
      )}
    </>
  );
}
export function PaymentsPage() {
  const { data } = usePortal();
  return (
    <>
      <PageHeading
        title="Every payment, clearly recorded."
        description="Review verified recharge orders and their current status."
      />
      <section className="card">
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Order reference</th>
                <th>User</th>
                <th>Provider</th>
                <th>Amount</th>
                <th>Status</th>
                <th>Created</th>
              </tr>
            </thead>
            <tbody>
              {data.payments.map((p) => (
                <tr key={p.id}>
                  <td className="mono">{shortId(p.id)}</td>
                  <td>
                    {data.users.find((u) => u.id === p.user_id)?.full_name || "Account holder"}
                  </td>
                  <td>{p.provider}</td>
                  <td>{money(p.amount)}</td>
                  <td>
                    <Status status={p.status} />
                  </td>
                  <td>{dateTime(p.created_at)}</td>
                </tr>
              ))}
              {!data.payments.length && (
                <tr>
                  <td colSpan={6}>
                    <div className="empty-state">
                      <Wallet size={28} />
                      <h3>No recharge orders yet</h3>
                      <p>Payment orders appear after a user starts a wallet recharge.</p>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
export function AuditPage() {
  const { data } = usePortal();
  const [search, setSearch] = useState("");
  return (
    <>
      <PageHeading
        title="A clear trail of every change."
        description="Administrator identity, reason, affected record and time — all accounted for."
      />
      <section className="card">
        <div className="card-heading">
          <h2>Audit log</h2>
          <div className="table-search">
            <Search size={17} />
            <input
              aria-label="Search audit logs"
              value={search}
              placeholder="Search actions or reasons..."
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Action</th>
                <th>Administrator</th>
                <th>Affected record</th>
                <th>Reason</th>
                <th>Timestamp</th>
              </tr>
            </thead>
            <tbody>
              {data.audits
                .filter((a) =>
                  `${a.action} ${a.reason}`.toLowerCase().includes(search.toLowerCase()),
                )
                .map((a) => (
                  <tr key={a.id}>
                    <td>
                      <Badge tone="purple">{String(a.action)}</Badge>
                    </td>
                    <td>{data.users.find((u) => u.id === a.actor_id)?.full_name || "System"}</td>
                    <td className="mono">{String(a.target_id).slice(0, 16)}</td>
                    <td>{String(a.reason)}</td>
                    <td>{dateTime(a.created_at)}</td>
                  </tr>
                ))}
              {!data.audits.length && (
                <tr>
                  <td colSpan={5}>
                    <div className="empty-state">
                      <FileClock size={28} />
                      <h3>A clean slate.</h3>
                      <p>Management actions will appear here with the reason recorded.</p>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
export function SettingsPage({ security = false }: { security?: boolean }) {
  const { data, mutate, busy } = usePortal();
  const s = data.settings;
  const [logo, setLogo] = useState(String(s.logo_data || ""));
  const [favicon, setFavicon] = useState(String(s.favicon_data || ""));
  if (security)
    return (
      <>
        <PageHeading
          title="Security, built into your workspace."
          description="Review the controls protecting your platform."
        />
        <div className="security-grid">
          {[
            [
              "Server-side role authorization",
              "Roles and active account status are checked for every protected operation.",
            ],
            [
              "Private document access",
              "Authenticated, owner-bound download tokens expire after 60 seconds.",
            ],
            [
              "Atomic wallet operations",
              "Reservations, settlements and credits use locked database transactions.",
            ],
            [
              "Verified payment events",
              "Signatures, order IDs, currencies and amounts are checked on the server.",
            ],
            [
              "Immutable financial records",
              "Ledger updates and deletions are blocked by database triggers.",
            ],
            [
              "Administrator MFA",
              data.mode === "demo"
                ? "Demo accounts use local passwords. Configure Supabase TOTP before live use."
                : "Supabase TOTP is required for administrator access unless explicitly disabled.",
            ],
          ].map(([title, body]) => (
            <section className="card security-card" key={title}>
              <span className="icon-tile green">
                <ShieldCheck size={23} />
              </span>
              <h2>{title}</h2>
              <p>{body}</p>
            </section>
          ))}
        </div>
        <div className="info-box">
          Secrets and MFA enforcement are configured through deployment environment variables. See
          docs/SECURITY.md for deployment requirements.
        </div>
      </>
    );
  return (
    <>
      <PageHeading
        title="Make this workspace yours."
        description="Portal identity, support details, policies and service controls."
      />
      <section className="card settings-card">
        <div className="card-heading">
          <h2>Website settings</h2>
          <Badge tone="purple">SUPER ADMIN</Badge>
        </div>
        <form
          className="padded-form"
          onSubmit={async (e) => {
            const v = formValues(e);
            try {
              await mutate("admin/settings", {
                ...v,
                logo_data: logo,
                favicon_data: favicon,
                minimum_recharge: Math.round(Number(v.minimum_recharge) * 100),
                document_retention_hours: Number(v.document_retention_hours),
                registration_enabled: v.registration_enabled === "on",
                maintenance_mode: v.maintenance_mode === "on",
              });
              toast.success("Website settings saved");
            } catch {}
          }}
        >
          <div className="form-grid">
            <label>
              Portal name
              <input
                name="portal_name"
                defaultValue={String(s.portal_name)}
                required
                maxLength={60}
              />
            </label>
            <label>
              Primary theme color
              <input
                name="primary_color"
                defaultValue={String(s.primary_color)}
                pattern="#[0-9a-fA-F]{6}"
                required
              />
            </label>
            <BrandAsset label="Portal logo" value={logo} onChange={setLogo} />
            <BrandAsset label="Favicon" value={favicon} onChange={setFavicon} />
            <label>
              Support email
              <input
                type="email"
                name="support_email"
                defaultValue={String(s.support_email)}
                required
              />
            </label>
            <label>
              Support mobile
              <input
                name="support_mobile"
                defaultValue={String(s.support_mobile || "")}
                maxLength={20}
              />
            </label>
            <label>
              WhatsApp link
              <input
                name="whatsapp_url"
                type="url"
                defaultValue={String(s.whatsapp_url || "")}
                placeholder="https://wa.me/919999999999"
              />
            </label>
            <label>
              Minimum recharge (INR)
              <input
                type="number"
                min="1"
                max="1000"
                step="0.01"
                name="minimum_recharge"
                defaultValue={Number(s.minimum_recharge) / 100}
                required
              />
            </label>
            <label>
              Document retention (hours)
              <input
                type="number"
                min="1"
                max="168"
                name="document_retention_hours"
                defaultValue={Number(s.document_retention_hours || 24)}
                required
              />
            </label>
            <div className="stack-form">
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  name="registration_enabled"
                  defaultChecked={Boolean(s.registration_enabled)}
                />
                <span>Allow retailer registrations</span>
              </label>
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  name="maintenance_mode"
                  defaultChecked={Boolean(s.maintenance_mode)}
                />
                <span>Portal maintenance mode</span>
              </label>
            </div>
            <label className="span-full">
              Announcement banner
              <textarea
                name="announcement_banner"
                rows={2}
                maxLength={500}
                defaultValue={String(s.announcement_banner)}
              />
            </label>
            <label className="span-full">
              Privacy policy (optional custom text)
              <textarea
                name="privacy_policy"
                rows={3}
                maxLength={20000}
                defaultValue={String(s.privacy_policy || "")}
              />
            </label>
            <label className="span-full">
              Terms of service (optional custom text)
              <textarea
                name="terms"
                rows={3}
                maxLength={20000}
                defaultValue={String(s.terms || "")}
              />
            </label>
            <label className="span-full">
              Refund policy (optional custom text)
              <textarea
                name="refund_policy"
                rows={3}
                maxLength={20000}
                defaultValue={String(s.refund_policy || "")}
              />
            </label>
          </div>
          <ConfirmReason />
          <div className="form-actions">
            <Button disabled={busy}>
              <Save size={16} />
              Confirm settings update
            </Button>
          </div>
        </form>
      </section>
    </>
  );
}

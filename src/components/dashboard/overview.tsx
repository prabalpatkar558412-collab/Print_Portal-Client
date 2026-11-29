"use client";
import Link from "next/link";
import { useState, useEffect } from "react";
import {
  AreaChart,
  Area,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import {
  Wallet,
  ReceiptText,
  CircleCheck,
  CircleX,
  Clock3,
  TrendingUp,
  Plus,
  Sparkles,
  ShieldCheck,
  FileText,
  Megaphone,
  Activity,
  Users,
  Network,
  BadgeIndianRupee,
  Check,
  Headphones,
  ExternalLink,
} from "lucide-react";
import { usePortal } from "@/hooks/use-portal";
import { Button } from "@/components/ui/button";
import { Badge, Status } from "@/components/ui/badge";
import { ServiceIcon } from "./icons";
import type { Service } from "@/types/portal";
import { money, shortId } from "@/lib/utils";
import { TransactionTable } from "@/components/tables/transactions";
export function PageHeading({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {action}
    </div>
  );
}
export function Stat({
  label,
  value,
  icon: Icon,
  color = "purple",
  note,
}: {
  label: string;
  value: string | number;
  icon: typeof Wallet;
  color?: string;
  note?: string;
}) {
  return (
    <article className="stat-card">
      <div className="stat-top">
        <span>{label}</span>
        <span className={`icon-tile ${color}`}>
          <Icon size={20} strokeWidth={1.8} />
        </span>
      </div>
      <strong className="stat-value">{value}</strong>
      <small>{note || "From your account activity"}</small>
    </article>
  );
}
export function UsageChart() {
  const { data } = usePortal();
  const [ready, setReady] = useState(false);
  const [months, setMonths] = useState("6");
  useEffect(() => setReady(true), []);
  const chart = Array.from({ length: Number(months) }, (_, i) => {
    const date = new Date();
    date.setDate(1);
    date.setMonth(date.getMonth() - (Number(months) - 1 - i));
    const key = date.toISOString().slice(0, 7);
    const rows = data.requests.filter((r) => r.created_at.startsWith(key));
    return {
      name: date.toLocaleString("en-IN", { month: "short" }),
      successful: rows.filter((r) => r.status === "success").length,
      total: rows.length,
    };
  });
  return (
    <section className="card usage-card">
      <div className="card-heading">
        <div>
          <h2>Service activity</h2>
          <p>A little perspective on your progress.</p>
        </div>
        <select
          aria-label="Chart time range"
          className="compact-select"
          value={months}
          onChange={(e) => setMonths(e.target.value)}
        >
          <option value="6">Last 6 months</option>
          <option value="3">Last 3 months</option>
        </select>
      </div>
      <div className="chart-legend">
        <span>
          <i className="legend-purple" />
          Successful requests
        </span>
        <strong>
          {data.requests.filter((r) => r.status === "success").length}{" "}
          <small>total requests completed</small>
        </strong>
      </div>
      <div className="usage-chart">
        {ready && (
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <AreaChart data={chart} margin={{ top: 12, right: 12, left: -24, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 5" vertical={false} stroke="var(--border)" />
              <XAxis
                dataKey="name"
                axisLine={false}
                tickLine={false}
                tick={{ fill: "var(--muted)", fontSize: 12 }}
                dy={12}
              />
              <YAxis
                allowDecimals={false}
                axisLine={false}
                tickLine={false}
                tick={{ fill: "var(--muted)", fontSize: 12 }}
              />
              <Tooltip
                contentStyle={{
                  background: "var(--card)",
                  border: "1px solid var(--border)",
                  borderRadius: 10,
                  fontSize: 13,
                }}
              />
              <Area
                isAnimationActive={false}
                type="monotone"
                dataKey="successful"
                name="Successful requests"
                stroke="#7367F0"
                strokeWidth={2.5}
                fill="#7367F0"
                fillOpacity={0.09}
                dot={{ r: 3, fill: "#7367F0", stroke: "var(--card)", strokeWidth: 2 }}
                activeDot={{ r: 5 }}
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </section>
  );
}
export function ServiceCard({ service }: { service: Service }) {
  const { data } = usePortal();
  const unavailable = !service.enabled || service.maintenance;
  const price = data.profile.role === "distributor" ? service.distributor_price : service.price;
  return (
    <article className={`service-card ${unavailable ? "service-offline" : ""}`}>
      <div className="service-card-top">
        <span className={`service-icon icon-${service.icon}`}>
          <ServiceIcon icon={service.icon} size={26} />
        </span>
        <Badge tone={unavailable ? "neutral" : "success"}>
          {service.maintenance ? "Maintenance" : service.enabled ? "Available" : "Coming soon"}
        </Badge>
      </div>
      <h3>{service.name}</h3>
      <p>{service.description}</p>
      <div className="service-card-bottom">
        <div>
          {price > 0 ? (
            <>
              <strong>{money(price)}</strong>
              <small>per request</small>
            </>
          ) : (
            <small>Provider configurable</small>
          )}
        </div>
        <Button asChild variant="outline" size="sm">
          <Link href={`/${data.profile.role}/services/${service.code}`}>Open service</Link>
        </Button>
      </div>
    </article>
  );
}
export function Overview() {
  const { data } = usePortal();
  const role = data.profile.role;
  const base = `/${role}`;
  const success = data.requests.filter((r) => r.status === "success");
  const failed = data.requests.filter((r) => r.status === "failed");
  const pending = data.requests.filter((r) =>
    ["pending", "processing", "manual_review", "reserved"].includes(r.status),
  );
  const spending = success.reduce((n, r) => n + r.amount, 0);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const todayRequests = data.requests.filter(
    (r) =>
      new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(
        new Date(r.created_at),
      ) === today,
  );
  return (
    <>
      <PageHeading
        title={
          role === "admin"
            ? "Your business, at a glance"
            : role === "distributor"
              ? `Welcome back, ${data.profile.full_name.split(" ")[0]}`
              : `Welcome back, ${data.profile.full_name.split(" ")[0]} 👋`
        }
        description={
          role === "retailer"
            ? "A fresh day. More possibilities. Let's get your business moving."
            : "Everything you need to keep your service network moving."
        }
        action={
          <Button asChild variant="outline">
            <Link href={`${base}/reports`}>
              <Activity size={16} />
              {role === "retailer" ? "View transactions" : "View reports"}
            </Link>
          </Button>
        }
      />
      <div className="stats-grid">
        {role === "admin" ? (
          <>
            <Stat
              label="Total retailers"
              value={data.users.filter((u) => u.role === "retailer").length}
              icon={Users}
              note={`${data.users.filter((u) => u.role === "retailer" && u.status === "active").length} active retailers`}
            />
            <Stat
              label="Distributors"
              value={data.users.filter((u) => u.role === "distributor").length}
              icon={Network}
              color="blue"
              note="Your distribution network"
            />
            <Stat
              label="Today's revenue"
              value={money(
                todayRequests
                  .filter((r) => r.status === "success")
                  .reduce((s, r) => s + r.amount, 0),
              )}
              icon={TrendingUp}
              color="green"
              note="Successful service charges"
            />
            <Stat
              label="Wallet liabilities"
              value={money(data.reconciliation.walletLiability)}
              icon={Wallet}
              color="orange"
              note="Available + reserved credits"
            />
            <Stat
              label="Successful requests"
              value={success.length}
              icon={CircleCheck}
              color="green"
            />
            <Stat label="Pending requests" value={pending.length} icon={Clock3} color="orange" />
          </>
        ) : (
          <>
            <Stat
              label="Available balance"
              value={money(data.wallet.available)}
              icon={Wallet}
              note="Ready for your next service"
            />
            <Stat
              label={role === "distributor" ? "Assigned retailers" : "Today's transactions"}
              value={role === "distributor" ? data.assignments.length : todayRequests.length}
              icon={role === "distributor" ? Users : ReceiptText}
              color="blue"
              note={
                role === "distributor"
                  ? "In your distribution network"
                  : "A productive day starts here"
              }
            />
            <Stat
              label="Successful"
              value={success.length}
              icon={CircleCheck}
              color="green"
              note="Requests completed"
            />
            <Stat
              label="Failed"
              value={failed.length}
              icon={CircleX}
              color="red"
              note="Confirmed failures released"
            />
            <Stat
              label={role === "distributor" ? "Commission earned" : "Total spending"}
              value={money(
                role === "distributor"
                  ? data.commissions
                      .filter((c) => c.status === "earned")
                      .reduce((s, c) => s + Number(c.amount), 0)
                  : spending,
              )}
              icon={TrendingUp}
              color="purple"
              note={
                role === "distributor" ? "Across your assigned retailers" : "On completed services"
              }
            />
            <Stat
              label="Pending requests"
              value={pending.length}
              icon={Clock3}
              color="orange"
              note="We'll keep you updated"
            />
          </>
        )}
      </div>
      <div className="dashboard-columns">
        <div className="dashboard-primary">
          {role === "retailer" ? (
            <section className="services-section">
              <div className="section-heading">
                <div>
                  <span className="eyebrow">MADE FOR YOUR EVERYDAY</span>
                  <h2>What can we help with?</h2>
                  <p>Your essential services, all in one place.</p>
                </div>
                <Link className="text-link" href={`${base}/services`}>
                  View all services <GridIcon />
                </Link>
              </div>
              <div className="service-grid">
                {data.services.slice(0, 6).map((s) => (
                  <ServiceCard service={s} key={s.id} />
                ))}
              </div>
            </section>
          ) : (
            <UsageChart />
          )}
          <section className="card recent-transactions">
            <div className="card-heading">
              <div>
                <h2>Recent transactions</h2>
                <p>Every request, accounted for.</p>
              </div>
              <Link className="text-link" href={`${base}/transactions`}>
                View all
              </Link>
            </div>
            <TransactionTable compact limit={10} />
          </section>
          {role === "retailer" && <UsageChart />}
          {role === "admin" && (
            <div className="stats-grid secondary-stats">
              <Stat
                label="Monthly revenue"
                value={money(
                  success
                    .filter((r) => r.created_at.startsWith(new Date().toISOString().slice(0, 7)))
                    .reduce((s, r) => s + r.amount, 0),
                )}
                icon={TrendingUp}
              />
              <Stat
                label="Provider expenses"
                value={money(success.reduce((s, r) => s + r.provider_cost, 0))}
                icon={ReceiptText}
                color="blue"
              />
              <Stat
                label="Gross service profit"
                value={money(
                  success.reduce((s, r) => s + r.amount - r.provider_cost - r.commission, 0),
                )}
                icon={BadgeIndianRupee}
                color="green"
              />
              <Stat
                label="Total wallet credits"
                value={money(data.reconciliation.paymentTotal)}
                icon={Wallet}
              />
              <Stat
                label="Total commissions"
                value={money(
                  data.commissions
                    .filter((c) => c.status === "earned")
                    .reduce((s, r) => s + Number(r.amount), 0),
                )}
                icon={BadgeIndianRupee}
              />
              <Stat label="Failed requests" value={failed.length} icon={CircleX} color="red" />
            </div>
          )}
        </div>
        <aside className="dashboard-aside">
          <section className="wallet-card">
            <div className="wallet-card-label">
              <span>
                <Wallet size={18} />
                YOUR WALLET
              </span>
              <ShieldCheck size={19} />
            </div>
            <p>Available balance</p>
            <strong>{money(data.wallet.available)}</strong>
            <div className="wallet-card-reserved">
              Reserved for pending requests <span>{money(data.wallet.reserved)}</span>
            </div>
            <Button asChild className="wallet-add">
              <Link href={`${base}/wallet/add`}>
                <Plus size={17} />
                Add balance
              </Link>
            </Button>
            <small>
              <ShieldCheck size={12} />
              {data.mode === "demo"
                ? "Sandbox credits · No real money"
                : "Secure closed-loop service credits"}
            </small>
            <span className="wallet-decoration" />
          </section>
          <section className="card service-health">
            <div className="card-heading">
              <h2>Service status</h2>
              <span className="icon-tile green small">
                <Activity size={16} />
              </span>
            </div>
            <div className="health-summary">
              <span className="health-check">
                <Check size={22} />
              </span>
              <div>
                <strong>
                  {data.services.filter((s) => s.enabled && !s.maintenance).length} services
                  operational
                </strong>
                <p>You&apos;re ready to serve customers.</p>
              </div>
            </div>
            {data.services.slice(0, 4).map((s) => (
              <div className="health-row" key={s.id}>
                <span>{s.name}</span>
                <span className={s.enabled && !s.maintenance ? "health-online" : "health-offline"}>
                  <i />
                  {s.enabled && !s.maintenance ? "Operational" : "Unavailable"}
                </span>
              </div>
            ))}
            <Link className="text-link" href={`${base}/services`}>
              See all service availability <ExternalLink size={13} />
            </Link>
          </section>
          <section className="card announcements-card">
            <div className="card-heading">
              <h2>Notice board</h2>
              <Megaphone size={18} />
            </div>
            {data.announcements.slice(0, 2).map((a) => (
              <article key={a.id}>
                <Badge tone="purple">PORTAL UPDATE</Badge>
                <h3>{a.title}</h3>
                <p>{a.body}</p>
                <small>
                  {new Intl.DateTimeFormat("en-IN", {
                    day: "numeric",
                    month: "short",
                    timeZone: "Asia/Kolkata",
                  }).format(new Date(a.created_at))}
                </small>
              </article>
            ))}
            <Link href={`${base}/announcements`} className="text-link">
              All announcements
            </Link>
          </section>
          <section className="support-promo">
            <div className="support-promo-icon">
              <Headphones size={28} />
            </div>
            <h3>We&apos;ve got your back.</h3>
            <p>
              A question or a little hiccup?
              <br />
              Our support team is here to help.
            </p>
            <Button asChild variant="outline">
              <Link href={`${base}/support`}>Get support</Link>
            </Button>
            <small>
              {data.tickets.filter((t) => t.status === "open").length} open support tickets
            </small>
          </section>
          <section className="card compact-tickets">
            <h2>Recent support</h2>
            {data.tickets.slice(0, 2).map((t) => (
              <Link href={`${base}/tickets`} key={t.id}>
                <FileText size={17} />
                <div>
                  <strong>{t.subject}</strong>
                  <small>{shortId(t.id)}</small>
                </div>
                <Status status={t.status} />
              </Link>
            ))}
          </section>
        </aside>
      </div>
    </>
  );
}
function GridIcon() {
  return (
    <span className="view-grid-icon">
      <Sparkles size={14} />
    </span>
  );
}

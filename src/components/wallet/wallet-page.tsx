"use client";
import { useState } from "react";
import {
  Wallet,
  Plus,
  ShieldCheck,
  CreditCard,
  Clock3,
  LoaderCircle,
  ReceiptText,
  CircleCheck,
  History,
} from "lucide-react";
import { toast } from "sonner";
import { usePortal } from "@/hooks/use-portal";
import { PageHeading, Stat } from "@/components/dashboard/overview";
import { Button } from "@/components/ui/button";
import { Badge, Status } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/dialog";
import { money, dateTime, shortId } from "@/lib/utils";
import type { PaymentOrder } from "@/types/portal";
type Checkout = {
  mode: string;
  key?: string;
  order_id?: string;
  amount?: number;
  currency?: string;
  payment_session_id?: string;
};
declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open(): void };
    Cashfree?: (options: { mode: string }) => {
      checkout(options: { paymentSessionId: string; redirectTarget: string }): Promise<unknown>;
    };
  }
}
async function loadScript(src: string) {
  if (document.querySelector(`script[src="${src}"]`)) return;
  await new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Payment checkout could not be loaded"));
    document.head.appendChild(script);
  });
}
export function WalletPage({ tab = "overview" }: { tab?: string }) {
  const { data, mutate, busy } = usePortal();
  const [amount, setAmount] = useState("500");
  const [provider, setProvider] = useState(data.mode === "demo" ? "mock" : "razorpay");
  const [pending, setPending] = useState<PaymentOrder | null>(null);
  const [activeTab, setActiveTab] = useState(tab === "history" ? "ledger" : "payments");
  const [search, setSearch] = useState("");
  async function createOrder(e: React.FormEvent) {
    e.preventDefault();
    const paise = Math.round(Number(amount) * 100);
    if (!Number.isFinite(paise) || paise < Number(data.settings.minimum_recharge || 10000)) {
      toast.error(`Minimum recharge is ${money(Number(data.settings.minimum_recharge || 10000))}`);
      return;
    }
    try {
      const result = await mutate<{ order: PaymentOrder; checkout: Checkout }>(
        "payments",
        { amount: paise, provider },
        crypto.randomUUID(),
      );
      if (result.checkout.mode === "mock") setPending(result.order);
      else if (result.checkout.mode === "razorpay") {
        await loadScript("https://checkout.razorpay.com/v1/checkout.js");
        const payment = new window.Razorpay!({
          ...result.checkout,
          name: "AS TECHNOLOGY",
          description: "Closed-loop service credits",
          handler: async (response: {
            razorpay_payment_id: string;
            razorpay_signature: string;
          }) => {
            try {
              await mutate("payments/verify", {
                order_id: result.order.id,
                payment_id: response.razorpay_payment_id,
                signature: response.razorpay_signature,
              });
              toast.success("Wallet credited after payment verification");
            } catch {}
          },
          theme: { color: "#7367F0" },
        });
        payment.open();
      } else if (result.checkout.mode === "cashfree") {
        await loadScript("https://sdk.cashfree.com/js/v3/cashfree.js");
        await window.Cashfree!({ mode: "sandbox" }).checkout({
          paymentSessionId: result.checkout.payment_session_id!,
          redirectTarget: "_self",
        });
      } else toast.info("This order already exists. Check its payment status below.");
    } catch {}
  }
  async function complete() {
    if (!pending) return;
    try {
      await mutate("payments/verify", { order_id: pending.id, confirm: true });
      toast.success(`${money(pending.amount)} in demo credits added to your wallet`);
      setPending(null);
    } catch {}
  }
  const payments = data.payments.filter(
    (p) => p.user_id === data.profile.id && `${p.id} ${p.status}`.includes(search.toLowerCase()),
  );
  const ledger = data.ledger.filter(
    (l) =>
      l.user_id === data.profile.id && `${l.kind} ${l.reference}`.includes(search.toLowerCase()),
  );
  return (
    <>
      <PageHeading
        title={
          tab === "add"
            ? "A little balance. A lot of possibilities."
            : "Your wallet, in good hands."
        }
        description="Manage your service credits and keep your business moving."
      />
      <div className="wallet-page-grid">
        <div>
          <div className="stats-grid wallet-stats">
            <Stat
              label="Available balance"
              value={money(data.wallet.available)}
              icon={Wallet}
              note="Ready to use across enabled services"
            />
            <Stat
              label="Reserved balance"
              value={money(data.wallet.reserved)}
              icon={Clock3}
              color="orange"
              note="Held until a provider outcome is confirmed"
            />
            <Stat
              label="Total recharges"
              value={money(
                data.payments
                  .filter((p) => p.user_id === data.profile.id && p.status === "paid")
                  .reduce((s, p) => s + p.amount, 0),
              )}
              icon={CreditCard}
              color="green"
              note="Verified payments only"
            />
          </div>
          <section className="card wallet-history">
            <div className="card-heading">
              <div>
                <h2>Every rupee, accounted for.</h2>
                <p>Your complete wallet activity.</p>
              </div>
              <History size={20} />
            </div>
            <div className="wallet-table-toolbar">
              <div className="tabs">
                <button
                  className={activeTab === "payments" ? "selected" : ""}
                  onClick={() => setActiveTab("payments")}
                >
                  Payment history
                </button>
                <button
                  className={activeTab === "ledger" ? "selected" : ""}
                  onClick={() => setActiveTab("ledger")}
                >
                  Wallet ledger
                </button>
              </div>
              <input
                aria-label="Search wallet history"
                placeholder="Search history..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Reference</th>
                    <th>{activeTab === "ledger" ? "Entry" : "Provider"}</th>
                    <th>Amount</th>
                    <th>{activeTab === "ledger" ? "Account" : "Status"}</th>
                    <th>Date & time</th>
                    {activeTab === "payments" && <th>Action</th>}
                  </tr>
                </thead>
                <tbody>
                  {activeTab === "payments"
                    ? payments.map((p) => (
                        <tr key={p.id}>
                          <td className="mono">{shortId(p.id)}</td>
                          <td className="capitalize">{p.provider}</td>
                          <td className="amount-cell">{money(p.amount)}</td>
                          <td>
                            <Status status={p.status} />
                          </td>
                          <td>{dateTime(p.created_at)}</td>
                          <td>
                            {p.status === "created" && p.provider === "mock" && (
                              <Button size="sm" variant="outline" onClick={() => setPending(p)}>
                                Complete demo
                              </Button>
                            )}
                          </td>
                        </tr>
                      ))
                    : ledger.map((l) => (
                        <tr key={l.id}>
                          <td className="mono">{shortId(String(l.journal_id))}</td>
                          <td className="capitalize">{String(l.kind).replaceAll("_", " ")}</td>
                          <td className={`amount-cell ${Number(l.amount) > 0 ? "positive" : ""}`}>
                            {Number(l.amount) > 0 ? "+" : ""}
                            {money(Number(l.amount))}
                          </td>
                          <td>{String(l.account_kind || String(l.account_id).split(":").pop())}</td>
                          <td>{dateTime(l.created_at)}</td>
                        </tr>
                      ))}
                  {(activeTab === "payments" ? payments : ledger).length === 0 && (
                    <tr>
                      <td colSpan={6}>
                        <div className="empty-state">
                          <ReceiptText size={28} />
                          <h3>No activity to show</h3>
                          <p>Your verified payments and service entries will appear here.</p>
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <p className="table-footnote">
              <ShieldCheck size={14} />
              Ledger entries are immutable. All amounts are stored in integer paise.
            </p>
          </section>
        </div>
        <aside>
          <section className="card recharge-card">
            <div className="card-heading">
              <span className="icon-tile purple">
                <Plus size={23} />
              </span>
              <Badge tone="purple">{data.mode === "demo" ? "SANDBOX" : "PAYMENT TEST MODE"}</Badge>
            </div>
            <h2>Add a little momentum.</h2>
            <p>Recharge your wallet in a few simple steps.</p>
            <form onSubmit={createOrder}>
              <div>
                <span>Select an amount</span>
                <div className="quick-amounts" role="group" aria-label="Quick recharge amounts">
                  {[100, 200, 500, 1000, 2000].map((n) => (
                    <button
                      key={n}
                      type="button"
                      className={Number(amount) === n ? "selected" : ""}
                      onClick={() => setAmount(String(n))}
                    >
                      ₹{n.toLocaleString("en-IN")}
                    </button>
                  ))}
                </div>
              </div>
              <label>
                Custom amount (INR)
                <div className="currency-input">
                  <span>₹</span>
                  <input
                    aria-label="Recharge amount"
                    type="number"
                    min={Number(data.settings.minimum_recharge || 10000) / 100}
                    max="10000"
                    step="0.01"
                    required
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                  />
                </div>
                <small className="field-help">
                  Minimum {money(Number(data.settings.minimum_recharge || 10000))} · Maximum ₹10,000
                </small>
              </label>
              <label>
                Payment method
                <select
                  aria-label="Payment provider"
                  value={provider}
                  onChange={(e) => setProvider(e.target.value)}
                >
                  {data.mode === "demo" && (
                    <option value="mock">Demo payment — no real money</option>
                  )}
                  <option value="razorpay">Razorpay test checkout</option>
                  <option value="cashfree">Cashfree sandbox checkout</option>
                </select>
              </label>
              <div className="recharge-total">
                <span>Wallet credit</span>
                <strong>{money(Math.round((Number(amount) || 0) * 100))}</strong>
              </div>
              <Button className="full-width" disabled={busy} type="submit">
                {busy ? <LoaderCircle className="spin" size={17} /> : <Plus size={17} />}Add balance
              </Button>
              <p className="secure-note">
                <ShieldCheck size={14} />
                {data.mode === "demo"
                  ? "Synthetic credits. No payment is collected."
                  : "Credits post only after server verification."}
              </p>
            </form>
          </section>
          <div className="wallet-policy">
            <ShieldCheck size={22} />
            <div>
              <strong>Made for your services</strong>
              <p>
                Wallet credits can be used only on this portal. Cash withdrawals and unrestricted
                transfers are unavailable.
              </p>
            </div>
          </div>
        </aside>
      </div>
      <Dialog
        open={Boolean(pending)}
        onOpenChange={(open) => {
          if (!open) setPending(null);
        }}
        title="Complete sandbox payment"
        description="This is a synthetic payment. No bank or card is charged."
      >
        <div className="sandbox-payment">
          <span className="icon-tile purple">
            <CreditCard size={30} />
          </span>
          <p>Demo wallet recharge</p>
          <strong>{money(pending?.amount || 0)}</strong>
          <Badge tone="purple">NO REAL MONEY</Badge>
          <p>Confirming will create a verified demo event and credit your wallet exactly once.</p>
          <Button onClick={complete} disabled={busy}>
            {busy ? <LoaderCircle className="spin" size={17} /> : <CircleCheck size={17} />}Confirm
            demo payment
          </Button>
          <Button variant="ghost" onClick={() => setPending(null)}>
            Cancel for now
          </Button>
        </div>
      </Dialog>
    </>
  );
}

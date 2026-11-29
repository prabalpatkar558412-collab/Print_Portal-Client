"use client";
import { useState } from "react";
import {
  Download,
  Search,
  SlidersHorizontal,
  FileText,
  ChevronLeft,
  ChevronRight,
  Eye,
  RefreshCcw,
} from "lucide-react";
import { usePortal, api } from "@/hooks/use-portal";
import { Button } from "@/components/ui/button";
import { Status, Badge } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/dialog";
import { ServiceIcon } from "@/components/dashboard/icons";
import type { ServiceRequest } from "@/types/portal";
import { money, dateTime, shortId } from "@/lib/utils";
import { toast } from "sonner";
export async function downloadDocument(requestId: string) {
  try {
    const result = await api<{ url: string }>(`documents/link?request_id=${requestId}`);
    const a = document.createElement("a");
    a.href = result.url;
    a.download = "";
    document.body.appendChild(a);
    a.click();
    a.remove();
  } catch (e) {
    toast.error(e instanceof Error ? e.message : "Download could not be prepared");
  }
}
export function TransactionTable({
  compact = false,
  limit = 10,
  serviceId,
  failedOnly = false,
}: {
  compact?: boolean;
  limit?: number;
  serviceId?: string;
  failedOnly?: boolean;
}) {
  const { data, mutate, busy } = usePortal();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState(failedOnly ? "failed" : "all");
  const [filterService, setFilterService] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<ServiceRequest | null>(null);
  const [confirm, setConfirm] = useState<"refund" | "success" | "failed" | null>(null);
  const [reason, setReason] = useState("");
  let rows = data.requests.filter(
    (r) => (!serviceId || r.service_id === serviceId) && (!failedOnly || r.status === "failed"),
  );
  if (search)
    rows = rows.filter((r) =>
      `${r.id} ${shortId(r.id)} ${r.masked_reference} ${r.service_name}`
        .toLowerCase()
        .includes(search.toLowerCase()),
    );
  if (status !== "all") rows = rows.filter((r) => r.status === status);
  if (filterService !== "all") rows = rows.filter((r) => r.service_id === filterService);
  if (from) rows = rows.filter((r) => r.created_at >= from);
  if (to) rows = rows.filter((r) => r.created_at.slice(0, 10) <= to);
  const pages = Math.max(1, Math.ceil(rows.length / limit));
  const safePage = Math.min(page, pages - 1);
  const visible = compact
    ? rows.slice(0, limit)
    : rows.slice(safePage * limit, (safePage + 1) * limit);
  function exportCsv() {
    const params = new URLSearchParams({
      status,
      service: serviceId || filterService,
      from,
      to,
      search,
    });
    window.location.assign(
      new URL(`/api/transactions/export?${params}`, window.location.origin).href,
    );
  }
  async function management() {
    if (!selected || !confirm) return;
    try {
      await mutate(`admin/${confirm === "refund" ? "refund" : "resolve"}`, {
        id: selected.id,
        reason,
        status: confirm,
      });
      toast.success(confirm === "refund" ? "Service charge refunded" : "Demo request resolved");
      setConfirm(null);
      setSelected(null);
      setReason("");
    } catch {}
  }
  return (
    <>
      {!compact && (
        <div className="table-toolbar">
          <div className="table-search">
            <Search size={17} />
            <input
              aria-label="Search transactions"
              placeholder="Search by ID, service or reference..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(0);
              }}
            />
          </div>
          <div className="table-filter-row">
            <select
              aria-label="Filter by status"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(0);
              }}
            >
              <option value="all">All statuses</option>
              {[
                "created",
                "reserved",
                "processing",
                "pending",
                "success",
                "failed",
                "refunded",
                "cancelled",
                "manual_review",
              ].map((s) => (
                <option key={s} value={s}>
                  {s.replaceAll("_", " ")}
                </option>
              ))}
            </select>
            {!serviceId && (
              <select
                aria-label="Filter by service"
                value={filterService}
                onChange={(e) => {
                  setFilterService(e.target.value);
                  setPage(0);
                }}
              >
                <option value="all">All services</option>
                {data.services.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            )}
            <input
              type="date"
              aria-label="From date"
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                setPage(0);
              }}
            />
            <input
              type="date"
              aria-label="To date"
              value={to}
              min={from}
              onChange={(e) => {
                setTo(e.target.value);
                setPage(0);
              }}
            />
            <Button variant="outline" onClick={exportCsv}>
              <Download size={15} />
              Export CSV
            </Button>
          </div>
        </div>
      )}
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th>Request ID / Service</th>
              <th>{serviceId ? "Registration reference" : "Reference"}</th>
              <th>Amount</th>
              <th>Status</th>
              <th>Date & time</th>
              <th className="align-right">Action</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((r) => (
              <tr key={r.id}>
                <td>
                  <div className="table-service">
                    <span
                      className={`icon-tile small icon-${data.services.find((s) => s.id === r.service_id)?.icon || "car"}`}
                    >
                      <ServiceIcon
                        icon={data.services.find((s) => s.id === r.service_id)?.icon || "car"}
                        size={18}
                      />
                    </span>
                    <div>
                      <strong>{r.service_name}</strong>
                      <button className="table-id" onClick={() => setSelected(r)}>
                        {shortId(r.id)}
                      </button>
                    </div>
                  </div>
                </td>
                <td className="mono masked">{r.masked_reference}</td>
                <td className="amount-cell">{money(r.amount)}</td>
                <td>
                  <Status status={r.status} />
                </td>
                <td>
                  <div className="table-date">
                    {new Intl.DateTimeFormat("en-IN", {
                      day: "2-digit",
                      month: "short",
                      year: "numeric",
                      timeZone: "Asia/Kolkata",
                    }).format(new Date(r.created_at))}
                    <small>
                      {new Intl.DateTimeFormat("en-IN", {
                        hour: "2-digit",
                        minute: "2-digit",
                        timeZone: "Asia/Kolkata",
                      }).format(new Date(r.created_at))}
                    </small>
                  </div>
                </td>
                <td className="align-right">
                  <div className="row-actions">
                    {r.status === "success" && (
                      <button
                        className="icon-button download-button"
                        aria-label={`Download ${shortId(r.id)}`}
                        onClick={() => downloadDocument(r.id)}
                      >
                        <Download size={17} />
                      </button>
                    )}
                    <button
                      className="icon-button"
                      aria-label={`Details ${shortId(r.id)}`}
                      onClick={() => setSelected(r)}
                    >
                      <Eye size={17} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {visible.length === 0 && (
              <tr>
                <td colSpan={6}>
                  <div className="empty-state">
                    <FileText size={28} />
                    <strong>No transactions here yet</strong>
                    <p>Your service requests will appear here.</p>
                  </div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {!compact && (
        <div className="table-pagination">
          <span>
            Showing {rows.length ? safePage * limit + 1 : 0}–
            {Math.min((safePage + 1) * limit, rows.length)} of {rows.length} transactions
          </span>
          <div>
            <button
              className="icon-button"
              aria-label="Previous page"
              disabled={safePage === 0}
              onClick={() => setPage((p) => p - 1)}
            >
              <ChevronLeft size={17} />
            </button>
            <span className="page-number">{safePage + 1}</span>
            <button
              className="icon-button"
              aria-label="Next page"
              disabled={safePage >= pages - 1}
              onClick={() => setPage((p) => p + 1)}
            >
              <ChevronRight size={17} />
            </button>
          </div>
        </div>
      )}
      <Dialog
        open={Boolean(selected)}
        onOpenChange={(open) => {
          if (!open) {
            setSelected(null);
            setConfirm(null);
          }
        }}
        title="Transaction details"
        description="Service charge, provider status and request information."
      >
        {selected && (
          <>
            <div className="detail-summary">
              <span className="icon-tile purple">
                <ReceiptIcon />
              </span>
              <div>
                <h3>{selected.service_name}</h3>
                <p className="mono">{shortId(selected.id)}</p>
              </div>
              <Status status={selected.status} />
            </div>
            <dl className="details-list">
              <dt>Full request ID</dt>
              <dd className="mono break-word">{selected.id}</dd>
              <dt>Masked reference</dt>
              <dd>{selected.masked_reference}</dd>
              <dt>Service charge</dt>
              <dd>{money(selected.amount)}</dd>
              <dt>Provider reference</dt>
              <dd className="mono break-word">
                {selected.provider_reference || "Awaiting provider"}
              </dd>
              <dt>Created</dt>
              <dd>{dateTime(selected.created_at)}</dd>
              <dt>Last updated</dt>
              <dd>{dateTime(selected.updated_at)}</dd>
              <dt>Environment</dt>
              <dd>
                {selected.demo ? (
                  <Badge tone="purple">Synthetic demo</Badge>
                ) : (
                  "Authorized provider"
                )}
              </dd>
            </dl>
            {["pending", "manual_review", "processing"].includes(selected.status) && (
              <div className="info-box">
                The outcome is not yet confirmed. Your service charge remains reserved until
                reconciliation.
              </div>
            )}
            {selected.status === "failed" && (
              <div className="info-box">
                The request failed and the reserved amount was released automatically.
              </div>
            )}
            {selected.status === "success" && (
              <Button onClick={() => downloadDocument(selected.id)}>
                <Download size={16} />
                Download permitted PDF
              </Button>
            )}
            {data.profile.role === "admin" && (
              <div className="admin-transaction-actions">
                {selected.status === "success" && (
                  <Button variant="outline" onClick={() => setConfirm("refund")}>
                    <RefreshCcw size={15} />
                    Refund charge
                  </Button>
                )}
                {selected.demo &&
                  ["pending", "manual_review", "processing"].includes(selected.status) && (
                    <>
                      <Button variant="outline" onClick={() => setConfirm("success")}>
                        Confirm demo success
                      </Button>
                      <Button variant="outline" onClick={() => setConfirm("failed")}>
                        Confirm demo failure
                      </Button>
                    </>
                  )}
                {confirm && (
                  <div className="confirmation-box">
                    <strong>
                      Confirm {confirm === "refund" ? "refund" : `${confirm} outcome`}
                    </strong>
                    <p>
                      This action updates the financial ledger and is recorded in the audit log.
                    </p>
                    <label>
                      Reason
                      <textarea
                        minLength={5}
                        required
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        placeholder="Explain why this action is required"
                      />
                    </label>
                    <Button disabled={busy || reason.trim().length < 5} onClick={management}>
                      Confirm {confirm}
                    </Button>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </Dialog>
    </>
  );
}
function ReceiptIcon() {
  return <SlidersHorizontal size={22} />;
}

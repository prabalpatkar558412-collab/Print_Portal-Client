"use client";
import { useState } from "react";
import {
  Headphones,
  Plus,
  Search,
  Send,
  MessageCircle,
  Paperclip,
  Ticket,
  Mail,
  Phone,
  ExternalLink,
} from "lucide-react";
import { toast } from "sonner";
import { usePortal, api } from "@/hooks/use-portal";
import { PageHeading, Stat } from "./overview";
import { Button } from "@/components/ui/button";
import { Status } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/dialog";
import { dateTime, shortId } from "@/lib/utils";
import type { Ticket as TicketRow } from "@/types/portal";
export function SupportPage() {
  const { data, mutate, refresh, busy } = usePortal();
  const [create, setCreate] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [reply, setReply] = useState("");
  const [status, setStatus] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const selected = data.tickets.find((t) => t.id === selectedId);
  const tickets = data.tickets.filter((t) =>
    `${t.subject} ${t.status} ${shortId(t.id)}`.toLowerCase().includes(search.toLowerCase()),
  );
  async function upload(ticketId: string, attachment: File) {
    if (
      attachment.size > 2000000 ||
      !["application/pdf", "image/png", "image/jpeg"].includes(attachment.type)
    )
      throw new Error("Use a PNG, JPEG or PDF under 2 MB");
    const bytes = new Uint8Array(await attachment.arrayBuffer());
    let binary = "";
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    await api("support/upload", {
      ticket_id: ticketId,
      mime_type: attachment.type,
      content: btoa(binary),
    });
  }
  return (
    <>
      <PageHeading
        title="A helping hand, when you need it."
        description="Track your questions, share a little context, and we'll take it from there."
        action={
          <Button onClick={() => setCreate(true)}>
            <Plus size={17} />
            Create ticket
          </Button>
        }
      />
      <div className="stats-grid support-stats">
        <Stat
          label="Open tickets"
          value={data.tickets.filter((t) => t.status === "open").length}
          icon={Ticket}
        />
        <Stat
          label="In progress"
          value={data.tickets.filter((t) => t.status === "in_progress").length}
          icon={MessageCircle}
          color="orange"
        />
        <Stat
          label="Resolved"
          value={data.tickets.filter((t) => ["resolved", "closed"].includes(t.status)).length}
          icon={Headphones}
          color="green"
        />
      </div>
      <div className="support-layout">
        <section className="card">
          <div className="card-heading">
            <div>
              <h2>Your conversations</h2>
              <p>A clear view of every support request.</p>
            </div>
            <div className="table-search">
              <Search size={17} />
              <input
                aria-label="Search support tickets"
                placeholder="Search tickets..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Ticket</th>
                  <th>Category</th>
                  <th>Status</th>
                  <th>Created</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {tickets.map((t) => (
                  <tr key={t.id}>
                    <td>
                      <strong>{t.subject}</strong>
                      <small className="table-subtext mono">{shortId(t.id)}</small>
                    </td>
                    <td>{t.category}</td>
                    <td>
                      <Status status={t.status} />
                    </td>
                    <td>{dateTime(t.created_at)}</td>
                    <td>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setSelectedId(t.id);
                          setStatus(t.status);
                        }}
                      >
                        Open ticket
                      </Button>
                    </td>
                  </tr>
                ))}
                {!tickets.length && (
                  <tr>
                    <td colSpan={5}>
                      <div className="empty-state">
                        <Headphones size={30} />
                        <h3>How can we help?</h3>
                        <p>Create a ticket to start a conversation.</p>
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
        <aside className="card support-contact">
          <span className="icon-tile purple">
            <Headphones size={27} />
          </span>
          <h2>Let&apos;s sort it out.</h2>
          <p>
            Include a transaction reference so we can help you faster. Please keep passwords, OTPs
            and identity documents out of messages.
          </p>
          <a href={`mailto:${String(data.settings.support_email)}`}>
            <Mail size={17} />
            {String(data.settings.support_email)}
          </a>
          {Boolean(data.settings.support_mobile) && (
            <a href={`tel:${String(data.settings.support_mobile)}`}>
              <Phone size={17} />
              {String(data.settings.support_mobile)}
            </a>
          )}
          {Boolean(data.settings.whatsapp_url) && (
            <a href={String(data.settings.whatsapp_url)} target="_blank" rel="noreferrer">
              <ExternalLink size={17} />
              WhatsApp support
            </a>
          )}
          <small>
            {data.mode === "demo"
              ? "Demo conversations are saved locally. No messages are sent to a real support team."
              : "Your messages are private to you and portal support."}
          </small>
        </aside>
      </div>
      <Dialog
        open={create}
        onOpenChange={setCreate}
        title="Let's get you some help"
        description="Share the details. Please avoid personal identifiers and sensitive documents."
        wide
      >
        <form
          className="stack-form"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            try {
              const ticket = await mutate<TicketRow>("support/tickets", {
                subject: form.get("subject"),
                category: form.get("category"),
                description: form.get("description"),
                transaction_id: form.get("transaction_id") || null,
              });
              if (file) {
                try {
                  await upload(ticket.id, file);
                } catch (err) {
                  toast.error(
                    `Ticket created. ${err instanceof Error ? err.message : "Attachment could not be uploaded"}`,
                  );
                }
              }
              await refresh();
              setCreate(false);
              setFile(null);
              toast.success("Your support ticket has been created");
            } catch {}
          }}
        >
          <div className="form-grid">
            <label className="span-full">
              Subject
              <input
                name="subject"
                required
                minLength={5}
                maxLength={150}
                placeholder="A short description of the issue"
              />
            </label>
            <label>
              Category
              <select name="category">
                {["General", "Payment", "Service", "Account", "Technical"].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <label>
              Transaction reference (optional)
              <select name="transaction_id" defaultValue="">
                <option value="">No linked transaction</option>
                {data.requests
                  .filter((r) => r.user_id === data.profile.id)
                  .slice(0, 100)
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {shortId(r.id)} · {r.service_name}
                    </option>
                  ))}
              </select>
            </label>
            <label className="span-full">
              How can we help?
              <textarea
                name="description"
                required
                minLength={10}
                maxLength={4000}
                rows={4}
                placeholder="Tell us what happened and what you expected..."
              />
            </label>
            <label className="span-full">
              Attachment (optional)
              <input
                aria-label="Ticket attachment"
                type="file"
                accept=".png,.jpg,.jpeg,.pdf"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
              />
              <small className="field-help">
                PNG, JPEG or PDF · Maximum 2 MB · Private · Retained for 24 hours
              </small>
            </label>
          </div>
          <div className="dialog-actions">
            <Button type="button" variant="outline" onClick={() => setCreate(false)}>
              Cancel
            </Button>
            <Button disabled={busy}>
              <Send size={16} />
              Create ticket
            </Button>
          </div>
        </form>
      </Dialog>
      <Dialog
        open={Boolean(selected)}
        onOpenChange={(open) => {
          if (!open) setSelectedId(null);
        }}
        title={selected?.subject || "Support ticket"}
        description={
          selected ? `${shortId(selected.id)} · ${selected.category}` : "Ticket conversation"
        }
        wide
      >
        {selected && (
          <>
            <div className="ticket-initial">
              <Status status={selected.status} />
              <p>{selected.description}</p>
              <small>{dateTime(selected.created_at)}</small>
            </div>
            <div className="conversation">
              {data.messages
                .filter((m) => m.ticket_id === selected.id)
                .map((m) => (
                  <article
                    className={m.user_id === data.profile.id ? "own-message" : ""}
                    key={m.id}
                  >
                    <strong>{m.user_id === data.profile.id ? "You" : "Portal support"}</strong>
                    <p>{String(m.body)}</p>
                    {Boolean(m.attachment_id) && (
                      <a
                        className="text-link"
                        href={`/api/support/attachment?id=${String(m.attachment_id)}`}
                      >
                        <Paperclip size={14} />
                        Download private attachment
                      </a>
                    )}
                    <small>{dateTime(m.created_at)}</small>
                  </article>
                ))}
            </div>
            <form
              className="reply-form"
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await mutate("support/reply", {
                    ticket_id: selected.id,
                    body: reply,
                    ...(data.profile.role === "admin" ? { status } : {}),
                  });
                  setReply("");
                  toast.success("Reply added");
                } catch {}
              }}
            >
              <label>
                Your reply
                <textarea
                  required
                  minLength={2}
                  maxLength={4000}
                  rows={3}
                  placeholder="Write a reply..."
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                />
              </label>
              {data.profile.role === "admin" && (
                <label>
                  Ticket status
                  <select value={status} onChange={(e) => setStatus(e.target.value)}>
                    {["open", "in_progress", "resolved", "closed"].map((s) => (
                      <option value={s} key={s}>
                        {s.replaceAll("_", " ")}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <Button disabled={busy}>
                <Send size={16} />
                Send reply
              </Button>
            </form>
          </>
        )}
      </Dialog>
    </>
  );
}

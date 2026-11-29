import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import {
  TABLES,
  type Table,
  type Row,
  type Wallet,
  type Service,
  type ServiceRequest,
  type Profile,
  type PaymentOrder,
} from "@/types/portal";
import { demoIds, serviceSeed } from "@/config/catalog";
import { passwordHash } from "@/server/security/crypto";
import { assert, PortalError } from "@/server/security/errors";
import type { Filters, Mutation, Repository } from "./contracts";

export class DemoRepository implements Repository {
  db: DatabaseSync;
  constructor(path = process.env.DEMO_DB_PATH || ".data/portal.sqlite", seed = true) {
    if (path !== ":memory:") mkdirSync(dirname(resolve(path)), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec("PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;");
    for (const table of TABLES)
      this.db.exec(
        `CREATE TABLE IF NOT EXISTS ${table} (id TEXT PRIMARY KEY, data TEXT NOT NULL CHECK(json_valid(data))${table === "wallets" ? ", CHECK(json_extract(data,'$.available') >= 0 AND json_extract(data,'$.reserved') >= 0)" : ""})`,
      );
    for (const [table, fields] of [
      ["profiles", "email"],
      ["services", "code"],
      ["wallets", "user_id"],
      ["payment_orders", "provider_order_id"],
      ["refunds", "request_id"],
      ["wallet_reservations", "request_id"],
    ])
      this.db.exec(
        `CREATE UNIQUE INDEX IF NOT EXISTS unique_${table} ON ${table}(json_extract(data,'$.${fields}'))`,
      );
    this.db.exec(
      "CREATE UNIQUE INDEX IF NOT EXISTS request_idempotency ON service_requests(json_extract(data,'$.user_id'),json_extract(data,'$.idempotency_key')); CREATE UNIQUE INDEX IF NOT EXISTS ledger_journal ON wallet_ledger_entries(json_extract(data,'$.journal_id'),json_extract(data,'$.account_id')); CREATE TRIGGER IF NOT EXISTS ledger_immutable_update BEFORE UPDATE ON wallet_ledger_entries BEGIN SELECT RAISE(ABORT,'Ledger is immutable'); END; CREATE TRIGGER IF NOT EXISTS ledger_immutable_delete BEFORE DELETE ON wallet_ledger_entries BEGIN SELECT RAISE(ABORT,'Ledger is immutable'); END;",
    );
    this.db.exec(
      "CREATE UNIQUE INDEX IF NOT EXISTS payment_idempotency ON payment_orders(json_extract(data,'$.user_id'),json_extract(data,'$.idempotency_key')); CREATE UNIQUE INDEX IF NOT EXISTS unique_payment_reference ON payment_orders(json_extract(data,'$.payment_reference')); CREATE TRIGGER IF NOT EXISTS audit_immutable_update BEFORE UPDATE ON audit_logs BEGIN SELECT RAISE(ABORT,'Audit log is immutable'); END; CREATE TRIGGER IF NOT EXISTS audit_immutable_delete BEFORE DELETE ON audit_logs BEGIN SELECT RAISE(ABORT,'Audit log is immutable'); END;",
    );
    if (seed && !this.read("profiles", demoIds.retailer)) this.seed();
  }
  read<T extends Row = Row>(table: Table, id: string): T | null {
    const r = this.db.prepare(`SELECT data FROM ${table} WHERE id = ?`).get(id);
    return r ? (JSON.parse(String(r.data)) as T) : null;
  }
  all<T extends Row = Row>(table: Table, filters: Filters = {}): T[] {
    return (
      this.db
        .prepare(`SELECT data FROM ${table}`)
        .all()
        .map((r) => JSON.parse(String(r.data))) as T[]
    ).filter((r) => Object.entries(filters).every(([k, v]) => r[k] === v));
  }
  put<T extends Row>(table: Table, row: T): T {
    this.db.prepare(`INSERT INTO ${table}(id,data) VALUES(?,?)`).run(row.id, JSON.stringify(row));
    return row;
  }
  patch<T extends Row>(table: Table, id: string, patch: Partial<T>): T {
    const old = this.read<T>(table, id);
    assert(old, "Record not found", 404);
    const row = { ...old, ...patch, id };
    this.db.prepare(`UPDATE ${table} SET data=? WHERE id=?`).run(JSON.stringify(row), id);
    return row;
  }
  async list<T extends Row = Row>(table: Table, filters?: Filters) {
    return this.all<T>(table, filters);
  }
  async get<T extends Row = Row>(table: Table, id: string) {
    return this.read<T>(table, id);
  }
  async insert<T extends Row = Row>(table: Table, row: T) {
    return this.put(table, row);
  }
  async update<T extends Row = Row>(table: Table, id: string, patch: Partial<T>) {
    return this.patch<T>(table, id, patch);
  }
  async remove(table: Table, id: string) {
    this.db.prepare(`DELETE FROM ${table} WHERE id=?`).run(id);
  }
  transaction<T>(fn: () => T): T {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const value = fn();
      this.db.exec("COMMIT");
      return value;
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }
  async manage(
    actor: string,
    action: string,
    target: string,
    reason: string,
    mutations: Mutation[],
  ): Promise<Row> {
    return this.transaction(() => {
      const user = this.read<Profile>("profiles", actor);
      assert(
        user?.role === "admin" && user.status === "active",
        "Administrator access required",
        403,
      );
      assert(reason.trim().length >= 5, "A reason is required");
      const permitted: Table[] = [
        "profiles",
        "user_roles",
        "services",
        "service_pricing",
        "api_providers",
        "announcements",
        "distributor_retailers",
        "application_settings",
      ];
      let result: Row = { id: target, created_at: new Date().toISOString() };
      for (const mutation of mutations) {
        assert(permitted.includes(mutation.table), "Management table not permitted", 403);
        assert(
          !(mutation.table === "profiles" && mutation.id === actor),
          "Cannot change own access",
          409,
        );
        if (mutation.operation === "insert") {
          assert(mutation.row, "Row required");
          result = this.put(mutation.table, mutation.row);
        }
        if (mutation.operation === "update")
          result = this.patch(mutation.table, String(mutation.id), mutation.patch || {});
        if (mutation.operation === "remove") {
          assert(
            ["user_roles", "distributor_retailers"].includes(mutation.table),
            "Deletion not permitted",
            403,
          );
          this.db.prepare(`DELETE FROM ${mutation.table} WHERE id=?`).run(String(mutation.id));
        }
      }
      this.put("audit_logs", {
        id: randomUUID(),
        actor_id: actor,
        action,
        target_id: target,
        reason,
        metadata: { tables: mutations.map((m) => m.table) },
        created_at: new Date().toISOString(),
      });
      return result;
    });
  }
  async rateLimit(key: string, limit: number, windowSeconds: number) {
    return this.transaction(() => {
      const now = Date.now();
      const old = this.read("rate_limits", key);
      if (!old || Number(old.expires) < now) {
        if (old) this.db.prepare("DELETE FROM rate_limits WHERE id=?").run(key);
        this.put("rate_limits", {
          id: key,
          count: 1,
          expires: now + windowSeconds * 1000,
          created_at: new Date().toISOString(),
        });
        return true;
      }
      if (Number(old.count) >= limit) return false;
      this.patch("rate_limits", key, { count: Number(old.count) + 1 });
      return true;
    });
  }
  post(userId: string, from: string, to: string, amount: number, kind: string, reference: string) {
    assert(Number.isSafeInteger(amount) && amount > 0, "Invalid ledger amount");
    const journal = randomUUID();
    const now = new Date().toISOString();
    for (const [account, signed] of [
      [from, -amount],
      [to, amount],
    ] as const) {
      const accountId = account.startsWith("system:") ? account : `${userId}:${account}`;
      if (!this.read("wallet_accounts", accountId))
        this.put("wallet_accounts", {
          id: accountId,
          user_id: account.startsWith("system:") ? null : userId,
          kind: account,
          created_at: now,
        });
      this.put("wallet_ledger_entries", {
        id: randomUUID(),
        journal_id: journal,
        user_id: account.startsWith("system:") ? null : userId,
        account_id: accountId,
        account_kind: account,
        amount: signed,
        kind,
        reference,
        created_at: now,
      });
    }
  }
  async finance(operation: string, a: Record<string, unknown>): Promise<Row> {
    return this.transaction(() => {
      const user = this.read<Profile>("profiles", String(a.actor));
      assert(
        user && (user.status === "active" || operation === "credit_payment"),
        "Active account required",
        403,
      );
      const now = new Date().toISOString();
      if (operation === "reserve") {
        const previous = this.all<ServiceRequest>("service_requests", {
          user_id: user.id,
          idempotency_key: String(a.key),
        })[0];
        if (previous) {
          assert(
            previous.payload_hash === a.payload_hash,
            "Idempotency key already used for another request",
            409,
          );
          return { ...previous, replay: true };
        }
        const service = this.read<Service>("services", String(a.service_id));
        assert(
          service && service.enabled && !service.maintenance && service.price > 0,
          "Service temporarily unavailable.",
          503,
        );
        const price = user.role === "distributor" ? service.distributor_price : service.price;
        const wallet = this.read<Wallet>("wallets", user.id);
        assert(wallet && wallet.available >= price, "Insufficient wallet balance", 409);
        const id = String(a.request_id);
        const commission = Math.max(0, service.price - service.distributor_price);
        const row: ServiceRequest = {
          id,
          created_at: now,
          updated_at: now,
          user_id: user.id,
          service_id: service.id,
          service_name: service.name,
          amount: price,
          provider_cost: service.provider_cost,
          commission,
          status: "processing",
          masked_reference: String(a.masked_reference),
          idempotency_key: String(a.key),
          payload_hash: String(a.payload_hash),
          consent_id: String(a.consent_id),
          demo: Boolean(a.demo),
          provider_reference: null,
        };
        this.patch("wallets", user.id, {
          available: wallet.available - price,
          reserved: wallet.reserved + price,
        });
        this.post(user.id, "available", "reserved", price, "reservation", id);
        this.put("service_requests", row);
        this.put("service_transactions", { ...row, request_id: id });
        this.put("wallet_reservations", {
          id: randomUUID(),
          request_id: id,
          user_id: user.id,
          amount: price,
          status: "reserved",
          created_at: now,
        });
        return row;
      }
      if (operation === "settle" || operation === "refund") {
        const request = this.read<ServiceRequest>("service_requests", String(a.request_id));
        assert(request, "Request not found", 404);
        assert(
          user.role === "admin" || (user.id === request.user_id && operation === "settle"),
          "Forbidden",
          403,
        );
        const wallet = this.read<Wallet>("wallets", request.user_id);
        assert(wallet, "Wallet not found", 404);
        if (operation === "refund") {
          const existing = this.all("refunds", { request_id: request.id })[0];
          if (existing) return request;
          assert(request.status === "success", "Only successful requests can be refunded", 409);
          assert(String(a.reason || "").length >= 5, "A refund reason is required");
          this.post(
            request.user_id,
            "system:revenue",
            "available",
            request.amount,
            "refund",
            request.id,
          );
          this.patch("wallets", wallet.id, { available: wallet.available + request.amount });
          this.put("refunds", {
            id: randomUUID(),
            request_id: request.id,
            user_id: request.user_id,
            amount: request.amount,
            reason: a.reason,
            actor_id: user.id,
            created_at: now,
          });
          this.put("audit_logs", {
            id: randomUUID(),
            actor_id: user.id,
            action: "request.refund",
            target_id: request.id,
            reason: a.reason,
            metadata: { amount: request.amount },
            created_at: now,
          });
          for (const c of this.all("commissions", { request_id: request.id }))
            this.patch("commissions", c.id, { status: "reversed" });
          this.patch("service_transactions", request.id, { status: "refunded", updated_at: now });
          return this.patch("service_requests", request.id, {
            status: "refunded",
            updated_at: now,
          });
        }
        if (["success", "failed", "refunded", "cancelled"].includes(request.status)) return request;
        const status = String(a.status);
        assert(
          ["success", "failed", "pending", "manual_review"].includes(status),
          "Invalid settlement status",
        );
        if (a.reason && user.role === "admin")
          this.put("audit_logs", {
            id: randomUUID(),
            actor_id: user.id,
            action: "request.resolve",
            target_id: request.id,
            reason: a.reason,
            metadata: { status },
            created_at: now,
          });
        if (["success", "failed"].includes(status)) {
          this.post(
            request.user_id,
            "reserved",
            status === "success" ? "system:revenue" : "available",
            request.amount,
            status === "success" ? "service_debit" : "release",
            request.id,
          );
          this.patch("wallets", wallet.id, {
            reserved: wallet.reserved - request.amount,
            available: wallet.available + (status === "failed" ? request.amount : 0),
          });
          const reservation = this.all("wallet_reservations", { request_id: request.id })[0];
          if (reservation)
            this.patch("wallet_reservations", reservation.id, {
              status: status === "success" ? "captured" : "released",
            });
          const assignment = this.all("distributor_retailers", { retailer_id: request.user_id })[0];
          if (status === "success" && assignment && request.commission > 0)
            this.put("commissions", {
              id: randomUUID(),
              request_id: request.id,
              distributor_id: assignment.distributor_id,
              retailer_id: request.user_id,
              amount: request.commission,
              status: "earned",
              created_at: now,
            });
        }
        this.patch("service_transactions", request.id, {
          status,
          provider_reference: a.provider_reference || request.provider_reference,
          updated_at: now,
        });
        return this.patch("service_requests", request.id, {
          status,
          provider_reference: a.provider_reference || request.provider_reference,
          updated_at: now,
        });
      }
      if (operation === "credit_payment") {
        const order = this.read<PaymentOrder>("payment_orders", String(a.order_id));
        assert(order, "Payment order not found", 404);
        assert(order.user_id === user.id || user.role === "admin", "Forbidden", 403);
        if (order.status === "paid") return order;
        assert(order.status === "created" && a.verified === true, "Payment must be verified", 409);
        const wallet = this.read<Wallet>("wallets", order.user_id);
        assert(wallet, "Wallet not found");
        this.post(
          order.user_id,
          "system:clearing",
          "available",
          order.amount,
          "payment_credit",
          order.id,
        );
        this.patch("wallets", wallet.id, { available: wallet.available + order.amount });
        this.put("payment_events", {
          id: String(a.event_id),
          order_id: order.id,
          user_id: order.user_id,
          amount: order.amount,
          created_at: now,
        });
        return this.patch("payment_orders", order.id, {
          status: "paid",
          payment_reference: a.payment_reference,
          updated_at: now,
        });
      }
      if (operation === "adjust" || operation === "allocate") {
        assert(
          (operation === "adjust" && user.role === "admin") ||
            (operation === "allocate" && user.role === "distributor"),
          "Forbidden",
          403,
        );
        assert(
          String(a.reason || "").trim().length >= 5,
          "A reason of at least 5 characters is required",
        );
        const key = `${user.id}:${String(a.key)}`;
        const previous = this.read("idempotency_keys", key);
        if (previous) {
          assert(previous.payload_hash === a.payload_hash, "Idempotency conflict", 409);
          return previous;
        }
        const amount = Number(a.amount);
        assert(
          Number.isSafeInteger(amount) && amount !== 0 && Math.abs(amount) <= 10000000,
          "Invalid adjustment amount",
        );
        const target = this.read<Wallet>("wallets", String(a.user_id));
        assert(target, "Target wallet not found", 404);
        if (operation === "allocate") {
          assert(
            amount > 0 &&
              this.all("distributor_retailers", {
                distributor_id: user.id,
                retailer_id: target.user_id,
              }).length,
            "Retailer not assigned",
            403,
          );
          const source = this.read<Wallet>("wallets", user.id);
          assert(source && source.available >= amount, "Insufficient wallet balance", 409);
          this.patch("wallets", user.id, { available: source.available - amount });
          const journal = randomUUID();
          for (const [uid, value] of [
            [user.id, -amount],
            [target.user_id, amount],
          ] as const)
            this.put("wallet_ledger_entries", {
              id: randomUUID(),
              journal_id: journal,
              account_id: `${uid}:available`,
              account_kind: "available",
              user_id: uid,
              amount: value,
              kind: "allocation",
              reference: key,
              created_at: now,
            });
        } else {
          assert(target.available + amount >= 0, "Adjustment would make balance negative", 409);
          this.post(
            target.user_id,
            amount > 0 ? "system:clearing" : "available",
            amount > 0 ? "available" : "system:clearing",
            Math.abs(amount),
            "admin_adjustment",
            key,
          );
        }
        this.patch("wallets", target.id, { available: target.available + amount });
        this.put("audit_logs", {
          id: randomUUID(),
          actor_id: user.id,
          action: operation,
          target_id: target.id,
          reason: a.reason,
          metadata: { amount },
          created_at: now,
        });
        return this.put("idempotency_keys", {
          id: key,
          payload_hash: a.payload_hash,
          created_at: now,
        });
      }
      throw new PortalError(400, "Unknown financial operation");
    });
  }
  seed() {
    this.transaction(() => {
      const now = new Date().toISOString();
      for (const [role, id, name, shop] of [
        ["retailer", demoIds.retailer, "Aarav Sharma", "Aarav Digital Services"],
        ["distributor", demoIds.distributor, "Kavya Mehta", "Demo Distribution"],
        ["admin", demoIds.admin, "Portal Administrator", "AS TECHNOLOGY"],
        ["retailer", demoIds.other, "Demo Retailer Two", "Unassigned Demo Shop"],
      ] as const) {
        this.put("profiles", {
          id,
          full_name: name,
          shop_name: shop,
          email: id === demoIds.other ? "other@astech.demo" : `${role}@astech.demo`,
          mobile: "0000000000",
          state: "Tamil Nadu",
          district: "Demo district",
          pin_code: "600001",
          role,
          status: "active",
          created_at: now,
        });
        this.put("auth_credentials", {
          id,
          password_hash: passwordHash("Demo@12345"),
          created_at: now,
        });
        this.put("wallets", { id, user_id: id, available: 0, reserved: 0, created_at: now });
        this.put("user_roles", { id: randomUUID(), user_id: id, role, created_at: now });
        const amount = role === "retailer" ? 150000 : 1000000;
        this.post(id, "system:clearing", "available", amount, "demo_opening_credit", "demo-seed");
        this.patch("wallets", id, { available: amount });
      }
      this.put("distributor_retailers", {
        id: randomUUID(),
        distributor_id: demoIds.distributor,
        retailer_id: demoIds.retailer,
        created_at: now,
      });
      this.put("api_providers", {
        id: demoIds.provider,
        name: "Synthetic document sandbox",
        code: "mock",
        enabled: true,
        mode: "demo",
        priority: 1,
        timeout_ms: 15000,
        status: "operational",
        credential_reference: "none",
        created_at: now,
      });
      for (const [i, s] of serviceSeed.entries()) {
        const id = `30000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`;
        this.put("services", { ...s, id, provider_id: demoIds.provider, created_at: now });
        this.put("service_pricing", {
          id: randomUUID(),
          service_id: id,
          retailer_price: s.price,
          distributor_price: s.distributor_price,
          provider_cost: s.provider_cost,
          created_at: now,
        });
      }
      this.put("announcements", {
        id: randomUUID(),
        title: "A faster way to get things done",
        body: "Welcome to AS TECHNOLOGY. Document services are running in a clearly marked, synthetic demo environment.",
        enabled: true,
        tone: "info",
        created_at: now,
      });
      this.put("application_settings", {
        id: "portal",
        portal_name: "AS TECHNOLOGY",
        support_email: "support@example.com",
        support_mobile: "",
        whatsapp_url: "",
        minimum_recharge: 10000,
        maintenance_mode: false,
        registration_enabled: true,
        announcement_banner:
          "All demo systems are operational. Your next service is just a click away.",
        primary_color: "#7367F0",
        document_retention_hours: 24,
        created_at: now,
      });
      const historical = [
        "rc-pdf",
        "dl-pdf",
        "farmer-pdf",
        "electricity-pdf",
        "voter-pdf",
        "rc-pdf",
        "ll-pdf",
        "pan-pdf",
        "rc-pdf",
        "dl-pdf",
      ];
      for (const [i, code] of historical.entries()) {
        const service = this.all<Service>("services", { code })[0];
        const id = randomUUID();
        const stamp = new Date(Date.now() - i * 86400000 * 3 - 3600000).toISOString();
        const success = i !== 4 && i !== 7;
        const req: ServiceRequest = {
          id,
          user_id: demoIds.retailer,
          service_id: service.id,
          service_name: service.name,
          amount: service.price,
          provider_cost: service.provider_cost,
          commission: service.price - service.distributor_price,
          status: success ? "success" : "failed",
          masked_reference: "DE••••01",
          idempotency_key: `seed-${i}`,
          payload_hash: `seed-${i}`,
          provider_reference: `MOCK-${i}`,
          consent_id: randomUUID(),
          demo: true,
          created_at: stamp,
          updated_at: stamp,
        };
        this.put("service_requests", req);
        this.put("service_transactions", { ...req, request_id: id });
        if (success) {
          this.post(
            demoIds.retailer,
            "available",
            "system:revenue",
            service.price,
            "service_debit",
            id,
          );
          const wallet = this.read<Wallet>("wallets", demoIds.retailer)!;
          this.patch("wallets", demoIds.retailer, { available: wallet.available - service.price });
          this.put("commissions", {
            id: randomUUID(),
            request_id: id,
            distributor_id: demoIds.distributor,
            retailer_id: demoIds.retailer,
            amount: req.commission,
            status: "earned",
            created_at: stamp,
          });
        }
      }
      const ticketId = randomUUID();
      this.put("support_tickets", {
        id: ticketId,
        user_id: demoIds.retailer,
        subject: "Getting started with document services",
        category: "General",
        description: "How do I make my first demo request?",
        status: "resolved",
        transaction_id: null,
        created_at: now,
      });
      this.put("support_messages", {
        id: randomUUID(),
        ticket_id: ticketId,
        user_id: demoIds.admin,
        body: "Open any available service and use the DEMO reference shown in the form. All sample PDFs are visibly watermarked.",
        created_at: now,
      });
      this.put("notifications", {
        id: randomUUID(),
        user_id: demoIds.retailer,
        title: "Your account is ready",
        body: "Explore your services and make your first demo request.",
        read: false,
        created_at: now,
      });
    });
  }
}

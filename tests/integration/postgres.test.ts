import { beforeAll, afterAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { demoIds } from "@/config/catalog";
let db: PGlite;
const retailer = demoIds.retailer,
  distributor = demoIds.distributor,
  admin = demoIds.admin,
  other = demoIds.other;
const rc = "30000000-0000-4000-8000-000000000001";
async function finance(operation: string, args: Record<string, unknown>) {
  return (
    await db.query<{ result: Record<string, unknown> }>(
      "select portal_finance($1,$2::jsonb) as result",
      [operation, JSON.stringify(args)],
    )
  ).rows[0].result;
}
async function balance(user = retailer) {
  return (
    await db.query<{ available: number; reserved: number }>(
      "select available::int,reserved::int from wallets where user_id=$1",
      [user],
    )
  ).rows[0];
}
async function reserve(key = randomUUID()) {
  const consent = randomUUID();
  await db.query(
    "insert into customer_authorizations(id,user_id,service_id,consent_text,consent_version,verification_method) values($1,$2,$3,'Synthetic customer consent','1.0','demo')",
    [consent, retailer, rc],
  );
  return finance("reserve", {
    actor: retailer,
    service_id: rc,
    request_id: randomUUID(),
    consent_id: consent,
    masked_reference: "DE••••01",
    key,
    payload_hash: key,
    demo: true,
  });
}
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users(id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb $$;
    grant usage on schema public,auth to authenticated,anon,service_role;
    create schema storage; create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);`);
  for (const file of [
    "202611280001_portal_schema.sql",
    "202611280002_financial_functions.sql",
    "202611280003_private_storage.sql",
    "202611280004_atomic_management.sql",
  ])
    await db.exec(readFileSync(`supabase/migrations/${file}`, "utf8"));
  await db.exec(readFileSync("supabase/seed.sql", "utf8"));
  for (const [id, role] of [
    [retailer, "retailer"],
    [distributor, "distributor"],
    [admin, "admin"],
    [other, "retailer"],
  ]) {
    await db.query("insert into auth.users(id,email,raw_user_meta_data) values($1,$2,$3)", [
      id,
      `${id.slice(-4)}@example.test`,
      JSON.stringify({ full_name: `Demo ${role}`, shop_name: "Synthetic shop", role: "admin" }),
    ]);
    // Only database operators/server administration can change the enforced registration defaults.
    await db.query("update profiles set role=$1,status='active' where id=$2", [role, id]);
  }
  await db.query("insert into distributor_retailers(distributor_id,retailer_id) values($1,$2)", [
    distributor,
    retailer,
  ]);
  await finance("adjust", {
    actor: admin,
    user_id: retailer,
    amount: 100000,
    reason: "Synthetic opening service credits",
    key: randomUUID(),
    payload_hash: "opening",
  });
  await finance("adjust", {
    actor: admin,
    user_id: distributor,
    amount: 100000,
    reason: "Synthetic distributor credits",
    key: randomUUID(),
    payload_hash: "opening-dist",
  });
});
afterAll(async () => {
  if (db) await db.close();
});
describe("Supabase PostgreSQL migrations, finances and RLS (PGlite)", () => {
  it("creates all requested tables and private storage", async () => {
    const tables = await db.query<{ tablename: string }>(
      "select tablename from pg_tables where schemaname='public'",
    );
    expect(tables.rows.map((t) => t.tablename)).toEqual(
      expect.arrayContaining([
        "profiles",
        "wallets",
        "wallet_ledger_entries",
        "document_files",
        "service_requests",
        "refunds",
        "idempotency_keys",
      ]),
    );
    expect(
      (
        await db.query<{ public: boolean }>(
          "select public from storage.buckets where id='documents'",
        )
      ).rows[0].public,
    ).toBe(false);
    const nonUuidKeys = await db.query(
      `select tc.table_name from information_schema.table_constraints tc join information_schema.key_column_usage k on tc.constraint_name=k.constraint_name and tc.table_schema=k.table_schema join information_schema.columns c on c.table_schema=k.table_schema and c.table_name=k.table_name and c.column_name=k.column_name where tc.table_schema='public' and tc.constraint_type='PRIMARY KEY' and c.data_type<>'uuid'`,
    );
    expect(nonUuidKeys.rows).toHaveLength(0);
  });
  it("provisions pending retailers without trusting metadata roles", async () => {
    const id = randomUUID();
    await db.query(
      'insert into auth.users(id,email,raw_user_meta_data) values($1,\'new@example.test\',\'{"full_name":"Synthetic applicant","role":"admin"}\')',
      [id],
    );
    const row = (
      await db.query<{ role: string; status: string }>(
        "select role,status from profiles where id=$1",
        [id],
      )
    ).rows[0];
    expect(row).toEqual({ role: "retailer", status: "pending" });
    expect((await balance(id)).available).toBe(0);
  });
  it("reserves atomically and deduplicates retries", async () => {
    const before = await balance();
    const key = randomUUID();
    const request = await reserve(key);
    const repeated = await reserve(key);
    expect(repeated.id).toBe(request.id);
    expect(repeated.replay).toBe(true);
    expect(await balance()).toEqual({
      available: before.available - 3300,
      reserved: before.reserved + 3300,
    });
    await finance("settle", { actor: retailer, request_id: request.id, status: "failed" });
    expect(await balance()).toEqual(before);
  });
  it("settles and refunds exactly once", async () => {
    const before = await balance();
    const request = await reserve();
    await finance("settle", {
      actor: retailer,
      request_id: request.id,
      status: "success",
      provider_reference: "MOCK-PG-TEST",
    });
    expect((await balance()).available).toBe(before.available - 3300);
    await finance("refund", {
      actor: admin,
      request_id: request.id,
      reason: "Synthetic service correction",
    });
    await finance("refund", {
      actor: admin,
      request_id: request.id,
      reason: "Duplicate correction event",
    });
    expect(await balance()).toEqual(before);
    const records = await db.query("select id from refunds where request_id=$1", [request.id]);
    expect(records.rows).toHaveLength(1);
  });
  it("keeps pending reserves until confirmed failure", async () => {
    const before = await balance();
    const request = await reserve();
    await finance("settle", { actor: retailer, request_id: request.id, status: "pending" });
    expect((await balance()).reserved).toBe(before.reserved + 3300);
    await finance("settle", { actor: admin, request_id: request.id, status: "failed" });
    expect(await balance()).toEqual(before);
  });
  it("rejects an insufficient balance", async () => {
    await finance("adjust", {
      actor: admin,
      user_id: retailer,
      amount: -(await balance()).available,
      reason: "Synthetic insufficient balance test",
      key: randomUUID(),
      payload_hash: "empty",
    });
    await expect(reserve()).rejects.toThrow("Insufficient");
    await finance("adjust", {
      actor: admin,
      user_id: retailer,
      amount: 100000,
      reason: "Restore synthetic credits",
      key: randomUUID(),
      payload_hash: "restore",
    });
  });
  it("credits duplicate payment confirmations once", async () => {
    const id = randomUUID();
    const before = await balance();
    await db.query(
      "insert into payment_orders(id,user_id,amount,provider,provider_order_id,idempotency_key) values($1,$2,10000,'razorpay',$3,$4)",
      [id, retailer, `order_${id}`, id],
    );
    for (let i = 0; i < 3; i++)
      await finance("credit_payment", {
        actor: retailer,
        order_id: id,
        verified: true,
        event_id: `pg-event-${id}`,
        payment_reference: `pay_${id}`,
      });
    expect((await balance()).available).toBe(before.available + 10000);
    expect(
      (await db.query("select * from payment_events where order_id=$1", [id])).rows,
    ).toHaveLength(1);
  });
  it("checks distributor ownership inside allocation functions", async () => {
    await expect(
      finance("allocate", {
        actor: distributor,
        user_id: other,
        amount: 100,
        reason: "Isolation test",
        key: randomUUID(),
        payload_hash: "bad",
      }),
    ).rejects.toThrow("not assigned");
    const before = await balance();
    await finance("allocate", {
      actor: distributor,
      user_id: retailer,
      amount: 100,
      reason: "Assigned retailer allocation",
      key: randomUUID(),
      payload_hash: "valid",
    });
    expect((await balance()).available).toBe(before.available + 100);
  });
  it("enforces retailer RLS and rejects direct wallet writes and RPC calls", async () => {
    await db.exec(
      `set role authenticated; set request.jwt.claim.sub = '${retailer}'; set request.jwt.claims = '{"aal":"aal1"}';`,
    );
    try {
      const rows = await db.query<{ user_id: string }>("select user_id from wallets");
      expect(rows.rows).toEqual([{ user_id: retailer }]);
      await expect(
        db.query("update wallets set available=available+1 where user_id=$1", [retailer]),
      ).rejects.toThrow(/permission denied/);
      await expect(
        finance("adjust", {
          actor: admin,
          user_id: retailer,
          amount: 1000,
          reason: "Forbidden direct function",
        }),
      ).rejects.toThrow(/permission denied/);
    } finally {
      await db.exec("reset role");
    }
  });
  it("enforces distributor RLS isolation", async () => {
    await db.exec(`set role authenticated; set request.jwt.claim.sub = '${distributor}';`);
    try {
      const rows = await db.query<{ user_id: string }>(
        "select user_id from wallets order by user_id",
      );
      expect(rows.rows.map((r) => r.user_id)).toEqual([retailer, distributor]);
    } finally {
      await db.exec("reset role");
    }
  });
  it("requires AAL2 for administrator RLS access", async () => {
    await db.exec(
      `set role authenticated; set request.jwt.claim.sub = '${admin}'; set request.jwt.claims = '{"aal":"aal1"}';`,
    );
    try {
      expect((await db.query("select * from audit_logs")).rows).toHaveLength(0);
      await db.exec(`set request.jwt.claims = '{"aal":"aal2"}';`);
      expect((await db.query("select * from audit_logs")).rows.length).toBeGreaterThan(0);
    } finally {
      await db.exec("reset role");
    }
  });
  it("rejects ledger and audit mutations", async () => {
    await expect(db.exec("update wallet_ledger_entries set amount=1")).rejects.toThrow("immutable");
    await expect(db.exec("delete from wallet_ledger_entries")).rejects.toThrow("immutable");
    await expect(db.exec("delete from audit_logs")).rejects.toThrow("immutable");
  });
  it("prevents unbalanced journals at commit", async () => {
    const account = (await db.query<{ id: string }>("select id from wallet_accounts limit 1"))
      .rows[0].id;
    await expect(
      db.query(
        "insert into wallet_ledger_entries(journal_id,account_id,account_kind,amount,kind,reference) values($1,$2,'available',1,'test','unbalanced')",
        [randomUUID(), account],
      ),
    ).rejects.toThrow("Unbalanced");
  });
  it("reconciles every journal to zero", async () => {
    const rows = await db.query(
      "select journal_id from wallet_ledger_entries group by journal_id having sum(amount)<>0",
    );
    expect(rows.rows).toHaveLength(0);
  });
  it("rate limits atomically", async () => {
    const key = randomUUID();
    expect(
      (await db.query<{ allowed: boolean }>("select portal_rate_limit($1,2,60) as allowed", [key]))
        .rows[0].allowed,
    ).toBe(true);
    await db.query("select portal_rate_limit($1,2,60)", [key]);
    expect(
      (await db.query<{ allowed: boolean }>("select portal_rate_limit($1,2,60) as allowed", [key]))
        .rows[0].allowed,
    ).toBe(false);
  });
  it("commits management updates with their audit record", async () => {
    const patch = [{ table: "services", operation: "update", id: rc, patch: { name: "RC PDF" } }];
    const result = await db.query<{ result: { name: string } }>(
      "select portal_manage($1,'service.update',$2,'Synthetic atomic management test',$3::jsonb) as result",
      [admin, rc, JSON.stringify(patch)],
    );
    expect(result.rows[0].result.name).toBe("RC PDF");
    expect(
      (await db.query("select * from audit_logs where reason='Synthetic atomic management test'"))
        .rows,
    ).toHaveLength(1);
  });
  it("rolls back the entire management change if any operation fails", async () => {
    const mutations = [
      { table: "services", operation: "update", id: rc, patch: { name: "Should never commit" } },
      {
        table: "api_providers",
        operation: "insert",
        row: { id: randomUUID(), name: "Invalid duplicate", code: "mock" },
      },
    ];
    await expect(
      db.query(
        "select portal_manage($1,'service.update',$2,'Rollback management test',$3::jsonb)",
        [admin, rc, JSON.stringify(mutations)],
      ),
    ).rejects.toThrow();
    expect(
      (await db.query<{ name: string }>("select name from services where id=$1", [rc])).rows[0]
        .name,
    ).toBe("RC PDF");
    expect(
      (await db.query("select * from audit_logs where reason='Rollback management test'")).rows,
    ).toHaveLength(0);
  });
});

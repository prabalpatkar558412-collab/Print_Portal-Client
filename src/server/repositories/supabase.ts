import { serviceClient } from "@/lib/supabase/server";
import type { Table, Row } from "@/types/portal";
import type { Filters, Mutation, Repository } from "./contracts";
import { PortalError } from "@/server/security/errors";
export class SupabaseRepository implements Repository {
  private client = serviceClient();
  async list<T extends Row = Row>(table: Table, filters: Filters = {}): Promise<T[]> {
    // Read every page: PostgREST's default 1,000-row cap must not corrupt reports.
    const rows: T[] = [];
    let offset = 0;
    while (true) {
      let query = this.client
        .from(table)
        .select("*")
        .order("id")
        .range(offset, offset + 999);
      for (const [key, value] of Object.entries(filters))
        query = value === null ? query.is(key, null) : query.eq(key, value);
      const { data, error } = await query;
      if (error) throw new PortalError(500, "Database read failed", "DATABASE_ERROR");
      rows.push(...(data as T[]));
      if (data.length < 1000) return rows;
      offset += 1000;
    }
  }
  async get<T extends Row = Row>(table: Table, id: string): Promise<T | null> {
    const { data, error } = await this.client.from(table).select("*").eq("id", id).maybeSingle();
    if (error) throw new PortalError(500, "Database read failed");
    return data as T | null;
  }
  async insert<T extends Row = Row>(table: Table, row: T): Promise<T> {
    const { data, error } = await this.client
      .from(table)
      .insert({ ...row } as Record<string, unknown>)
      .select()
      .single();
    if (error)
      throw new PortalError(
        error.code === "23505" ? 409 : 500,
        error.code === "23505" ? "A matching record already exists" : "Database write failed",
      );
    return data as T;
  }
  async update<T extends Row = Row>(table: Table, id: string, patch: Partial<T>): Promise<T> {
    const { data, error } = await this.client
      .from(table)
      .update({ ...patch } as Record<string, unknown>)
      .eq("id", id)
      .select()
      .single();
    if (error) throw new PortalError(500, "Database update failed");
    return data as T;
  }
  async remove(table: Table, id: string) {
    const { error } = await this.client.from(table).delete().eq("id", id);
    if (error) throw new PortalError(500, "Database delete failed");
  }
  async finance(operation: string, args: Record<string, unknown>): Promise<Row> {
    const { data, error } = await this.client.rpc("portal_finance", {
      p_operation: operation,
      p_args: args,
    });
    if (error) {
      const known =
        /Insufficient|Forbidden|unavailable|Idempotency|reason|negative|assigned|successful|active|verified/i.test(
          error.message,
        );
      throw new PortalError(
        known ? 409 : 500,
        known ? error.message : "Financial operation failed",
      );
    }
    return data as Row;
  }
  async rateLimit(key: string, limit: number, windowSeconds: number): Promise<boolean> {
    const { data, error } = await this.client.rpc("portal_rate_limit", {
      p_key: key,
      p_limit: limit,
      p_window: windowSeconds,
    });
    if (error) throw new PortalError(503, "Rate limiter unavailable");
    return Boolean(data);
  }
  async manage(
    actor: string,
    action: string,
    target: string,
    reason: string,
    mutations: Mutation[],
  ): Promise<Row> {
    const { data, error } = await this.client.rpc("portal_manage", {
      p_actor: actor,
      p_action: action,
      p_target: target,
      p_reason: reason,
      p_mutations: mutations,
    });
    if (error)
      throw new PortalError(
        error.code === "23505" ? 409 : 500,
        error.code === "23505"
          ? "A matching record already exists"
          : "Management update could not be committed",
      );
    return data as Row;
  }
}

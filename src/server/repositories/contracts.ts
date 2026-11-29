import type { Row, Table } from "@/types/portal";
export type Filters = Record<string, string | number | boolean | null>;
export type Mutation = {
  table: Table;
  operation: "insert" | "update" | "remove";
  id?: string;
  row?: Row;
  patch?: Record<string, unknown>;
};
export interface Repository {
  list<T extends Row = Row>(table: Table, filters?: Filters): Promise<T[]>;
  get<T extends Row = Row>(table: Table, id: string): Promise<T | null>;
  insert<T extends Row = Row>(table: Table, row: T): Promise<T>;
  update<T extends Row = Row>(table: Table, id: string, patch: Partial<T>): Promise<T>;
  remove(table: Table, id: string): Promise<void>;
  finance(operation: string, args: Record<string, unknown>): Promise<Row>;
  manage(
    actor: string,
    action: string,
    target: string,
    reason: string,
    mutations: Mutation[],
  ): Promise<Row>;
  rateLimit(key: string, limit: number, windowSeconds: number): Promise<boolean>;
}

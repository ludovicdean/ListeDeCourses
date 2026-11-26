export type MemoryRow = Record<string, unknown>;

export interface MemoryQueryResult {
  data: MemoryRow | MemoryRow[] | null;
  error: { message: string } | null;
  count: number | null;
}

type Operation = 'select' | 'insert' | 'update' | 'delete';
type ResultShape = 'many' | 'single' | 'maybe';

/**
 * In-memory stand-in for the Supabase query chains used by the session service.
 * Each builder is thenable, like the real client.
 */
export class MemorySupabase {
  private readonly tables = new Map<string, MemoryRow[]>();
  private readonly sequences = new Map<string, number>();

  from(table: string): MemoryQuery {
    return new MemoryQuery(this, table);
  }

  rows(table: string): MemoryRow[] {
    return this.table(table).map((row) => ({ ...row }));
  }

  insertRow(table: string, row: MemoryRow): MemoryRow {
    const stored = { ...row };
    if (stored['id'] === undefined) {
      stored['id'] = this.nextId(table);
    }

    this.table(table).push(stored);
    return { ...stored };
  }

  table(name: string): MemoryRow[] {
    const existing = this.tables.get(name);
    if (existing) {
      return existing;
    }

    const created: MemoryRow[] = [];
    this.tables.set(name, created);
    return created;
  }

  nextId(table: string): number {
    const next = (this.sequences.get(table) ?? 0) + 1;
    this.sequences.set(table, next);
    return next;
  }
}

class MemoryQuery implements PromiseLike<MemoryQueryResult> {
  private operation: Operation = 'select';
  private readonly filters: Array<(row: MemoryRow) => boolean> = [];
  private readonly orders: Array<{ column: string; ascending: boolean }> = [];
  private limitCount: number | null = null;
  private countOnly = false;
  private shape: ResultShape = 'many';
  private insertRows: MemoryRow[] | null = null;
  private patch: MemoryRow | null = null;
  private pending: Promise<MemoryQueryResult> | null = null;

  constructor(
    private readonly db: MemorySupabase,
    private readonly table: string,
  ) {}

  select(_columns?: string, options?: { count?: 'exact'; head?: boolean }): this {
    if (this.operation !== 'insert') {
      this.operation = 'select';
      this.countOnly = options?.head === true;
    }
    return this;
  }

  insert(payload: MemoryRow | MemoryRow[]): this {
    this.operation = 'insert';
    this.insertRows = Array.isArray(payload) ? payload.map((row) => ({ ...row })) : [{ ...payload }];
    return this;
  }

  update(payload: MemoryRow): this {
    this.operation = 'update';
    this.patch = { ...payload };
    return this;
  }

  delete(): this {
    this.operation = 'delete';
    return this;
  }

  eq(column: string, value: unknown): this {
    this.filters.push((row) => row[column] === value);
    return this;
  }

  neq(column: string, value: unknown): this {
    this.filters.push((row) => row[column] !== value);
    return this;
  }

  in(column: string, values: readonly unknown[]): this {
    const accepted = new Set(values);
    this.filters.push((row) => accepted.has(row[column]));
    return this;
  }

  order(column: string, options?: { ascending?: boolean }): this {
    this.orders.push({ column, ascending: options?.ascending !== false });
    return this;
  }

  limit(count: number): this {
    this.limitCount = count;
    return this;
  }

  maybeSingle(): this {
    this.shape = 'maybe';
    return this;
  }

  single(): this {
    this.shape = 'single';
    return this;
  }

  then<TResult1 = MemoryQueryResult, TResult2 = never>(
    onfulfilled?: ((value: MemoryQueryResult) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    this.pending ??= this.execute();
    return this.pending.then(onfulfilled, onrejected);
  }

  private async execute(): Promise<MemoryQueryResult> {
    if (this.operation === 'insert') {
      const inserted = (this.insertRows ?? []).map((row) => this.db.insertRow(this.table, row));
      return this.shapeResult(inserted);
    }

    const matched = this.matchedRows();

    if (this.operation === 'update') {
      const patch = this.patch ?? {};
      for (const row of matched) {
        Object.assign(row, patch);
      }
      return { data: null, error: null, count: null };
    }

    if (this.operation === 'delete') {
      const table = this.db.table(this.table);
      const removed = new Set(matched);
      this.db.table(this.table).splice(
        0,
        table.length,
        ...table.filter((row) => !removed.has(row)),
      );
      return { data: null, error: null, count: null };
    }

    const visible = matched.map((row) => ({ ...row }));
    if (this.countOnly) {
      return { data: null, error: null, count: visible.length };
    }

    return this.shapeResult(visible);
  }

  private matchedRows(): MemoryRow[] {
    let rows = this.db.table(this.table).filter((row) => this.filters.every((keep) => keep(row)));

    if (this.orders.length > 0) {
      rows = [...rows].sort((left, right) => {
        for (const order of this.orders) {
          const compared = compareValues(left[order.column], right[order.column]);
          if (compared !== 0) {
            return order.ascending ? compared : -compared;
          }
        }
        return 0;
      });
    }

    if (this.limitCount !== null) {
      rows = rows.slice(0, this.limitCount);
    }

    return rows;
  }

  private shapeResult(rows: MemoryRow[]): MemoryQueryResult {
    if (this.shape === 'many') {
      return { data: rows, error: null, count: rows.length };
    }

    if (rows.length > 1) {
      return { data: null, error: { message: 'Plusieurs lignes pour une requête unitaire' }, count: null };
    }

    if (rows.length === 1) {
      return { data: rows[0] ?? null, error: null, count: 1 };
    }

    if (this.shape === 'maybe') {
      return { data: null, error: null, count: 0 };
    }

    return { data: null, error: { message: 'Aucune ligne' }, count: 0 };
  }
}

function compareValues(left: unknown, right: unknown): number {
  if (typeof left === 'number' && typeof right === 'number') {
    return left - right;
  }

  return String(left).localeCompare(String(right));
}

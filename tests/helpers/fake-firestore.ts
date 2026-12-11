/**
 * Minimal in-memory stand-in for the parts of the Firebase Admin Firestore API the services use.
 * It deliberately mimics real Firestore strictness so tests catch real bugs:
 *  - transactions reject any read that comes after a write,
 *  - `undefined` field values are rejected,
 *  - `== null` only matches fields that are explicitly null,
 *  - create() fails on an existing doc, update() fails on a missing doc.
 * It does NOT model composite-index requirements or contention retries: those need the real emulator.
 */
type Data = Record<string, unknown>;

export class FakeTimestamp {
  constructor(private readonly d: Date) {}
  toDate() { return this.d; }
  valueOf() { return this.d.getTime(); }
}
const comparable = (v: unknown): unknown => (v instanceof FakeTimestamp ? v.valueOf() : v instanceof Date ? v.getTime() : v);

function assertNoUndefined(v: unknown, path = ""): void {
  if (v === undefined) throw new Error(`Cannot write undefined at "${path}"`);
  if (v && typeof v === "object" && !(v instanceof FakeTimestamp) && !Array.isArray(v)) {
    for (const [k, x] of Object.entries(v)) assertNoUndefined(x, `${path}.${k}`);
  }
  if (Array.isArray(v)) v.forEach((x, i) => assertNoUndefined(x, `${path}[${i}]`));
}
const clone = <T,>(v: T): T => (v instanceof FakeTimestamp || v instanceof Uint8Array ? v : Array.isArray(v) ? (v.map(clone) as T) : v && typeof v === "object" ? (Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clone(x)])) as T) : v);

export class FakeSnap {
  constructor(public ref: FakeDocRef, private readonly raw: Data | undefined) {}
  get id() { return this.ref.id; }
  get exists() { return this.raw !== undefined; }
  data() { return this.raw ? clone(this.raw) : undefined; }
}

export class FakeDocRef {
  constructor(private db: FakeDb, public path: string) {}
  get id() { return this.path.split("/").pop()!; }
  get(): Promise<FakeSnap> { return Promise.resolve(this.db.snap(this)); }
  set(d: Data, o?: { merge?: boolean }) { this.db.write({ type: "set", ref: this, data: d, merge: o?.merge }); return Promise.resolve(); }
  update(d: Data) { this.db.write({ type: "update", ref: this, data: d }); return Promise.resolve(); }
  create(d: Data) { this.db.write({ type: "create", ref: this, data: d }); return Promise.resolve(); }
}

type Filter = { f: string; op: string; v: unknown };
export class FakeQuery {
  constructor(protected db: FakeDb, protected col: string, protected filters: Filter[] = [], protected orders: { f: string; dir: "asc" | "desc" }[] = [], protected lim?: number, protected after?: string, protected group = false) {}
  where(f: string, op: string, v: unknown) { return new FakeQuery(this.db, this.col, [...this.filters, { f, op, v }], this.orders, this.lim, this.after, this.group); }
  orderBy(f: string, dir: "asc" | "desc" = "asc") { return new FakeQuery(this.db, this.col, this.filters, [...this.orders, { f, dir }], this.lim, this.after, this.group); }
  limit(n: number) { return new FakeQuery(this.db, this.col, this.filters, this.orders, n, this.after, this.group); }
  startAfter(s: FakeSnap) { return new FakeQuery(this.db, this.col, this.filters, this.orders, this.lim, s.id, this.group); }
  count() { return { get: async () => ({ data: () => ({ count: this.run().length }) }) }; }
  async get() { const docs = this.run(); return { docs, empty: docs.length === 0, size: docs.length }; }
  run(): FakeSnap[] {
    let docs = this.group ? this.db.listGroup(this.col) : this.db.listCollection(this.col);
    docs = docs.filter((s) => this.filters.every(({ f, op, v }) => {
      const x = comparable((s.data() as Data)[f]);
      const w = comparable(v);
      switch (op) {
        case "==": return w === null ? x === null : x === w;
        case "in": return (w as unknown[]).includes(x);
        case ">=": return x !== undefined && x !== null && (x as string) >= (w as string);
        case "<=": return x !== undefined && x !== null && (x as string) <= (w as string);
        case "<": return x !== undefined && x !== null && (x as string) < (w as string);
        case "array-contains": return Array.isArray(x) && x.includes(v);
        default: throw new Error(`Unsupported operator ${op}`);
      }
    }));
    for (const o of this.orders) docs = docs.filter((s) => (s.data() as Data)[o.f] !== undefined); // Firestore drops docs missing the ordered field
    docs.sort((a, b) => {
      for (const o of this.orders) {
        const x = comparable((a.data() as Data)[o.f]) as string | number, y = comparable((b.data() as Data)[o.f]) as string | number;
        if (x !== y) return (x < y ? -1 : 1) * (o.dir === "asc" ? 1 : -1);
      }
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });
    if (this.after) { const i = docs.findIndex((d) => d.id === this.after); docs = docs.slice(i + 1); }
    return this.lim !== undefined ? docs.slice(0, this.lim) : docs;
  }
}

export class FakeCollection extends FakeQuery {
  doc(id?: string) { return new FakeDocRef(this.db, `${this.col}/${id ?? this.db.autoId()}`); }
}

type Write = { type: "set" | "update" | "create" | "delete"; ref: FakeDocRef; data?: Data; merge?: boolean };

export class FakeDb {
  private store = new Map<string, Data>();
  /** per-document write counter: lets transactions detect that something they read has changed (conflict -> retry) */
  private versions = new Map<string, number>();
  version(path: string) { return this.versions.get(path) ?? 0; }
  private n = 0;
  private txWrites: Write[] | null = null;
  reset() { this.store.clear(); this.versions.clear(); this.n = 0; this.txWrites = null; }
  autoId() { return `auto${String(++this.n).padStart(4, "0")}`; }
  collection(path: string) { return new FakeCollection(this, path); }
  collectionGroup(id: string) { return new FakeQuery(this, id, [], [], undefined, undefined, true); }
  listGroup(id: string): FakeSnap[] {
    const out: FakeSnap[] = [];
    for (const [p, d] of this.store) {
      const seg = p.split("/");
      if (seg.length % 2 === 0 && seg[seg.length - 2] === id) out.push(new FakeSnap(new FakeDocRef(this, p), d));
    }
    return out;
  }
  snap(ref: FakeDocRef) { return new FakeSnap(ref, this.store.get(ref.path)); }
  listCollection(col: string): FakeSnap[] {
    const out: FakeSnap[] = [];
    for (const [p, d] of this.store) {
      if (p.startsWith(`${col}/`) && !p.slice(col.length + 1).includes("/")) out.push(new FakeSnap(new FakeDocRef(this, p), d));
    }
    return out;
  }
  getAll(...refs: FakeDocRef[]) { return Promise.resolve(refs.map((r) => this.snap(r))); }
  /** Test helper: direct access that bypasses transactions. */
  seed(path: string, data: Data) { this.store.set(path, clone(data)); }
  read(path: string) { const d = this.store.get(path); return d ? clone(d) : undefined; }
  all(col: string): Array<Record<string, any>> { return this.listCollection(col).map((s) => ({ id: s.id, ...(s.data() as Data) })); } // eslint-disable-line @typescript-eslint/no-explicit-any

  write(w: Write) {
    if (this.txWrites) { this.txWrites.push(w); return; }
    this.apply(w);
  }
  private check(w: Write, buffered: Map<string, Data | undefined>) {
    if (w.data) assertNoUndefined(w.data, w.ref.path);
    const exists = buffered.has(w.ref.path) ? buffered.get(w.ref.path) !== undefined : this.store.has(w.ref.path);
    if (w.type === "create" && exists) throw new Error(`ALREADY_EXISTS: ${w.ref.path}`);
    if (w.type === "update" && !exists) throw new Error(`NOT_FOUND: ${w.ref.path}`);
  }
  private apply(w: Write) {
    this.check(w, new Map());
    this.versions.set(w.ref.path, this.version(w.ref.path) + 1);
    const cur = this.store.get(w.ref.path);
    if (w.type === "delete") this.store.delete(w.ref.path);
    else if (w.type === "set" && w.merge) this.store.set(w.ref.path, { ...(cur ?? {}), ...clone(w.data!) });
    else if (w.type === "update") this.store.set(w.ref.path, { ...cur, ...clone(w.data!) });
    else this.store.set(w.ref.path, clone(w.data!));
  }
  batch() {
    const writes: Write[] = [];
    const b = {
      set: (ref: FakeDocRef, data: Data, o?: { merge?: boolean }) => { writes.push({ type: "set", ref, data, merge: o?.merge }); return b; },
      create: (ref: FakeDocRef, data: Data) => { writes.push({ type: "create", ref, data }); return b; },
      update: (ref: FakeDocRef, data: Data) => { writes.push({ type: "update", ref, data }); return b; },
      commit: async () => { const snapshot = new Map(this.store); try { writes.forEach((w) => this.apply(w)); } catch (e) { this.store = snapshot; throw e; } },
    };
    return b;
  }
  /**
   * Like the real server SDK: if a document this transaction READ was changed by someone else before it commits, the
   * attempt is discarded and the function runs again against fresh data (up to 5 attempts).
   */
  async runTransaction<T>(fn: (tx: FakeTx) => Promise<T>): Promise<T> {
    for (let attempt = 0; attempt < 5; attempt++) {
      const writes: Write[] = [];
      const reads = new Map<string, number>();
      const result = await fn(new FakeTx(this, writes, reads));
      if (![...reads].every(([path, v]) => this.version(path) === v)) continue;
      const snapshot = new Map(this.store);
      const versions = new Map(this.versions);
      try { writes.forEach((w) => this.apply(w)); } catch (e) { this.store = snapshot; this.versions = versions; throw e; }
      return result;
    }
    throw new Error("ABORTED: too much contention");
  }
}

export class FakeTx {
  constructor(private db: FakeDb, private writes: Write[], private reads: Map<string, number>) {}
  private track(path: string) { if (!this.reads.has(path)) this.reads.set(path, this.db.version(path)); }
  private assertCanRead() {
    if (this.writes.length) throw new Error("Firestore transactions require all reads to be executed before all writes.");
  }
  async get(x: FakeDocRef | FakeQuery) {
    this.assertCanRead();
    if (x instanceof FakeDocRef) { this.track(x.path); return this.db.snap(x); }
    const res = await x.get();
    res.docs.forEach((d) => this.track(d.ref.path));
    return res;
  }
  async getAll(...refs: FakeDocRef[]) { this.assertCanRead(); refs.forEach((r) => this.track(r.path)); return this.db.getAll(...refs); }
  set(ref: FakeDocRef, data: Data, o?: { merge?: boolean }) { assertNoUndefined(data); this.writes.push({ type: "set", ref, data, merge: o?.merge }); return this; }
  create(ref: FakeDocRef, data: Data) { assertNoUndefined(data); this.writes.push({ type: "create", ref, data }); return this; }
  update(ref: FakeDocRef, data: Data) { assertNoUndefined(data); this.writes.push({ type: "update", ref, data }); return this; }
  delete(ref: FakeDocRef) { this.writes.push({ type: "delete", ref }); return this; }
}

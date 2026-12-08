import mongoose, { type Model, type Schema } from "mongoose";

// NoSQL injection defence (risk S10), on top of zod validation at every boundary:
// - sanitizeFilter wraps any `{ $op: ... }` object inside a filter value in `$eq`,
//   so a request value like `{ "$ne": null }` can never act as an operator.
//   Our own operators must be wrapped in `mongoose.trusted(...)` (see `op()` below).
// - strictQuery drops filter paths that are not in the schema.
mongoose.set("sanitizeFilter", true);
mongoose.set("strictQuery", true);

/**
 * Marks an operator object written by us (never built from request data) as
 * safe, so sanitizeFilter leaves it alone. Example: `{ slaDueAt: op({ $lte: date }) }`.
 */
export function op<T extends Record<`$${string}`, unknown>>(operators: T): T {
  return mongoose.trusted(operators);
}

type ConnectionCache = { promise: Promise<typeof mongoose> | null; uri: string | null };

/**
 * Keyed by the mongoose instance, not a single global: Next.js can load
 * separate copies of mongoose (e.g. proxy.ts vs. pages), and each copy needs
 * its own connection. A shared flag made one copy think it was connected
 * while its queries waited forever. Kept on globalThis so dev hot reloads
 * reuse the pool.
 */
const CACHE_KEY = Symbol.for("admission-architect.mongo-connections");
function cacheForThisMongoose(): ConnectionCache {
  let caches: unknown = Reflect.get(globalThis, CACHE_KEY);
  if (!(caches instanceof WeakMap)) {
    caches = new WeakMap<object, ConnectionCache>();
    Reflect.set(globalThis, CACHE_KEY, caches);
  }
  const map: WeakMap<object, ConnectionCache> = caches instanceof WeakMap ? caches : new WeakMap();
  let entry = map.get(mongoose);
  if (!entry) {
    entry = { promise: null, uri: null };
    map.set(mongoose, entry);
  }
  return entry;
}
const cache = cacheForThisMongoose();

/**
 * 8 s each (R99): 5 s was too tight for a cold Netlify start, where the TLS
 * handshake was seen taking 8.7 s. A real outage still answers 503 within
 * about 16 s (two attempts); staging logs show functions running past 15 s,
 * so this fits Netlify's time limit.
 * Index creation is off in production; indexes ship with deploys (risk A10).
 */
export const CONNECT_OPTIONS = {
  maxPoolSize: 10,
  serverSelectionTimeoutMS: 8_000,
  connectTimeoutMS: 8_000,
} as const;

/**
 * One cached connection per server instance (risk A7). Safe to call on every
 * request; dev hot reload and serverless warm starts reuse the same pool.
 */
export function connectDb(uri: string, options: { autoIndex: boolean; dbName?: string | null }): Promise<typeof mongoose> {
  // The cache key includes the database name: the same link with another MONGODB_DB is another target.
  const key = options.dbName ? `${uri}#${options.dbName}` : uri;
  if (cache.promise && cache.uri === key) return cache.promise;
  // A different URI: close the old connection first (mongoose refuses to reopen an active one).
  const previous = cache.promise;
  const closed = previous
    ? previous.then(
        () => mongoose.disconnect(),
        () => undefined,
      )
    : Promise.resolve();
  cache.uri = key;
  const attempt = () =>
    mongoose.connect(uri, { ...CONNECT_OPTIONS, autoIndex: options.autoIndex, ...(options.dbName ? { dbName: options.dbName } : {}) });
  cache.promise = closed
    .then(attempt)
    // R99: one retry. A cold serverless start can stall the first handshake
    // while the server is still loading code; the second attempt succeeds.
    .catch(attempt)
    .catch((error: unknown) => {
      cache.promise = null;
      cache.uri = null;
      throw error;
    });
  return cache.promise;
}

export async function disconnectDb(): Promise<void> {
  cache.promise = null;
  cache.uri = null;
  await mongoose.disconnect();
}

/** Runs `work` in a MongoDB transaction (needs a replica set; Atlas always is one). */
export function withTransaction<T>(work: (session: mongoose.ClientSession) => Promise<T>): Promise<T> {
  return mongoose.connection.transaction(work);
}

/**
 * Registers a model. In development it replaces any copy left by hot reload,
 * so schema edits take effect without a restart.
 *
 * Everywhere else an existing model is reused (R97). A production server can
 * load the same model file more than once (one copy per server chunk), and
 * deleting the first copy also unhooks its collection from the connection:
 * that copy then never learns the connection opened, and its writes fail with
 * "buffering timed out after 10000ms" (seen on audit log writes on staging).
 */
export function defineModel<T>(name: string, schema: Schema<T>): Model<T> {
  const existing: Model<T> | undefined = mongoose.models[name];
  if (existing && process.env.NODE_ENV !== "development") return existing;
  if (existing) mongoose.deleteModel(name);
  return mongoose.model<T>(name, schema);
}

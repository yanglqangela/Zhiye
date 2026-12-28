import { sqliteTable, text, integer, index, primaryKey } from "drizzle-orm/sqlite-core";

// Pairing grants are single-use. Only the digest of a code or device token is stored.
export const pairing = sqliteTable("xs_pairing", {
  digest: text().primaryKey(),
  owner: text().notNull(),
  until: integer().notNull()
}, t=>[index("xs_pair_expiry").on(t.until)]);

export const devices = sqliteTable("xs_devices", {
  digest: text().primaryKey(),
  owner: text().notNull(),
  created: integer().notNull(),
  disabled: integer().notNull().default(0)
}, t=>[index("xs_device_owner").on(t.owner)]);

export const links = sqliteTable("xs_links", {
  slug: text().primaryKey(),
  owner: text().notNull(),
  device: text().notNull(),
  version: integer().notNull(),
  request: text().notNull(),
  created: integer().notNull(),
  updated: integer().notNull(),
  expires: integer().notNull(),
  revoked: integer().notNull(),
  verifier: text().notNull(),
  grant: text().notNull(),
  object: text().notNull(),
  bytes: integer().notNull(),
  content: text().notNull()
}, t=>[index("xs_link_owner").on(t.owner,t.updated), index("xs_link_expiry").on(t.expires)]);
export const visitors = sqliteTable("xs_visitors", {
  slug: text().notNull(),
  viewer: text().notNull(),
  visit: text().notNull()
}, t=>[primaryKey({columns:[t.slug,t.visit]}),index("xs_unique_viewer").on(t.slug,t.viewer)]);

export const opens = sqliteTable("xs_opens", {
  slug: text().notNull(),
  work: text().notNull(),
  count: integer().notNull()
}, t=>[primaryKey({columns:[t.slug,t.work]})]);

export const limits = sqliteTable("xs_limits",{
  tag: text().primaryKey(),
  until: integer().notNull(), hits: integer().notNull(),
},t=>[index("xs_limit_expiry").on(t.until)]);

export const garbage = sqliteTable("xs_purge",{
  object: text().primaryKey(), after: integer().notNull()
}, t=>[index("xs_purge_time").on(t.after)]);

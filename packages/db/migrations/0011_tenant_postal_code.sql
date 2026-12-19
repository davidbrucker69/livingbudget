-- 0011 Optional ZIP or postal code on a tenant, for anonymous regional spending totals.
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS postal_code text;

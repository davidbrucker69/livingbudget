-- 0021 MCP SCOPES: allow assistants with explicit consent to record manual transactions.
--
-- Keeps all existing scopes ('budget:read', 'checkup:run', 'decisions:request') intact and
-- adds 'transactions:write' so a person can opt in to letting an AI assistant log a manual
-- transaction into an active account. Viewers are still blocked by canAddTransactions(c).

ALTER TABLE assistant_connections DROP CONSTRAINT assistant_connections_scopes;
ALTER TABLE assistant_connections ADD CONSTRAINT assistant_connections_scopes CHECK (
  cardinality(scopes) >= 1
  AND scopes <@ ARRAY['budget:read', 'checkup:run', 'decisions:request', 'transactions:write']::text[]
);

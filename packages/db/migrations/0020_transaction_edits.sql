-- 0020 ADD, EDIT AND SPLIT TRANSACTIONS.
--
-- Split: the original row keeps its fingerprint (so a re-import or bank sync still finds it)
-- and becomes the first part; each other part is its own row pointing back at it, with the
-- same account, date and payee, so every total that sums transactions stays right without
-- knowing about splits. split_total_cents on the original holds the whole amount.
--
-- The app role cannot delete. Two definers do the deleting the screens need: removing a
-- transaction a person typed in, and undoing a split. The app checks who may first.

ALTER TABLE transactions ADD COLUMN split_of uuid NULL;
ALTER TABLE transactions ADD COLUMN split_total_cents bigint NULL;
ALTER TABLE transactions ADD CONSTRAINT transactions_split_of
  FOREIGN KEY (tenant_id, split_of) REFERENCES transactions (tenant_id, id) ON DELETE CASCADE;
ALTER TABLE transactions ADD CONSTRAINT transactions_split_shape
  CHECK (split_of IS NULL OR split_total_cents IS NULL);
CREATE INDEX transactions_split_of ON transactions (tenant_id, split_of) WHERE split_of IS NOT NULL;

-- Remove a transaction a person typed in (and its split parts).
CREATE FUNCTION lb_transaction_delete(p_id uuid)
  RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF lb_tenant() IS NULL THEN
    RAISE EXCEPTION 'no tenant' USING ERRCODE = 'insufficient_privilege';
  END IF;
  DELETE FROM transactions WHERE tenant_id = lb_tenant() AND id = p_id AND source = 'manual' AND split_of IS NULL;
  RETURN FOUND;
END
$$;

-- Undo a split: drop the other parts and give the original its whole amount back.
CREATE FUNCTION lb_transaction_unsplit(p_id uuid)
  RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF lb_tenant() IS NULL THEN
    RAISE EXCEPTION 'no tenant' USING ERRCODE = 'insufficient_privilege';
  END IF;
  DELETE FROM transactions WHERE tenant_id = lb_tenant() AND split_of = p_id;
  UPDATE transactions SET amount_cents = split_total_cents, split_total_cents = NULL
    WHERE tenant_id = lb_tenant() AND id = p_id AND split_total_cents IS NOT NULL;
  RETURN FOUND;
END
$$;

REVOKE ALL ON FUNCTION lb_transaction_delete, lb_transaction_unsplit FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lb_transaction_delete, lb_transaction_unsplit TO lb_app;

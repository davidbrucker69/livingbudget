-- 0018 RECURRING BILLS.
--
-- Bills are commitments of kind 'bill' (0002). This adds what the Bills screen needs:
-- an optional payee that a bill matches on the statement (to show a due date as paid and to
-- keep it out of the suggestions), suggestions a person dismissed, and a once-only mark for
-- each bill reminder email. A reminder names the bill and its due date, never an amount.

ALTER TABLE commitments ADD COLUMN match_payee text NULL;
ALTER TABLE commitments ADD CONSTRAINT commitments_match_payee_length CHECK (match_payee IS NULL OR char_length(match_payee) BETWEEN 1 AND 200);

-- A repeating charge someone said is not a bill. Keyed by the normalized payee.
CREATE TABLE bill_dismissals (
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  payee text NOT NULL,
  dismissed_by uuid NULL REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, payee),
  CONSTRAINT bill_dismissals_payee_length CHECK (char_length(payee) BETWEEN 1 AND 200)
);
SELECT lb_tenant_table('bill_dismissals', true);

CREATE TABLE bill_reminders (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  commitment_id uuid NOT NULL,
  due_on date NOT NULL,
  sent_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT bill_reminders_once UNIQUE (commitment_id, due_on),
  CONSTRAINT bill_reminders_commitment FOREIGN KEY (tenant_id, commitment_id) REFERENCES commitments (tenant_id, id)
);
SELECT lb_tenant_table('bill_reminders', true);
GRANT USAGE ON SEQUENCE bill_reminders_id_seq TO lb_app;

ALTER TABLE notification_prefs DROP CONSTRAINT notification_prefs_kind;
ALTER TABLE notification_prefs ADD CONSTRAINT notification_prefs_kind
  CHECK (kind IN ('checkup_ready', 'spending_alerts', 'bank_alerts', 'bill_reminders'));

-- Households with active bills, with their time zone, for the reminder pass.
CREATE FUNCTION lb_bill_tenants()
  RETURNS TABLE (tenant_id uuid, timezone text)
  LANGUAGE sql SECURITY DEFINER SET search_path = public STABLE AS $$
  SELECT t.id, t.timezone FROM tenants t
  WHERE EXISTS (SELECT 1 FROM commitments c WHERE c.tenant_id = t.id AND c.kind = 'bill' AND c.active)
  ORDER BY t.id
$$;
REVOKE ALL ON FUNCTION lb_bill_tenants FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lb_bill_tenants TO lb_app;

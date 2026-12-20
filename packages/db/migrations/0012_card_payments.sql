-- 0012 A payment received on a linked credit card that Plaid labels as a card payment, and that
-- is not yet paired with its outflow from checking. It is kept out of the budget (transfer) at
-- once, and stays open to pairing until the paying account's side arrives.
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS unpaired_card_payment boolean NOT NULL DEFAULT false;

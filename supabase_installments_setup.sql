-- Run this SQL in your Supabase Dashboard -> SQL Editor
-- Adds full database persistence for Handcash/Installment sales, accounts, and payment history.

-- 1. Add sale_type column to existing sales table
ALTER TABLE public.sales
ADD COLUMN IF NOT EXISTS sale_type TEXT NOT NULL DEFAULT 'handcash'
CHECK (sale_type IN ('handcash', 'installment'));

-- 2. Create installment_accounts table (1-to-1 with sales.id)
CREATE TABLE IF NOT EXISTS public.installment_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_id UUID NOT NULL UNIQUE REFERENCES public.sales(id) ON DELETE CASCADE,
  down_payment NUMERIC NOT NULL DEFAULT 0,
  total_financed NUMERIC NOT NULL DEFAULT 0,
  duration_months INTEGER NOT NULL DEFAULT 6 CHECK (duration_months > 0),
  monthly_amount NUMERIC NOT NULL DEFAULT 0,
  remaining_balance NUMERIC NOT NULL DEFAULT 0,
  customer_nid TEXT,
  guarantor_name TEXT,
  guarantor_phone TEXT,
  customer_address TEXT,
  installments_paid_count INTEGER NOT NULL DEFAULT 0,
  next_due_date DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Create installment_payments table (payment history log per installment account)
CREATE TABLE IF NOT EXISTS public.installment_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES public.installment_accounts(id) ON DELETE CASCADE,
  sale_id UUID NOT NULL REFERENCES public.sales(id) ON DELETE CASCADE,
  date DATE NOT NULL DEFAULT CURRENT_DATE,
  amount NUMERIC NOT NULL CHECK (amount > 0),
  note TEXT,
  receipt_no TEXT,
  timestamp BIGINT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. Indexes for fast ledger lookups
CREATE INDEX IF NOT EXISTS idx_installment_accounts_sale_id ON public.installment_accounts(sale_id);
CREATE INDEX IF NOT EXISTS idx_installment_payments_sale_id ON public.installment_payments(sale_id);
CREATE INDEX IF NOT EXISTS idx_installment_payments_account_id ON public.installment_payments(account_id);

-- 5. Enable Row Level Security and allow app access via the publishable key
-- (Matches your existing app tables, which use custom employee login without Supabase Auth JWTs.)
ALTER TABLE public.installment_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.installment_payments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow all on installment_accounts" ON public.installment_accounts;
CREATE POLICY "Allow all on installment_accounts"
  ON public.installment_accounts
  FOR ALL
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Allow all on installment_payments" ON public.installment_payments;
CREATE POLICY "Allow all on installment_payments"
  ON public.installment_payments
  FOR ALL
  USING (true)
  WITH CHECK (true);

-- 6. Reload PostgREST schema cache so the API recognizes the new column & tables immediately
NOTIFY pgrst, 'reload schema';

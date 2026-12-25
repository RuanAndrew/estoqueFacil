-- Etapa 4 — Clientes, fiado, contas a receber e pagamentos auditáveis
-- Migration incremental: não altera migrations anteriores.
-- Regra obrigatória: pagamento de dívida NÃO gera movimentação de estoque nem nova venda.
begin;

create type public.payment_method as enum ('dinheiro', 'pix', 'debito', 'credito', 'fiado', 'outro');
create type public.receivable_status as enum ('open', 'partially_paid', 'paid', 'canceled');

create table public.customers (
  id           uuid primary key default gen_random_uuid(),
  nome         text not null check (btrim(nome) <> ''),
  telefone     text,
  observacoes  text,
  credit_limit numeric(12,2) check (credit_limit is null or credit_limit >= 0),
  ativo        boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index customers_nome_idx on public.customers (lower(nome));

create trigger customers_set_updated_at
  before update on public.customers
  for each row execute function public.set_updated_at();

alter table public.stock_transactions
  add column customer_id uuid references public.customers (id),
  add column payment_method public.payment_method;

create table public.receivables (
  id              uuid primary key default gen_random_uuid(),
  transaction_id  uuid not null unique references public.stock_transactions (id),
  customer_id     uuid not null references public.customers (id),
  original_amount numeric(12,2) not null check (original_amount > 0),
  paid_amount     numeric(12,2) not null default 0 check (paid_amount >= 0),
  due_date        date,
  status          public.receivable_status not null default 'open',
  notes           text,
  created_by      uuid not null references public.profiles (id),
  created_at      timestamptz not null default now(),
  constraint receivables_paid_le_original check (paid_amount <= original_amount)
);
create index receivables_customer_idx on public.receivables (customer_id, status);
create index receivables_status_idx on public.receivables (status, due_date);

create table public.receivable_payments (
  id             uuid primary key default gen_random_uuid(),
  request_id     uuid not null unique,
  receivable_id  uuid not null references public.receivables (id),
  amount         numeric(12,2) not null check (amount > 0),
  payment_method public.payment_method not null check (payment_method <> 'fiado'),
  notes          text,
  created_by     uuid not null references public.profiles (id),
  created_at     timestamptz not null default now(),
  reversed_at    timestamptz,
  reversed_by    uuid references public.profiles (id),
  reverse_reason text,
  constraint receivable_payments_reverse_consistent check (
    (reversed_at is null) = (reversed_by is null)
    and (reversed_at is null or btrim(coalesce(reverse_reason, '')) <> '')
  )
);
create index receivable_payments_receivable_idx on public.receivable_payments (receivable_id, created_at desc);

-- RLS e privilégios
alter table public.customers enable row level security;
alter table public.receivables enable row level security;
alter table public.receivable_payments enable row level security;

create policy customers_select on public.customers
  for select to authenticated using (public.is_staff());
create policy customers_insert on public.customers
  for insert to authenticated with check (public.is_staff());
create policy customers_update on public.customers
  for update to authenticated using (public.is_staff()) with check (public.is_staff());

create policy receivables_select on public.receivables
  for select to authenticated using (public.is_staff());
create policy receivable_payments_select on public.receivable_payments
  for select to authenticated using (public.is_staff());

revoke all on public.customers, public.receivables, public.receivable_payments
  from public, anon, authenticated;
grant select, insert, update on public.customers to authenticated;
grant select on public.receivables, public.receivable_payments to authenticated;

-- RPC: cria conta a receber para uma venda fiada existente
create function public.create_receivable_for_sale(
  p_transaction_id uuid,
  p_customer_id uuid,
  p_due_date date default null,
  p_notes text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_tx       public.stock_transactions%rowtype;
  v_customer public.customers%rowtype;
  v_id       uuid;
begin
  if not public.is_staff() then
    raise exception 'Acesso negado' using errcode = '42501';
  end if;

  select * into v_tx from public.stock_transactions where id = p_transaction_id for update;
  if not found or v_tx.type <> 'sale' or v_tx.status = 'canceled' then
    raise exception 'Venda não encontrada ou cancelada' using errcode = 'P0002';
  end if;

  select * into v_customer from public.customers where id = p_customer_id and ativo;
  if not found then
    raise exception 'Cliente não encontrado ou inativo' using errcode = 'P0002';
  end if;

  update public.stock_transactions
     set customer_id = p_customer_id,
         payment_method = 'fiado'
   where id = p_transaction_id;

  insert into public.receivables (
    transaction_id, customer_id, original_amount, due_date, notes, created_by
  ) values (
    p_transaction_id, p_customer_id, v_tx.total, p_due_date, nullif(btrim(p_notes), ''), auth.uid()
  ) returning id into v_id;

  return v_id;
end;
$$;

-- RPC: registra pagamento parcial ou total (NÃO mexe em estoque)
create function public.register_receivable_payment(
  p_receivable_id uuid,
  p_request_id uuid,
  p_amount numeric,
  p_payment_method public.payment_method,
  p_notes text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_rec      public.receivables%rowtype;
  v_existing public.receivable_payments%rowtype;
  v_new_paid numeric(12,2);
  v_status   public.receivable_status;
  v_id       uuid;
begin
  if not public.is_staff() then
    raise exception 'Acesso negado' using errcode = '42501';
  end if;
  if p_request_id is null or p_amount is null or p_amount <= 0 then
    raise exception 'Informe um valor maior que zero' using errcode = '22023';
  end if;
  if p_payment_method = 'fiado' then
    raise exception 'Pagamento de dívida não pode ser fiado' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_request_id::text, 0));

  select * into v_existing from public.receivable_payments where request_id = p_request_id;
  if found then
    return v_existing.id;
  end if;

  select * into v_rec from public.receivables where id = p_receivable_id for update;
  if not found then
    raise exception 'Conta a receber não encontrada' using errcode = 'P0002';
  end if;
  if v_rec.status in ('canceled', 'paid') then
    raise exception 'Esta conta já está quitada ou cancelada' using errcode = '22023';
  end if;

  v_new_paid := round((v_rec.paid_amount + p_amount)::numeric, 2);
  if v_new_paid > v_rec.original_amount then
    raise exception 'Valor excede o saldo devedor' using errcode = '23514';
  end if;

  v_status := case when v_new_paid = v_rec.original_amount then 'paid' else 'partially_paid' end;

  insert into public.receivable_payments (
    request_id, receivable_id, amount, payment_method, notes, created_by
  ) values (
    p_request_id, p_receivable_id, round(p_amount::numeric, 2), p_payment_method,
    nullif(btrim(p_notes), ''), auth.uid()
  ) returning id into v_id;

  update public.receivables
     set paid_amount = v_new_paid,
         status = v_status
   where id = p_receivable_id;

  return v_id;
end;
$$;

-- RPC: estorno auditável de pagamento (preserva registro original)
create function public.reverse_receivable_payment(
  p_payment_id uuid,
  p_reason text
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_pay      public.receivable_payments%rowtype;
  v_rec      public.receivables%rowtype;
  v_reason   text;
  v_new_paid numeric(12,2);
  v_status   public.receivable_status;
begin
  if not public.is_staff() then
    raise exception 'Acesso negado' using errcode = '42501';
  end if;
  v_reason := btrim(coalesce(p_reason, ''));
  if v_reason = '' then
    raise exception 'Informe o motivo do estorno' using errcode = '22023';
  end if;

  select * into v_pay from public.receivable_payments where id = p_payment_id for update;
  if not found then
    raise exception 'Pagamento não encontrado' using errcode = 'P0002';
  end if;
  if v_pay.reversed_at is not null then
    raise exception 'Pagamento já estornado' using errcode = '22023';
  end if;

  select * into v_rec from public.receivables where id = v_pay.receivable_id for update;
  v_new_paid := greatest(0, v_rec.paid_amount - v_pay.amount);
  v_status := case
    when v_rec.status = 'canceled' then 'canceled'
    when v_new_paid = 0 then 'open'
    else 'partially_paid'
  end;

  update public.receivable_payments
     set reversed_at = now(),
         reversed_by = auth.uid(),
         reverse_reason = v_reason
   where id = p_payment_id;

  update public.receivables
     set paid_amount = v_new_paid,
         status = v_status
   where id = v_rec.id;
end;
$$;

revoke all on function
  public.create_receivable_for_sale(uuid, uuid, date, text),
  public.register_receivable_payment(uuid, uuid, numeric, public.payment_method, text),
  public.reverse_receivable_payment(uuid, text)
  from public, anon;

grant execute on function
  public.create_receivable_for_sale(uuid, uuid, date, text),
  public.register_receivable_payment(uuid, uuid, numeric, public.payment_method, text),
  public.reverse_receivable_payment(uuid, text)
  to authenticated;

commit;

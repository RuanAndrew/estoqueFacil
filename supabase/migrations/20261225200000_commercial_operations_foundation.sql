-- Etapa 2 — Fundação das operações comerciais
-- Migration incremental: não altera migrations anteriores.
-- Preserva integralmente registros antigos de stock_movements (transaction_item_id NULL)
-- e protege tanto batch_id IS NOT NULL quanto transaction_item_id IS NOT NULL.
begin;

-- =====================================================================
-- 1. Enums
-- =====================================================================
create type public.transaction_type as enum ('sale', 'purchase');
create type public.transaction_status as enum ('completed', 'partially_canceled', 'canceled');

-- =====================================================================
-- 2. Tabelas comerciais
-- =====================================================================
create table public.stock_transactions (
  id             uuid primary key default gen_random_uuid(),
  request_id     uuid not null unique,
  type           public.transaction_type not null,
  status         public.transaction_status not null default 'completed',
  subtotal       numeric(12,2) not null default 0 check (subtotal >= 0),
  discount_total numeric(12,2) not null default 0 check (discount_total >= 0),
  total          numeric(12,2) not null default 0 check (total >= 0),
  notes          text,
  created_by     uuid not null references public.profiles (id),
  created_at     timestamptz not null default now(),
  canceled_by    uuid references public.profiles (id),
  canceled_at    timestamptz,
  cancel_reason  text,
  constraint stock_transactions_total_consistent
    check (total = subtotal - discount_total),
  constraint stock_transactions_cancel_consistent
    check (
      (canceled_at is null) = (canceled_by is null)
      and (canceled_at is null or btrim(coalesce(cancel_reason, '')) <> '')
      and (status = 'canceled') = (canceled_at is not null)
    )
);
create index stock_transactions_date_idx on public.stock_transactions (created_at desc);
create index stock_transactions_type_date_idx on public.stock_transactions (type, created_at desc);

create table public.stock_transaction_items (
  id                    uuid primary key default gen_random_uuid(),
  transaction_id        uuid not null references public.stock_transactions (id),
  product_id            uuid not null references public.products (id),
  product_name_snapshot text not null check (btrim(product_name_snapshot) <> ''),
  input_quantity        integer not null check (input_quantity > 0),
  input_unit_name       text not null default 'un.' check (btrim(input_unit_name) <> ''),
  conversion_factor     integer not null default 1 check (conversion_factor > 0),
  base_quantity         integer not null check (base_quantity > 0),
  suggested_unit_price  numeric(12,2) not null check (suggested_unit_price >= 0),
  effective_unit_price  numeric(12,2) not null check (effective_unit_price >= 0),
  discount_amount       numeric(12,2) not null default 0 check (discount_amount >= 0),
  line_total            numeric(12,2) not null check (line_total >= 0),
  canceled_at           timestamptz,
  created_at            timestamptz not null default now(),
  constraint stock_transaction_items_qty_consistent
    check (base_quantity = input_quantity * conversion_factor),
  constraint stock_transaction_items_product_uniq
    unique (transaction_id, product_id)
);
create index stock_transaction_items_tx_idx on public.stock_transaction_items (transaction_id);
create index stock_transaction_items_product_idx on public.stock_transaction_items (product_id);

-- Vínculo opcional em stock_movements (compatível com histórico anterior)
alter table public.stock_movements
  add column transaction_item_id uuid references public.stock_transaction_items (id);
create unique index movements_transaction_item_uniq
  on public.stock_movements (transaction_item_id)
  where transaction_item_id is not null;

-- =====================================================================
-- 3. RLS e privilégios (escritas somente via RPC)
-- =====================================================================
alter table public.stock_transactions enable row level security;
alter table public.stock_transaction_items enable row level security;

create policy stock_transactions_select on public.stock_transactions
  for select to authenticated using (public.is_staff());
create policy stock_transaction_items_select on public.stock_transaction_items
  for select to authenticated using (public.is_staff());

revoke all on public.stock_transactions, public.stock_transaction_items
  from public, anon, authenticated;
grant select on public.stock_transactions, public.stock_transaction_items
  to authenticated;

-- =====================================================================
-- 4. Proteção dupla: batch_id IS NOT NULL OU transaction_item_id IS NOT NULL
-- =====================================================================
create or replace function public.update_movement(
  p_movement_id uuid,
  p_quantity integer,
  p_description text default null,
  p_direction public.movement_direction default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_mov       public.stock_movements%rowtype;
  v_stock     integer;
  v_new_dir   public.movement_direction;
  v_new_stock integer;
begin
  if not public.is_staff() then
    raise exception 'Acesso negado' using errcode = '42501';
  end if;
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'Quantidade deve ser maior que zero' using errcode = '22023';
  end if;

  select * into v_mov from public.stock_movements where id = p_movement_id;
  if not found then
    raise exception 'Movimentação não encontrada' using errcode = 'P0002';
  end if;
  if v_mov.batch_id is not null or v_mov.transaction_item_id is not null then
    raise exception 'Movimentação vinculada a uma operação comercial não pode ser editada individualmente.'
      using errcode = '22023';
  end if;

  select current_stock into v_stock from public.products where id = v_mov.product_id for update;
  select * into v_mov from public.stock_movements where id = p_movement_id for update;

  if v_mov.batch_id is not null or v_mov.transaction_item_id is not null then
    raise exception 'Movimentação vinculada a uma operação comercial não pode ser editada individualmente.'
      using errcode = '22023';
  end if;
  if v_mov.canceled_at is not null then
    raise exception 'Movimentação cancelada não pode ser editada' using errcode = '22023';
  end if;

  v_new_dir := v_mov.direction;
  if p_direction is not null and p_direction <> v_mov.direction then
    if v_mov.type not in ('adjustment', 'other') then
      raise exception 'Direção não pode ser alterada para este tipo' using errcode = '22023';
    end if;
    v_new_dir := p_direction;
  end if;

  if v_mov.type = 'other' and btrim(coalesce(p_description, '')) = '' then
    raise exception 'Descrição obrigatória para "outros"' using errcode = '22023';
  end if;

  v_new_stock := v_stock
    - public.movement_effect(v_mov.direction, v_mov.quantity)
    + public.movement_effect(v_new_dir, p_quantity);
  if v_new_stock < 0 then
    raise exception 'A edição deixaria o estoque negativo' using errcode = '23514';
  end if;

  insert into public.stock_movement_revisions
    (movement_id, old_direction, old_quantity, old_description, changed_by)
  values (v_mov.id, v_mov.direction, v_mov.quantity, v_mov.description, auth.uid());

  update public.products set current_stock = v_new_stock where id = v_mov.product_id;

  update public.stock_movements
     set direction = v_new_dir,
         quantity = p_quantity,
         description = nullif(btrim(p_description), ''),
         updated_by = auth.uid(),
         updated_at = now()
   where id = v_mov.id;
end;
$$;

create or replace function public.cancel_movement(p_movement_id uuid, p_reason text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_mov       public.stock_movements%rowtype;
  v_stock     integer;
  v_new_stock integer;
begin
  if not public.is_staff() then
    raise exception 'Acesso negado' using errcode = '42501';
  end if;
  if btrim(coalesce(p_reason, '')) = '' then
    raise exception 'Informe o motivo do cancelamento' using errcode = '22023';
  end if;

  select * into v_mov from public.stock_movements where id = p_movement_id;
  if not found then
    raise exception 'Movimentação não encontrada' using errcode = 'P0002';
  end if;
  if v_mov.batch_id is not null or v_mov.transaction_item_id is not null then
    raise exception 'Movimentação vinculada a uma operação comercial deve ser cancelada pela operação completa.'
      using errcode = '22023';
  end if;

  select current_stock into v_stock from public.products where id = v_mov.product_id for update;
  select * into v_mov from public.stock_movements where id = p_movement_id for update;

  if v_mov.batch_id is not null or v_mov.transaction_item_id is not null then
    raise exception 'Movimentação vinculada a uma operação comercial deve ser cancelada pela operação completa.'
      using errcode = '22023';
  end if;
  if v_mov.canceled_at is not null then
    raise exception 'Movimentação já cancelada' using errcode = '22023';
  end if;

  v_new_stock := v_stock - public.movement_effect(v_mov.direction, v_mov.quantity);
  if v_new_stock < 0 then
    raise exception 'O cancelamento deixaria o estoque negativo' using errcode = '23514';
  end if;

  update public.products set current_stock = v_new_stock where id = v_mov.product_id;

  update public.stock_movements
     set canceled_at = now(), canceled_by = auth.uid(), cancel_reason = btrim(p_reason)
   where id = v_mov.id;
end;
$$;

-- =====================================================================
-- 5. RPCs atômicas para operações comerciais
-- =====================================================================
create function public.register_commercial_operation(
  p_type public.transaction_type,
  p_request_id uuid,
  p_items jsonb,
  p_notes text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_tx_id        uuid;
  v_existing_tx  public.stock_transactions%rowtype;
  v_dir          public.movement_direction;
  v_mov_type     public.movement_type;
  v_subtotal     numeric(12,2) := 0;
  v_discount_sum numeric(12,2) := 0;
  v_product      public.products%rowtype;
  v_item_id      uuid;
  v_base_qty     integer;
  v_unit_name    text;
  v_factor       integer;
  v_suggested    numeric(12,2);
  v_effective    numeric(12,2);
  v_discount     numeric(12,2);
  v_gross        numeric(12,2);
  v_line_total   numeric(12,2);
  r              record;
begin
  if not public.is_staff() then
    raise exception 'Acesso negado' using errcode = '42501';
  end if;
  if p_request_id is null or p_items is null
     or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0 then
    raise exception 'Operação sem itens' using errcode = '22023';
  end if;

  if exists (
    select 1
      from jsonb_to_recordset(p_items) as x(
        product_id uuid,
        input_quantity integer,
        conversion_factor integer,
        effective_unit_price numeric,
        discount_amount numeric
      )
     where x.product_id is null
        or x.input_quantity is null or x.input_quantity <= 0
        or coalesce(x.conversion_factor, 1) <= 0
        or (x.effective_unit_price is not null and x.effective_unit_price < 0)
        or coalesce(x.discount_amount, 0) < 0
  ) then
    raise exception 'Itens inválidos na operação' using errcode = '22023';
  end if;

  if exists (
    select 1
      from jsonb_to_recordset(p_items) as x(product_id uuid)
     group by x.product_id
    having count(*) > 1
  ) then
    raise exception 'A operação contém produtos duplicados.' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_request_id::text, 0));

  select * into v_existing_tx
    from public.stock_transactions
   where request_id = p_request_id;
  if found then
    if v_existing_tx.status = 'canceled'
       or v_existing_tx.created_by <> auth.uid()
       or v_existing_tx.type <> p_type then
      raise exception 'Este envio já foi gravado antes. Confira o Histórico.'
        using errcode = '22023';
    end if;
    return v_existing_tx.id;
  end if;

  if p_type = 'sale' then
    v_dir := 'out';
    v_mov_type := 'sale';
  else
    v_dir := 'in';
    v_mov_type := 'purchase';
  end if;

  insert into public.stock_transactions
    (request_id, type, status, subtotal, discount_total, total, notes, created_by)
  values
    (p_request_id, p_type, 'completed', 0, 0, 0, nullif(btrim(p_notes), ''), auth.uid())
  returning id into v_tx_id;

  -- ordem fixa por product_id para evitar deadlock entre operações concorrentes
  for r in
    select product_id,
           input_quantity,
           nullif(btrim(input_unit_name), '') as input_unit_name,
           coalesce(conversion_factor, 1) as conversion_factor,
           effective_unit_price,
           coalesce(discount_amount, 0)::numeric(12,2) as discount_amount
      from jsonb_to_recordset(p_items) as x(
        product_id uuid,
        input_quantity integer,
        input_unit_name text,
        conversion_factor integer,
        effective_unit_price numeric,
        discount_amount numeric
      )
     order by product_id
  loop
    select * into v_product
      from public.products
     where id = r.product_id
     for update;
    if not found or not v_product.ativo then
      raise exception 'Produto não encontrado ou inativo' using errcode = 'P0002';
    end if;

    v_unit_name := coalesce(r.input_unit_name, 'un.');
    v_factor := r.conversion_factor;
    v_base_qty := r.input_quantity * v_factor;

    if v_dir = 'out' and v_product.current_stock < v_base_qty then
      raise exception 'Estoque insuficiente (disponível: %)', v_product.current_stock
        using errcode = '23514';
    end if;

    v_suggested := case when p_type = 'sale' then v_product.sale_price else v_product.purchase_price end;
    v_effective := round(coalesce(r.effective_unit_price, v_suggested)::numeric, 2);
    v_discount := round(r.discount_amount::numeric, 2);
    v_gross := round((v_base_qty * v_effective)::numeric, 2);

    if v_discount > v_gross then
      raise exception 'Desconto maior que o valor do item' using errcode = '22023';
    end if;
    v_line_total := v_gross - v_discount;

    insert into public.stock_transaction_items (
      transaction_id, product_id, product_name_snapshot,
      input_quantity, input_unit_name, conversion_factor, base_quantity,
      suggested_unit_price, effective_unit_price, discount_amount, line_total
    ) values (
      v_tx_id, v_product.id, v_product.nome,
      r.input_quantity, v_unit_name, v_factor, v_base_qty,
      v_suggested, v_effective, v_discount, v_line_total
    ) returning id into v_item_id;

    update public.products
       set current_stock = v_product.current_stock + public.movement_effect(v_dir, v_base_qty)
     where id = v_product.id;

    insert into public.stock_movements (
      product_id, type, direction, quantity, description, created_by,
      unit_purchase_price, unit_sale_price, transaction_item_id
    ) values (
      v_product.id, v_mov_type, v_dir, v_base_qty, nullif(btrim(p_notes), ''), auth.uid(),
      v_product.purchase_price, v_product.sale_price, v_item_id
    );

    v_subtotal := v_subtotal + v_gross;
    v_discount_sum := v_discount_sum + v_discount;
  end loop;

  update public.stock_transactions
     set subtotal = v_subtotal,
         discount_total = v_discount_sum,
         total = v_subtotal - v_discount_sum
   where id = v_tx_id;

  return v_tx_id;
end;
$$;

create function public.cancel_commercial_operation(
  p_transaction_id uuid,
  p_reason text
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_tx        public.stock_transactions%rowtype;
  v_reason    text;
  v_mov       record;
  v_stock     integer;
  v_new_stock integer;
begin
  if not public.is_staff() then
    raise exception 'Acesso negado' using errcode = '42501';
  end if;
  if p_transaction_id is null then
    raise exception 'Operação inválida' using errcode = '22023';
  end if;
  v_reason := btrim(coalesce(p_reason, ''));
  if v_reason = '' then
    raise exception 'Informe o motivo do cancelamento' using errcode = '22023';
  end if;

  select * into v_tx from public.stock_transactions where id = p_transaction_id for update;
  if not found then
    raise exception 'Operação não encontrada' using errcode = 'P0002';
  end if;
  if v_tx.status = 'canceled' then
    raise exception 'Operação já cancelada' using errcode = '22023';
  end if;

  for v_mov in
    select m.id, m.product_id, m.direction, m.quantity, m.transaction_item_id
      from public.stock_movements m
      join public.stock_transaction_items i on i.id = m.transaction_item_id
     where i.transaction_id = p_transaction_id
       and m.canceled_at is null
     order by m.product_id
  loop
    select current_stock into v_stock
      from public.products
     where id = v_mov.product_id
     for update;

    v_new_stock := v_stock - public.movement_effect(v_mov.direction, v_mov.quantity);
    if v_new_stock < 0 then
      raise exception 'O cancelamento deixaria o estoque negativo' using errcode = '23514';
    end if;

    update public.products
       set current_stock = v_new_stock
     where id = v_mov.product_id;

    update public.stock_movements
       set canceled_at = now(),
           canceled_by = auth.uid(),
           cancel_reason = v_reason
     where id = v_mov.id;

    update public.stock_transaction_items
       set canceled_at = now()
     where id = v_mov.transaction_item_id;
  end loop;

  update public.stock_transactions
     set status = 'canceled',
         canceled_at = now(),
         canceled_by = auth.uid(),
         cancel_reason = v_reason
   where id = p_transaction_id;
end;
$$;

revoke all on function
  public.register_commercial_operation(public.transaction_type, uuid, jsonb, text),
  public.cancel_commercial_operation(uuid, text)
  from public, anon;

grant execute on function
  public.register_commercial_operation(public.transaction_type, uuid, jsonb, text),
  public.cancel_commercial_operation(uuid, text)
  to authenticated;

commit;

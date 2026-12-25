-- Etapa 5 — Inventário físico com bloqueio temporário por produto
-- Migration incremental: não altera migrations anteriores.
-- Sem reconciliação automática; bloqueia apenas o produto em contagem (sob FOR UPDATE).
-- Não implementa cálculo definitivo de lucro/margem (aguarda validação contábil).
begin;

create type public.inventory_count_status as enum ('open', 'completed', 'canceled');

create table public.inventory_counts (
  id                     uuid primary key default gen_random_uuid(),
  product_id             uuid not null references public.products (id),
  status                 public.inventory_count_status not null default 'open',
  expected_stock         integer not null check (expected_stock >= 0),
  counted_stock          integer check (counted_stock is null or counted_stock >= 0),
  difference             integer,
  reason                 text,
  started_by             uuid not null references public.profiles (id),
  started_at             timestamptz not null default now(),
  expires_at             timestamptz not null,
  finished_by            uuid references public.profiles (id),
  finished_at            timestamptz,
  adjustment_movement_id uuid references public.stock_movements (id),
  constraint inventory_counts_finish_consistent check (
    (status = 'open' and finished_at is null and finished_by is null)
    or (status in ('completed', 'canceled') and finished_at is not null and finished_by is not null)
  ),
  constraint inventory_counts_cancel_needs_reason check (
    status <> 'canceled' or btrim(coalesce(reason, '')) <> ''
  )
);

-- Garante no máximo uma contagem aberta por produto
create unique index inventory_counts_one_open_uniq
  on public.inventory_counts (product_id)
  where status = 'open';
create index inventory_counts_status_idx
  on public.inventory_counts (status, started_at desc);

alter table public.inventory_counts enable row level security;

create policy inventory_counts_select on public.inventory_counts
  for select to authenticated using (public.is_staff());

revoke all on public.inventory_counts from public, anon, authenticated;
grant select on public.inventory_counts to authenticated;

-- Helper interno: deve ser chamado SEMPRE após SELECT ... FROM products FOR UPDATE
create function public.assert_product_not_in_inventory_count(p_product_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select 1
      from public.inventory_counts
     where product_id = p_product_id
       and status = 'open'
       and expires_at > now()
  ) then
    raise exception 'Produto em contagem de inventário. Finalize ou cancele a contagem antes de movimentar.'
      using errcode = '22023';
  end if;
end;
$$;
revoke all on function public.assert_product_not_in_inventory_count(uuid) from public, anon, authenticated;

-- Inicia contagem e bloqueia o produto
create function public.start_inventory_count(
  p_product_id uuid,
  p_duration_hours integer default 4
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_product public.products%rowtype;
  v_hours   integer;
  v_id      uuid;
begin
  if not public.is_staff() then
    raise exception 'Acesso negado' using errcode = '42501';
  end if;
  v_hours := greatest(1, least(24, coalesce(p_duration_hours, 4)));

  select * into v_product from public.products where id = p_product_id for update;
  if not found or not v_product.ativo then
    raise exception 'Produto não encontrado ou inativo' using errcode = 'P0002';
  end if;

  if exists (
    select 1 from public.inventory_counts
     where product_id = p_product_id and status = 'open'
  ) then
    raise exception 'Já existe uma contagem aberta para este produto.'
      using errcode = '22023';
  end if;

  insert into public.inventory_counts (
    product_id, status, expected_stock, started_by, expires_at
  ) values (
    p_product_id, 'open', v_product.current_stock, auth.uid(),
    now() + make_interval(hours => v_hours)
  ) returning id into v_id;

  return v_id;
end;
$$;

-- Conclui contagem; cria movimentação de ajuste apenas se houver divergência
create function public.complete_inventory_count(
  p_count_id uuid,
  p_counted_stock integer,
  p_reason text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_count    public.inventory_counts%rowtype;
  v_product  public.products%rowtype;
  v_diff     integer;
  v_dir      public.movement_direction;
  v_mov_id   uuid;
begin
  if not public.is_staff() then
    raise exception 'Acesso negado' using errcode = '42501';
  end if;
  if p_counted_stock is null or p_counted_stock < 0 then
    raise exception 'Quantidade contada inválida' using errcode = '22023';
  end if;

  select * into v_count from public.inventory_counts where id = p_count_id;
  if not found then
    raise exception 'Contagem não encontrada' using errcode = 'P0002';
  end if;

  -- Ordem fixa de travas: products -> inventory_counts
  select * into v_product from public.products where id = v_count.product_id for update;
  select * into v_count from public.inventory_counts where id = p_count_id for update;

  if v_count.status <> 'open' then
    raise exception 'Esta contagem já foi encerrada.' using errcode = '22023';
  end if;

  v_diff := p_counted_stock - v_count.expected_stock;

  if v_diff <> 0 then
    v_dir := case when v_diff > 0 then 'in' else 'out' end;

    update public.products
       set current_stock = p_counted_stock
     where id = v_product.id;

    insert into public.stock_movements (
      product_id, type, direction, quantity, description, created_by,
      unit_purchase_price, unit_sale_price
    ) values (
      v_product.id,
      'adjustment',
      v_dir,
      abs(v_diff),
      coalesce(nullif(btrim(p_reason), ''), 'Ajuste de inventário'),
      auth.uid(),
      v_product.purchase_price,
      v_product.sale_price
    ) returning id into v_mov_id;
  end if;

  update public.inventory_counts
     set status = 'completed',
         counted_stock = p_counted_stock,
         difference = v_diff,
         reason = nullif(btrim(p_reason), ''),
         finished_by = auth.uid(),
         finished_at = now(),
         adjustment_movement_id = v_mov_id
   where id = p_count_id;

  return v_mov_id;
end;
$$;

-- Cancelamento auditado de contagem (libera o produto imediatamente)
create function public.cancel_inventory_count(
  p_count_id uuid,
  p_reason text
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_count  public.inventory_counts%rowtype;
  v_reason text;
begin
  if not public.is_staff() then
    raise exception 'Acesso negado' using errcode = '42501';
  end if;
  v_reason := btrim(coalesce(p_reason, ''));
  if v_reason = '' then
    raise exception 'Informe o motivo do cancelamento da contagem' using errcode = '22023';
  end if;

  select * into v_count from public.inventory_counts where id = p_count_id for update;
  if not found then
    raise exception 'Contagem não encontrada' using errcode = 'P0002';
  end if;
  if v_count.status <> 'open' then
    raise exception 'Esta contagem já foi encerrada.' using errcode = '22023';
  end if;

  update public.inventory_counts
     set status = 'canceled',
         reason = v_reason,
         finished_by = auth.uid(),
         finished_at = now()
   where id = p_count_id;
end;
$$;

-- Integra o bloqueio em register_movement (cobre também register_sale)
create or replace function public.register_movement(
  p_product_id uuid,
  p_type public.movement_type,
  p_quantity integer,
  p_direction public.movement_direction default null,
  p_description text default null,
  p_request_id uuid default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_fixed public.movement_direction;
  v_dir public.movement_direction;
  v_product public.products%rowtype;
  v_old public.stock_movements%rowtype;
  v_id uuid;
begin
  if not public.is_staff() then
    raise exception 'Acesso negado' using errcode = '42501';
  end if;
  if p_type = 'initial_balance' then
    raise exception 'Saldo inicial só é gerado no cadastro do produto' using errcode = '22023';
  end if;
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'Quantidade deve ser maior que zero' using errcode = '22023';
  end if;

  v_fixed := public.movement_direction_for(p_type);
  v_dir := coalesce(v_fixed, p_direction);
  if v_dir is null then
    raise exception 'Informe se o movimento é entrada ou saída' using errcode = '22023';
  end if;
  if v_fixed is not null and p_direction is not null and p_direction <> v_fixed then
    raise exception 'Direção incompatível com o tipo de movimento' using errcode = '22023';
  end if;

  select * into v_product from public.products where id = p_product_id for update;

  if p_request_id is not null then
    select * into v_old from public.stock_movements where request_id = p_request_id;
    if found then
      if v_old.canceled_at is null and v_old.created_by = auth.uid()
         and (v_old.product_id, v_old.type, v_old.direction, v_old.quantity)
             = (p_product_id, p_type, v_dir, p_quantity) then
        return v_old.id;
      end if;
      raise exception 'Este envio já foi gravado antes. Confira o Histórico.'
        using errcode = '22023';
    end if;
  end if;

  if v_product.id is null or not v_product.ativo then
    raise exception 'Produto não encontrado ou inativo' using errcode = 'P0002';
  end if;

  perform public.assert_product_not_in_inventory_count(p_product_id);

  if v_dir = 'out' and v_product.current_stock < p_quantity then
    raise exception 'Estoque insuficiente (disponível: %)', v_product.current_stock
      using errcode = '23514';
  end if;

  update public.products
     set current_stock = v_product.current_stock + public.movement_effect(v_dir, p_quantity)
   where id = p_product_id;

  insert into public.stock_movements
    (product_id, type, direction, quantity, description, created_by,
     unit_purchase_price, unit_sale_price, request_id)
  values
    (p_product_id, p_type, v_dir, p_quantity, nullif(btrim(p_description), ''), auth.uid(),
     v_product.purchase_price, v_product.sale_price, p_request_id)
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function
  public.start_inventory_count(uuid, integer),
  public.complete_inventory_count(uuid, integer, text),
  public.cancel_inventory_count(uuid, text)
  from public, anon;

grant execute on function
  public.start_inventory_count(uuid, integer),
  public.complete_inventory_count(uuid, integer, text),
  public.cancel_inventory_count(uuid, text)
  to authenticated;

commit;

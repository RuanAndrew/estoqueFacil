-- Etapa 1.5 — Hardening de register_sale, cancel_sale e proteção de operações em lote
-- Migration incremental: não altera migrations anteriores.
-- Preserva compatibilidade com vendas já registradas em stock_movements (batch_id).
begin;

-- 1. Bloqueia edição individual de movimentações vinculadas a operações comerciais (batch_id).
--    (Quando transaction_item_id for criado na Etapa 2, será adicionado ao mesmo guard.)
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
  if v_mov.batch_id is not null then
    raise exception 'Movimentação vinculada a uma venda em lote não pode ser editada individualmente.'
      using errcode = '22023';
  end if;

  select current_stock into v_stock from public.products where id = v_mov.product_id for update;
  select * into v_mov from public.stock_movements where id = p_movement_id for update;

  if v_mov.batch_id is not null then
    raise exception 'Movimentação vinculada a uma venda em lote não pode ser editada individualmente.'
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

-- 2. Bloqueia cancelamento individual de movimentações vinculadas a operações em lote.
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
  if v_mov.batch_id is not null then
    raise exception 'Movimentação vinculada a uma venda em lote deve ser cancelada pela operação completa.'
      using errcode = '22023';
  end if;

  select current_stock into v_stock from public.products where id = v_mov.product_id for update;
  select * into v_mov from public.stock_movements where id = p_movement_id for update;

  if v_mov.batch_id is not null then
    raise exception 'Movimentação vinculada a uma venda em lote deve ser cancelada pela operação completa.'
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

-- 3. Hardening de register_sale:
--    - valida itens nulos, quantidade <= 0 e product_id duplicado antes de iniciar
--    - idempotência por lista canônica ordenada (sem colapso de chaves duplicadas)
--    - advisory lock por batch_id
--    - ordem fixa por product_id para evitar deadlock
create or replace function public.register_sale(p_items jsonb, p_batch_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  r          record;
  v_id       uuid;
  v_existing jsonb;
  v_incoming jsonb;
begin
  if not public.is_staff() then
    raise exception 'Acesso negado' using errcode = '42501';
  end if;
  if p_batch_id is null or p_items is null
     or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0 then
    raise exception 'Venda sem itens' using errcode = '22023';
  end if;

  if exists (
    select 1
      from jsonb_to_recordset(p_items) as x(product_id uuid, quantity integer)
     where x.product_id is null or x.quantity is null or x.quantity <= 0
  ) then
    raise exception 'Todos os itens devem ter produto e quantidade maior que zero'
      using errcode = '22023';
  end if;

  if exists (
    select 1
      from jsonb_to_recordset(p_items) as x(product_id uuid, quantity integer)
     group by x.product_id
    having count(*) > 1
  ) then
    raise exception 'A venda contém produtos duplicados. Agrupe as quantidades antes de enviar.'
      using errcode = '22023';
  end if;

  -- serializa tentativas concorrentes com o mesmo batch_id (register e cancel)
  perform pg_advisory_xact_lock(hashtextextended(p_batch_id::text, 0));

  if exists (select 1 from public.stock_movements where batch_id = p_batch_id) then
    select jsonb_agg(
             jsonb_build_object('product_id', product_id, 'quantity', quantity)
             order by product_id
           )
      into v_existing
      from public.stock_movements
     where batch_id = p_batch_id;

    select jsonb_agg(
             jsonb_build_object('product_id', product_id, 'quantity', quantity)
             order by product_id
           )
      into v_incoming
      from jsonb_to_recordset(p_items) as x(product_id uuid, quantity integer);

    if exists (
         select 1
           from public.stock_movements
          where batch_id = p_batch_id
            and (canceled_at is not null or created_by <> auth.uid())
       )
       or v_existing is distinct from v_incoming
    then
      raise exception 'Este envio já foi gravado antes. Confira o Histórico.'
        using errcode = '22023';
    end if;
    return;
  end if;

  -- ordem fixa por produto evita deadlock entre duas vendas simultâneas
  for r in
    select product_id, quantity
      from jsonb_to_recordset(p_items) as x(product_id uuid, quantity integer)
     order by product_id
  loop
    v_id := public.register_movement(r.product_id, 'sale', r.quantity);
    update public.stock_movements set batch_id = p_batch_id where id = v_id;
  end loop;
end;
$$;

-- 4. Hardening de cancel_sale:
--    - valida is_staff(), p_batch_id e p_reason
--    - usa o mesmo advisory lock de register_sale
--    - exige que o lote exista e ainda tenha itens não cancelados
--    - cancela diretamente respeitando ordem de travas (products -> stock_movements)
drop function if exists public.cancel_sale(uuid);

create function public.cancel_sale(
  p_batch_id uuid,
  p_reason text default 'Venda desfeita logo após o registro'
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_reason    text;
  v_mov       record;
  v_stock     integer;
  v_new_stock integer;
  v_total     integer;
  v_canceled  integer;
begin
  if not public.is_staff() then
    raise exception 'Acesso negado' using errcode = '42501';
  end if;
  if p_batch_id is null then
    raise exception 'Identificador da venda inválido' using errcode = '22023';
  end if;
  v_reason := btrim(coalesce(p_reason, ''));
  if v_reason = '' then
    raise exception 'Informe o motivo do cancelamento' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_batch_id::text, 0));

  select count(*), count(*) filter (where canceled_at is null)
    into v_total, v_canceled
    from public.stock_movements
   where batch_id = p_batch_id;

  if v_total = 0 then
    raise exception 'Venda não encontrada' using errcode = 'P0002';
  end if;
  if v_canceled = 0 then
    raise exception 'Venda já cancelada' using errcode = '22023';
  end if;

  for v_mov in
    select id, product_id, direction, quantity
      from public.stock_movements
     where batch_id = p_batch_id and canceled_at is null
     order by product_id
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
  end loop;
end;
$$;

revoke all on function public.cancel_sale(uuid, text) from public, anon;
grant execute on function public.cancel_sale(uuid, text) to authenticated;

commit;

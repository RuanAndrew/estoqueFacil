-- Correção dos bloqueadores P0 e P1 da revisão estática do patch.
-- Migration incremental: não altera migrations anteriores.
begin;

-- =====================================================================
-- P0: Bloqueio de inventário consistente e sem perda de estoque
-- =====================================================================
-- Enquanto a contagem estiver 'open', o produto permanece bloqueado mesmo após
-- expires_at (a gerente deve concluir ou cancelar explicitamente).
create or replace function public.assert_product_not_in_inventory_count(p_product_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select 1
      from public.inventory_counts
     where product_id = p_product_id
       and status = 'open'
  ) then
    raise exception 'Produto em contagem de inventário. Finalize ou cancele a contagem antes de movimentar.'
      using errcode = '22023';
  end if;
end;
$$;
revoke all on function public.assert_product_not_in_inventory_count(uuid) from public, anon, authenticated;

-- Concluir contagem valida que o saldo não mudou desde o início (evita sobrescrever saldo novo)
create or replace function public.complete_inventory_count(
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

  select * into v_product from public.products where id = v_count.product_id for update;
  select * into v_count from public.inventory_counts where id = p_count_id for update;

  if v_count.status <> 'open' then
    raise exception 'Esta contagem já foi encerrada.' using errcode = '22023';
  end if;
  if v_product.current_stock <> v_count.expected_stock then
    raise exception 'O saldo do produto mudou desde o início da contagem (esperado: %, atual: %). Cancele e inicie nova contagem.',
      v_count.expected_stock, v_product.current_stock
      using errcode = '22023';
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

-- =====================================================================
-- P0 + P1: register_movement bloqueia compra avulsa (centraliza CMP)
-- =====================================================================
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
  if p_type = 'purchase' then
    raise exception 'Compras devem ser registradas pela tela Nova compra para atualizar o custo médio.'
      using errcode = '22023';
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

-- =====================================================================
-- P0: Integra guard de inventário em update_movement e cancel_movement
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
  perform public.assert_product_not_in_inventory_count(v_mov.product_id);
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
  perform public.assert_product_not_in_inventory_count(v_mov.product_id);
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
-- P0: Guard de inventário em cancel_sale
-- =====================================================================
create or replace function public.cancel_sale(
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
    perform public.assert_product_not_in_inventory_count(v_mov.product_id);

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

-- =====================================================================
-- P1: CMP com desconto líquido em register_commercial_operation
-- =====================================================================
create or replace function public.register_commercial_operation(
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
  v_net_cost     numeric(14,4);
  v_new_stock    integer;
  v_new_avg_cost numeric(14,4);
  v_applied_cost numeric(14,4);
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

    perform public.assert_product_not_in_inventory_count(v_product.id);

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

    v_new_stock := v_product.current_stock + public.movement_effect(v_dir, v_base_qty);
    v_new_avg_cost := v_product.avg_unit_cost;
    v_applied_cost := null;

    if p_type = 'purchase' then
      -- Custo líquido unitário já descontando v_discount
      v_net_cost := round((v_line_total / v_base_qty)::numeric, 4);
      if v_product.current_stock = 0 then
        v_new_avg_cost := v_net_cost;
      elsif v_product.avg_unit_cost is not null then
        v_new_avg_cost := round(
          ((v_product.current_stock * v_product.avg_unit_cost) + v_line_total)
          / v_new_stock,
          4
        );
      end if;
    else
      v_applied_cost := v_product.avg_unit_cost;
    end if;

    insert into public.stock_transaction_items (
      transaction_id, product_id, product_name_snapshot,
      input_quantity, input_unit_name, conversion_factor, base_quantity,
      suggested_unit_price, effective_unit_price, discount_amount, line_total,
      applied_unit_cost
    ) values (
      v_tx_id, v_product.id, v_product.nome,
      r.input_quantity, v_unit_name, v_factor, v_base_qty,
      v_suggested, v_effective, v_discount, v_line_total,
      v_applied_cost
    ) returning id into v_item_id;

    update public.products
       set current_stock = v_new_stock,
           avg_unit_cost = v_new_avg_cost
     where id = v_product.id;

    if p_type = 'purchase' then
      insert into public.product_cost_history (
        product_id, transaction_item_id, old_stock, new_stock,
        old_avg_cost, new_avg_cost, event_type, created_by
      ) values (
        v_product.id, v_item_id, v_product.current_stock, v_new_stock,
        v_product.avg_unit_cost, v_new_avg_cost, 'purchase', auth.uid()
      );
    end if;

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

-- =====================================================================
-- P0 + P1: cancel_commercial_operation com guard de inventário,
--          reversão de CMP em compras e proteção de recebíveis em vendas
-- =====================================================================
create or replace function public.cancel_commercial_operation(
  p_transaction_id uuid,
  p_reason text
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_tx           public.stock_transactions%rowtype;
  v_rec          public.receivables%rowtype;
  v_reason       text;
  v_mov          record;
  v_product      public.products%rowtype;
  v_new_stock    integer;
  v_new_avg_cost numeric(14,4);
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

  -- Trata recebíveis vinculados a vendas fiadas
  select * into v_rec from public.receivables where transaction_id = p_transaction_id for update;
  if found and v_rec.status <> 'canceled' then
    if exists (
      select 1 from public.receivable_payments
       where receivable_id = v_rec.id and reversed_at is null
    ) then
      raise exception 'Esta venda possui pagamentos registrados. Estorne os pagamentos antes de cancelar a venda.'
        using errcode = '22023';
    end if;
    update public.receivables
       set status = 'canceled'
     where id = v_rec.id;
  end if;

  for v_mov in
    select m.id, m.product_id, m.direction, m.quantity, m.transaction_item_id,
           i.line_total
      from public.stock_movements m
      join public.stock_transaction_items i on i.id = m.transaction_item_id
     where i.transaction_id = p_transaction_id
       and m.canceled_at is null
     order by m.product_id
  loop
    select * into v_product
      from public.products
     where id = v_mov.product_id
     for update;

    perform public.assert_product_not_in_inventory_count(v_product.id);

    v_new_stock := v_product.current_stock - public.movement_effect(v_mov.direction, v_mov.quantity);
    if v_new_stock < 0 then
      raise exception 'O cancelamento deixaria o estoque negativo' using errcode = '23514';
    end if;

    v_new_avg_cost := v_product.avg_unit_cost;
    if v_tx.type = 'purchase' then
      if v_new_stock = 0 then
        v_new_avg_cost := null;
      elsif v_product.avg_unit_cost is not null then
        v_new_avg_cost := greatest(
          0,
          round(((v_product.current_stock * v_product.avg_unit_cost) - v_mov.line_total) / v_new_stock, 4)
        );
      end if;
    end if;

    update public.products
       set current_stock = v_new_stock,
           avg_unit_cost = v_new_avg_cost
     where id = v_product.id;

    if v_tx.type = 'purchase' then
      insert into public.product_cost_history (
        product_id, transaction_item_id, old_stock, new_stock,
        old_avg_cost, new_avg_cost, event_type, created_by
      ) values (
        v_product.id, v_mov.transaction_item_id, v_product.current_stock, v_new_stock,
        v_product.avg_unit_cost, v_new_avg_cost, 'purchase_canceled', auth.uid()
      );
    end if;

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

commit;

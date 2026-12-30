-- P2 — Integração atômica de fornecedor (compra) e cliente/fiado (venda) em register_commercial_operation.
-- Migration incremental: não altera migrations anteriores.
begin;

drop function if exists public.register_commercial_operation(
  public.transaction_type, uuid, jsonb, text
);

create function public.register_commercial_operation(
  p_type public.transaction_type,
  p_request_id uuid,
  p_items jsonb,
  p_notes text default null,
  p_supplier_id uuid default null,
  p_customer_id uuid default null,
  p_payment_method public.payment_method default null,
  p_due_date date default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_tx_id        uuid;
  v_existing_tx  public.stock_transactions%rowtype;
  v_dir          public.movement_direction;
  v_mov_type     public.movement_type;
  v_subtotal     numeric(12,2) := 0;
  v_discount_sum numeric(12,2) := 0;
  v_total        numeric(12,2) := 0;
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

  if p_type = 'sale' and p_payment_method = 'fiado' and p_customer_id is null then
    raise exception 'Selecione o cliente para registrar uma venda fiada.' using errcode = '22023';
  end if;
  if p_supplier_id is not null and not exists (
    select 1 from public.suppliers where id = p_supplier_id and ativo
  ) then
    raise exception 'Fornecedor não encontrado ou inativo' using errcode = 'P0002';
  end if;
  if p_customer_id is not null and not exists (
    select 1 from public.customers where id = p_customer_id and ativo
  ) then
    raise exception 'Cliente não encontrado ou inativo' using errcode = 'P0002';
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

  insert into public.stock_transactions (
    request_id, type, status, subtotal, discount_total, total,
    notes, supplier_id, customer_id, payment_method, created_by
  ) values (
    p_request_id, p_type, 'completed', 0, 0, 0,
    nullif(btrim(p_notes), ''),
    case when p_type = 'purchase' then p_supplier_id else null end,
    case when p_type = 'sale' then p_customer_id else null end,
    case when p_type = 'sale' then p_payment_method else null end,
    auth.uid()
  ) returning id into v_tx_id;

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

  v_total := v_subtotal - v_discount_sum;

  update public.stock_transactions
     set subtotal = v_subtotal,
         discount_total = v_discount_sum,
         total = v_total
   where id = v_tx_id;

  -- Criação atômica do recebível em vendas fiadas
  if p_type = 'sale' and p_payment_method = 'fiado' and v_total > 0 then
    insert into public.receivables (
      transaction_id, customer_id, original_amount, due_date, notes, created_by
    ) values (
      v_tx_id, p_customer_id, v_total, p_due_date, nullif(btrim(p_notes), ''), auth.uid()
    );
  end if;

  return v_tx_id;
end;
$$;

revoke all on function public.register_commercial_operation(
  public.transaction_type, uuid, jsonb, text, uuid, uuid, public.payment_method, date
) from public, anon;

grant execute on function public.register_commercial_operation(
  public.transaction_type, uuid, jsonb, text, uuid, uuid, public.payment_method, date
) to authenticated;

commit;

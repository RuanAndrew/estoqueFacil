-- Testes da fundação de operações comerciais (Etapa 2).
-- Pré-requisito: migration 20261225200000_commercial_operations_foundation.sql aplicada
-- e existir 1 gerente ativo em public.profiles.
-- Rode no SQL Editor. Tudo é desfeito pelo ROLLBACK final.
begin;

do $$
declare
  v_mgr      uuid;
  v_p1       uuid;
  v_p2       uuid;
  v_tx_buy   uuid;
  v_tx_sale  uuid;
  v_req_buy  uuid := gen_random_uuid();
  v_req_sale uuid := gen_random_uuid();
  v_mov      uuid;
  v_total    numeric(12,2);
  v_stock_1  integer;
  v_stock_2  integer;
begin
  select id into v_mgr from public.profiles where role = 'manager' and ativo limit 1;
  if v_mgr is null then
    raise exception 'Ative um gerente antes de testar';
  end if;

  perform set_config('request.jwt.claims',
    json_build_object('sub', v_mgr, 'role', 'authenticated')::text, true);
  set local role authenticated;

  v_p1 := public.create_product('Teste Op A ' || gen_random_uuid(), null, 10, 20, 0, 0, 'Fardo', 12);
  v_p2 := public.create_product('Teste Op B ' || gen_random_uuid(), null, 5, 12, 0, 10);

  -- 1. Compra agrupada com embalagem e custo efetivo diferente do cadastro
  v_tx_buy := public.register_commercial_operation(
    'purchase',
    v_req_buy,
    jsonb_build_array(
      jsonb_build_object(
        'product_id', v_p1,
        'input_quantity', 2,
        'input_unit_name', 'Fardo',
        'conversion_factor', 12,
        'effective_unit_price', 9.50
      )
    ),
    'Compra teste'
  );
  select current_stock into v_stock_1 from public.products where id = v_p1;
  assert v_stock_1 = 24, '2 fardos de 12 devem somar 24 un.';
  select total into v_total from public.stock_transactions where id = v_tx_buy;
  assert v_total = 228.00, '24 * 9.50 deve resultar em 228.00';

  -- 2. Idempotência por request_id
  assert public.register_commercial_operation(
    'purchase',
    v_req_buy,
    jsonb_build_array(
      jsonb_build_object('product_id', v_p1, 'input_quantity', 2, 'conversion_factor', 12)
    ),
    'Compra teste'
  ) = v_tx_buy, 'repetição deve retornar o mesmo transaction_id';

  -- 3. Venda agrupada com preço efetivo e desconto
  v_tx_sale := public.register_commercial_operation(
    'sale',
    v_req_sale,
    jsonb_build_array(
      jsonb_build_object('product_id', v_p1, 'input_quantity', 4, 'effective_unit_price', 18.00, 'discount_amount', 2.00),
      jsonb_build_object('product_id', v_p2, 'input_quantity', 3)
    ),
    'Venda teste'
  );
  select total into v_total from public.stock_transactions where id = v_tx_sale;
  assert v_total = 106.00, '(4*18 - 2) + (3*12) = 106.00';

  -- 4. Proteção contra edição/cancelamento individual
  select m.id into v_mov
    from public.stock_movements m
    join public.stock_transaction_items i on i.id = m.transaction_item_id
   where i.transaction_id = v_tx_sale
   limit 1;
  begin
    perform public.update_movement(v_mov, 1, 'tentativa');
    raise exception 'FALHOU: update_movement editou item comercial';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.cancel_movement(v_mov, 'tentativa');
    raise exception 'FALHOU: cancel_movement cancelou item comercial';
  exception when invalid_parameter_value then null; end;

  -- 5. Cancelamento da operação reverte estoque e preserva auditoria
  perform public.cancel_commercial_operation(v_tx_sale, 'Cancelamento de teste');
  select current_stock into v_stock_1 from public.products where id = v_p1;
  select current_stock into v_stock_2 from public.products where id = v_p2;
  assert v_stock_1 = 24 and v_stock_2 = 10, 'cancelamento deve restaurar saldo dos itens';
  assert exists (
    select 1 from public.stock_transactions
     where id = v_tx_sale and status = 'canceled' and cancel_reason = 'Cancelamento de teste'
  ), 'operação deve ficar marcada como cancelada';

  raise notice 'TODOS OS TESTES DA ETAPA 2 PASSARAM';
end;
$$;

rollback;

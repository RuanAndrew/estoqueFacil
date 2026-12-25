-- Testes de Custo Médio Ponderado Móvel (CMP) e bloqueio de inventário em operações comerciais.
-- Pré-requisito: migrations 20261225200000, 20261225220000 e 20261225230000 aplicadas e 1 gerente ativo.
-- Rode no SQL Editor. Tudo é desfeito pelo ROLLBACK final.
begin;

do $$
declare
  v_mgr      uuid;
  v_prod     uuid;
  v_tx_sale  uuid;
  v_count_id uuid;
  v_avg      numeric(14,4);
  v_applied  numeric(14,4);
begin
  select id into v_mgr from public.profiles where role = 'manager' and ativo limit 1;
  if v_mgr is null then
    raise exception 'Ative um gerente antes de testar';
  end if;

  perform set_config('request.jwt.claims',
    json_build_object('sub', v_mgr, 'role', 'authenticated')::text, true);
  set local role authenticated;

  -- Produto zerado
  v_prod := public.create_product('Teste CMP ' || gen_random_uuid(), null, 10, 20, 0, 0);

  -- 1. Primeira compra: 10 un. a R$ 10,00 -> avg = 10.0000
  perform public.register_commercial_operation(
    'purchase', gen_random_uuid(),
    jsonb_build_array(jsonb_build_object('product_id', v_prod, 'input_quantity', 10, 'effective_unit_price', 10.00))
  );
  select avg_unit_cost into v_avg from public.products where id = v_prod;
  assert v_avg = 10.0000, 'primeiro custo médio deveria ser 10.0000';

  -- 2. Segunda compra: 10 un. a R$ 14,00 -> avg = (100 + 140)/20 = 12.0000
  perform public.register_commercial_operation(
    'purchase', gen_random_uuid(),
    jsonb_build_array(jsonb_build_object('product_id', v_prod, 'input_quantity', 10, 'effective_unit_price', 14.00))
  );
  select avg_unit_cost into v_avg from public.products where id = v_prod;
  assert v_avg = 12.0000, 'novo custo médio deveria ser 12.0000';

  -- 3. Venda preserva applied_unit_cost = 12.0000
  v_tx_sale := public.register_commercial_operation(
    'sale', gen_random_uuid(),
    jsonb_build_array(jsonb_build_object('product_id', v_prod, 'input_quantity', 5, 'effective_unit_price', 20.00))
  );
  select applied_unit_cost into v_applied
    from public.stock_transaction_items
   where transaction_id = v_tx_sale and product_id = v_prod;
  assert v_applied = 12.0000, 'venda deve preservar snapshot do CMP';

  -- 4. Nova compra altera avg_unit_cost, mas NÃO altera venda anterior
  perform public.register_commercial_operation(
    'purchase', gen_random_uuid(),
    jsonb_build_array(jsonb_build_object('product_id', v_prod, 'input_quantity', 5, 'effective_unit_price', 20.00))
  );
  select applied_unit_cost into v_applied
    from public.stock_transaction_items
   where transaction_id = v_tx_sale and product_id = v_prod;
  assert v_applied = 12.0000, 'compra futura não pode reescrever custo da venda passada';

  -- 5. Operação comercial deve ser bloqueada se produto estiver em contagem
  v_count_id := public.start_inventory_count(v_prod, 4);
  begin
    perform public.register_commercial_operation(
      'sale', gen_random_uuid(),
      jsonb_build_array(jsonb_build_object('product_id', v_prod, 'input_quantity', 1))
    );
    raise exception 'FALHOU: venda comercial passou com produto em contagem';
  exception when invalid_parameter_value then null; end;

  perform public.cancel_inventory_count(v_count_id, 'Fim do teste');

  raise notice 'TODOS OS TESTES DE CMP E INVENTÁRIO PASSARAM';
end;
$$;

rollback;

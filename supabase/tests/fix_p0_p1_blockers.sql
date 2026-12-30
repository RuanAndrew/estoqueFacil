-- Testes das correções P0 e P1 (20261225250000_fix_p0_p1_blockers.sql).
-- Rode no SQL Editor após aplicar as migrations. Tudo é desfeito pelo ROLLBACK final.
begin;

do $$
declare
  v_mgr      uuid;
  v_prod     uuid;
  v_cust     uuid;
  v_tx_buy   uuid;
  v_tx_sale  uuid;
  v_rec      uuid;
  v_pay      uuid;
  v_count    uuid;
  v_avg      numeric(14,4);
begin
  select id into v_mgr from public.profiles where role = 'manager' and ativo limit 1;
  if v_mgr is null then
    raise exception 'Ative um gerente antes de testar';
  end if;

  perform set_config('request.jwt.claims',
    json_build_object('sub', v_mgr, 'role', 'authenticated')::text, true);
  set local role authenticated;

  v_prod := public.create_product('Teste P0P1 ' || gen_random_uuid(), null, 10, 20, 0, 0);

  -- 1. Compra avulsa via register_movement deve ser bloqueada
  begin
    perform public.register_movement(v_prod, 'purchase', 5);
    raise exception 'FALHOU: register_movement permitiu compra avulsa';
  exception when invalid_parameter_value then null; end;

  -- 2. CMP deve considerar desconto da compra: 10 * 10.00 - 20.00 = 80.00 -> avg = 8.0000
  perform public.register_commercial_operation(
    'purchase', gen_random_uuid(),
    jsonb_build_array(jsonb_build_object(
      'product_id', v_prod, 'input_quantity', 10,
      'effective_unit_price', 10.00, 'discount_amount', 20.00
    ))
  );
  select avg_unit_cost into v_avg from public.products where id = v_prod;
  assert v_avg = 8.0000, 'CMP deve considerar desconto líquido (8.0000)';

  -- 3. Segunda compra: 10 * 12.00 = 120.00 -> avg = (80 + 120) / 20 = 10.0000
  v_tx_buy := public.register_commercial_operation(
    'purchase', gen_random_uuid(),
    jsonb_build_array(jsonb_build_object(
      'product_id', v_prod, 'input_quantity', 10,
      'effective_unit_price', 12.00
    ))
  );
  select avg_unit_cost into v_avg from public.products where id = v_prod;
  assert v_avg = 10.0000, 'CMP após 2ª compra deveria ser 10.0000';

  -- 4. Cancelamento da 2ª compra reverte CMP para 8.0000
  perform public.cancel_commercial_operation(v_tx_buy, 'Cancelamento de compra');
  select avg_unit_cost into v_avg from public.products where id = v_prod;
  assert v_avg = 8.0000, 'CMP após cancelar 2ª compra deveria voltar para 8.0000';

  -- 5. Cancelamento de venda com pagamento ativo deve ser bloqueado
  insert into public.customers (nome) values ('Cliente P1') returning id into v_cust;
  v_tx_sale := public.register_commercial_operation(
    'sale', gen_random_uuid(),
    jsonb_build_array(jsonb_build_object('product_id', v_prod, 'input_quantity', 2, 'effective_unit_price', 20.00))
  );
  v_rec := public.create_receivable_for_sale(v_tx_sale, v_cust);
  v_pay := public.register_receivable_payment(v_rec, gen_random_uuid(), 10.00, 'pix');
  begin
    perform public.cancel_commercial_operation(v_tx_sale, 'tentativa com pagamento');
    raise exception 'FALHOU: cancelou venda com pagamento ativo';
  exception when invalid_parameter_value then null; end;

  -- Após estornar o pagamento, cancelar a venda deve cancelar o recebível
  perform public.reverse_receivable_payment(v_pay, 'Estorno teste');
  perform public.cancel_commercial_operation(v_tx_sale, 'Cancelamento após estorno');
  assert exists (
    select 1 from public.receivables where id = v_rec and status = 'canceled'
  ), 'recebível deve ser cancelado junto com a venda';

  -- 6. Contagem expirada ainda deve bloquear movimentação
  v_count := public.start_inventory_count(v_prod, 1);
  update public.inventory_counts set expires_at = now() - interval '1 hour' where id = v_count;
  begin
    perform public.register_movement(v_prod, 'sale', 1);
    raise exception 'FALHOU: contagem expirada liberou movimentação';
  exception when invalid_parameter_value then null; end;
  perform public.cancel_inventory_count(v_count, 'Encerramento teste');

  raise notice 'TODOS OS TESTES P0/P1 PASSARAM';
end;
$$;

rollback;

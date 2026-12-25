-- Testes de hardening de register_sale, cancel_sale e proteção de operações em lote.
-- Pré-requisito: migration 20261225190000_hardening_register_cancel_sale.sql aplicada
-- e existir 1 gerente ativo em public.profiles.
-- Rode no SQL Editor. Tudo é desfeito pelo ROLLBACK final.
begin;

do $$
declare
  v_mgr      uuid;
  v_p1       uuid;
  v_p2       uuid;
  v_mov      uuid;
  v_batch_1  uuid := gen_random_uuid();
  v_batch_2  uuid := gen_random_uuid();
  v_batch_3  uuid := gen_random_uuid();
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

  v_p1 := public.create_product('Teste Lote A ' || gen_random_uuid(), null, 5, 10, 0, 10);
  v_p2 := public.create_product('Teste Lote B ' || gen_random_uuid(), null, 8, 15, 0, 5);

  -- 1. Produto duplicado no mesmo lote deve falhar
  begin
    perform public.register_sale(
      jsonb_build_array(
        jsonb_build_object('product_id', v_p1, 'quantity', 1),
        jsonb_build_object('product_id', v_p1, 'quantity', 2)
      ),
      v_batch_2
    );
    raise exception 'FALHOU: produto duplicado em register_sale foi aceito';
  exception when invalid_parameter_value then null; end;

  -- 2. Falha em um item deve fazer rollback de toda a venda (atomicidade)
  begin
    perform public.register_sale(
      jsonb_build_array(
        jsonb_build_object('product_id', v_p1, 'quantity', 2),
        jsonb_build_object('product_id', v_p2, 'quantity', 99)
      ),
      v_batch_3
    );
    raise exception 'FALHOU: venda com item sem estoque foi aceita';
  exception when check_violation then null; end;

  select current_stock into v_stock_1 from public.products where id = v_p1;
  select current_stock into v_stock_2 from public.products where id = v_p2;
  assert v_stock_1 = 10 and v_stock_2 = 5, 'rollback deve preservar saldo dos dois produtos';

  -- 3. Venda válida com múltiplos itens
  perform public.register_sale(
    jsonb_build_array(
      jsonb_build_object('product_id', v_p1, 'quantity', 3),
      jsonb_build_object('product_id', v_p2, 'quantity', 2)
    ),
    v_batch_1
  );
  select current_stock into v_stock_1 from public.products where id = v_p1;
  select current_stock into v_stock_2 from public.products where id = v_p2;
  assert v_stock_1 = 7 and v_stock_2 = 3, 'venda deve baixar saldo de ambos os produtos';

  -- 4. Repetição idempotente com mesmo batch_id e mesmos itens não duplica baixa
  perform public.register_sale(
    jsonb_build_array(
      jsonb_build_object('product_id', v_p2, 'quantity', 2),
      jsonb_build_object('product_id', v_p1, 'quantity', 3)
    ),
    v_batch_1
  );
  select current_stock into v_stock_1 from public.products where id = v_p1;
  select current_stock into v_stock_2 from public.products where id = v_p2;
  assert v_stock_1 = 7 and v_stock_2 = 3, 'idempotência não deve duplicar baixa';

  -- 5. Mesmo batch_id com itens diferentes deve falhar
  begin
    perform public.register_sale(
      jsonb_build_array(
        jsonb_build_object('product_id', v_p1, 'quantity', 1)
      ),
      v_batch_1
    );
    raise exception 'FALHOU: mesmo batch_id com outros itens foi aceito';
  exception when invalid_parameter_value then null; end;

  -- 6. Edição/cancelamento individual de item em lote deve falhar
  select id into v_mov from public.stock_movements where batch_id = v_batch_1 limit 1;
  begin
    perform public.update_movement(v_mov, 1, 'tentativa direta');
    raise exception 'FALHOU: update_movement permitiu editar item em lote';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.cancel_movement(v_mov, 'tentativa direta');
    raise exception 'FALHOU: cancel_movement permitiu cancelar item em lote';
  exception when invalid_parameter_value then null; end;

  -- 7. cancel_sale em lote inexistente deve falhar
  begin
    perform public.cancel_sale(gen_random_uuid(), 'lote inexistente');
    raise exception 'FALHOU: cancel_sale aceitou lote inexistente';
  exception when no_data_found then null; end;

  -- 8. cancel_sale com motivo em branco deve falhar
  begin
    perform public.cancel_sale(v_batch_1, '   ');
    raise exception 'FALHOU: cancel_sale aceitou motivo em branco';
  exception when invalid_parameter_value then null; end;

  -- 9. cancel_sale válido devolve o saldo e preserva motivo
  perform public.cancel_sale(v_batch_1, 'Cancelamento de teste');
  select current_stock into v_stock_1 from public.products where id = v_p1;
  select current_stock into v_stock_2 from public.products where id = v_p2;
  assert v_stock_1 = 10 and v_stock_2 = 5, 'cancel_sale deve devolver saldo de todos os itens';
  assert exists (
    select 1 from public.stock_movements
     where batch_id = v_batch_1 and cancel_reason = 'Cancelamento de teste'
  ), 'cancel_sale deve gravar o motivo';

  -- 10. cancel_sale duplo deve falhar
  begin
    perform public.cancel_sale(v_batch_1, 'de novo');
    raise exception 'FALHOU: cancel_sale duplo foi aceito';
  exception when invalid_parameter_value then null; end;

  raise notice 'TODOS OS TESTES DE HARDENING PASSARAM';
end;
$$;

rollback;

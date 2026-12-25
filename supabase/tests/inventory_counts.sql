-- Testes de inventário físico com bloqueio temporário por produto (Etapa 5).
-- Pré-requisito: migration 20261225220000_inventory_counts.sql aplicada e 1 gerente ativo.
-- Rode no SQL Editor. Tudo é desfeito pelo ROLLBACK final.
begin;

do $$
declare
  v_mgr      uuid;
  v_p1       uuid;
  v_p2       uuid;
  v_count_1  uuid;
  v_count_2  uuid;
  v_mov_id   uuid;
  v_stock    integer;
begin
  select id into v_mgr from public.profiles where role = 'manager' and ativo limit 1;
  if v_mgr is null then
    raise exception 'Ative um gerente antes de testar';
  end if;

  perform set_config('request.jwt.claims',
    json_build_object('sub', v_mgr, 'role', 'authenticated')::text, true);
  set local role authenticated;

  v_p1 := public.create_product('Inv A ' || gen_random_uuid(), null, 5, 10, 0, 10);
  v_p2 := public.create_product('Inv B ' || gen_random_uuid(), null, 5, 10, 0, 8);

  -- 1. Inicia contagem em p1
  v_count_1 := public.start_inventory_count(v_p1, 4);

  -- 2. Segunda contagem aberta no mesmo produto deve falhar
  begin
    perform public.start_inventory_count(v_p1, 4);
    raise exception 'FALHOU: permitiu duas contagens abertas no mesmo produto';
  exception when invalid_parameter_value then null; end;

  -- 3. Movimentação em p1 deve ser bloqueada
  begin
    perform public.register_movement(v_p1, 'sale', 1);
    raise exception 'FALHOU: permitiu venda de produto em contagem';
  exception when invalid_parameter_value then null; end;

  -- 4. Outro produto (p2) continua livre
  perform public.register_movement(v_p2, 'sale', 2);
  select current_stock into v_stock from public.products where id = v_p2;
  assert v_stock = 6, 'p2 não deveria ser bloqueado pela contagem de p1';

  -- 5. Conclui contagem com divergência (10 -> 7) gera ajuste auditável
  v_mov_id := public.complete_inventory_count(v_count_1, 7, 'Falta encontrada na prateleira');
  assert v_mov_id is not null, 'divergência deve gerar movimentação de ajuste';
  select current_stock into v_stock from public.products where id = v_p1;
  assert v_stock = 7, 'saldo deve refletir quantidade contada';

  -- 6. Após encerrar, p1 volta a aceitar movimentações
  perform public.register_movement(v_p1, 'purchase', 3);
  select current_stock into v_stock from public.products where id = v_p1;
  assert v_stock = 10, 'p1 deveria aceitar compra após conclusão';

  -- 7. Contagem sem divergência não gera movimentação
  v_count_2 := public.start_inventory_count(v_p1, 4);
  v_mov_id := public.complete_inventory_count(v_count_2, 10, 'Confere');
  assert v_mov_id is null, 'contagem sem divergência não deve gerar movimentação';

  raise notice 'TODOS OS TESTES DE INVENTÁRIO PASSARAM';
end;
$$;

rollback;

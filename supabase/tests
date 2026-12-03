-- Testes das regras de estoque (seção 8.1 do plano).
-- Pré-requisito: existir 1 admin e 1 manager em public.profiles.
-- Rode no SQL Editor. Tudo é desfeito pelo ROLLBACK final.
begin;

do $$
declare
  v_admin uuid; v_mgr uuid; v_prod uuid; v_mov uuid; v_sale uuid;
  v_stock int; v_rows int;
begin
  select id into v_admin from public.profiles where role = 'admin'   and ativo limit 1;
  select id into v_mgr   from public.profiles where role = 'manager' and ativo limit 1;
  if v_admin is null or v_mgr is null then
    raise exception 'Crie um admin e um manager antes de testar';
  end if;

  -- age como gerente (RLS e privilégios valem para o role authenticated)
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_mgr, 'role', 'authenticated')::text, true);
  set local role authenticated;

  v_prod := public.create_product('Produto Teste', null, 5, 10, 5, 4);
  select current_stock into v_stock from public.products where id = v_prod;
  assert v_stock = 4, 'saldo inicial deveria ser 4';
  assert exists (select 1 from public.stock_movements
                 where product_id = v_prod and type = 'initial_balance'),
         'saldo inicial deveria gerar movimentação';

  perform public.register_movement(v_prod, 'purchase', 10);
  select current_stock into v_stock from public.products where id = v_prod;
  assert v_stock = 14, 'compra de 10 -> 14';

  v_sale := public.register_movement(v_prod, 'sale', 3);
  select current_stock into v_stock from public.products where id = v_prod;
  assert v_stock = 11, 'venda de 3 -> 11';

  begin
    perform public.register_movement(v_prod, 'sale', 999);
    raise exception 'FALHOU: venda acima do saldo não foi bloqueada';
  exception when check_violation then null; end;

  perform public.register_movement(v_prod, 'loss', 2);
  perform public.register_movement(v_prod, 'customer_return', 1);
  perform public.register_movement(v_prod, 'supplier_return', 1);
  select current_stock into v_stock from public.products where id = v_prod;
  assert v_stock = 9, 'perda -2, dev. cliente +1, dev. fornecedor -1 -> 9';

  -- direção obrigatória em ajuste
  begin
    perform public.register_movement(v_prod, 'adjustment', 1);
    raise exception 'FALHOU: ajuste sem direção foi aceito';
  exception when invalid_parameter_value then null; end;
  perform public.register_movement(v_prod, 'adjustment', 2, 'out', 'contagem');

  -- editar a venda de 3 para 5: saldo 7 -> 5
  perform public.update_movement(v_sale, 5, null);
  select current_stock into v_stock from public.products where id = v_prod;
  assert v_stock = 5, 'edição 3->5 deveria deixar saldo em 5';
  assert exists (select 1 from public.stock_movement_revisions where movement_id = v_sale),
         'edição deveria gerar revisão';

  -- cancelar a venda devolve 5
  perform public.cancel_movement(v_sale, 'lançada por engano');
  select current_stock into v_stock from public.products where id = v_prod;
  assert v_stock = 10, 'cancelamento deveria devolver 5';

  -- cancelar a compra de 10 deixaria o saldo negativo? 10 - 10 = 0, permitido
  select id into v_mov from public.stock_movements
   where product_id = v_prod and type = 'purchase';
  perform public.cancel_movement(v_mov, 'teste');
  begin
    perform public.cancel_movement(v_mov, 'de novo');
    raise exception 'FALHOU: cancelamento duplo aceito';
  exception when invalid_parameter_value then null; end;

  -- estoque mínimo
  assert exists (select 1 from public.low_stock_products where id = v_prod),
         'produto deveria estar em estoque baixo (0 <= 5)';

  -- escrita direta no saldo deve falhar
  begin
    update public.products set current_stock = 999 where id = v_prod;
    raise exception 'FALHOU: UPDATE direto em current_stock permitido';
  exception when insufficient_privilege then null; end;

  -- gerente não altera perfis
  update public.profiles set role = 'admin' where id = v_mgr;
  get diagnostics v_rows = row_count;
  assert v_rows = 0, 'gerente não deveria alterar perfis';

  -- sem DELETE
  begin
    delete from public.products where id = v_prod;
    raise exception 'FALHOU: DELETE em products permitido';
  exception when insufficient_privilege then null; end;

  raise notice 'TODOS OS TESTES PASSARAM';
end;
$$;

rollback;

-- Concorrência (manual, 2 sessões do SQL Editor, produto com saldo 5):
--   Sessão A: begin; select public.register_movement('<id>','sale',5);   -- não dê commit
--   Sessão B: select public.register_movement('<id>','sale',5);          -- fica esperando
--   Sessão A: commit;  -> B deve falhar com "Estoque insuficiente".

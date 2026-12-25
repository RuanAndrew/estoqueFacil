-- Rode no SQL Editor depois da migration. O ROLLBACK desfaz tudo.
begin;
do $$
declare
  v_mgr uuid; v_prod uuid; v_a uuid; v_b uuid; v_key uuid := gen_random_uuid();
begin
  select id into v_mgr from public.profiles where role = 'manager' and ativo limit 1;
  if v_mgr is null then raise exception 'Ative um gerente antes de testar'; end if;
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_mgr, 'role', 'authenticated')::text, true);
  set local role authenticated;

  v_prod := public.create_product('Teste envio ' || gen_random_uuid(), null, 1, 2, 0, 5);
  v_a := public.register_movement(v_prod, 'sale', 2, null, null, v_key);
  v_b := public.register_movement(v_prod, 'sale', 2, null, null, v_key);
  assert v_a = v_b, 'repetição deve devolver o mesmo lançamento';
  assert (select current_stock from public.products where id = v_prod) = 3,
    'saldo deve baixar uma única vez';

  begin
    perform public.register_movement(v_prod, 'sale', 1, null, null, v_key);
    raise exception 'FALHOU: mesmo envio com outros dados foi aceito';
  exception when invalid_parameter_value then null; end;
  raise notice 'TESTES PASSARAM';
end;
$$;
rollback;

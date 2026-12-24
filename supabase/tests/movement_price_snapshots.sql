-- Teste dos snapshots de preço por movimentação.
-- Pré-requisito: migration aplicada e existir um gerente ativo.
-- Rode no SQL Editor; o ROLLBACK remove os dados de teste.
begin;

do $$
declare
  v_manager uuid;
  v_product uuid;
  v_purchase_id uuid;
  v_sale_id uuid;
  v_stock integer;
  v_purchase_price numeric(12,2);
  v_sale_price numeric(12,2);
  v_profile_default text;
begin
  select id into v_manager
  from public.profiles
  where role = 'manager' and ativo
  limit 1;

  if v_manager is null then
    raise exception 'Crie ou selecione um gerente ativo antes de testar';
  end if;

  select column_default into v_profile_default
  from information_schema.columns
  where table_schema = 'public'
    and table_name = 'profiles'
    and column_name = 'ativo';
  assert v_profile_default = 'false', 'novos perfis devem nascer inativos';

  perform set_config('request.jwt.claims',
    json_build_object('sub', v_manager, 'role', 'authenticated')::text, true);
  set local role authenticated;

  v_product := public.create_product(
    'Teste snapshot ' || gen_random_uuid()::text,
    null, 12.34, 18.90, 0, 5
  );

  select unit_purchase_price, unit_sale_price
    into v_purchase_price, v_sale_price
  from public.stock_movements
  where product_id = v_product and type = 'initial_balance';
  assert v_purchase_price = 12.34 and v_sale_price = 18.90,
    'saldo inicial deve guardar os preços usados no cadastro';

  v_purchase_id := public.register_movement(v_product, 'purchase', 2);
  select unit_purchase_price, unit_sale_price
    into v_purchase_price, v_sale_price
  from public.stock_movements where id = v_purchase_id;
  assert v_purchase_price = 12.34 and v_sale_price = 18.90,
    'compra deve guardar a fotografia dos preços atuais';

  update public.products
    set purchase_price = 14.25, sale_price = 21.50
  where id = v_product;

  v_sale_id := public.register_movement(v_product, 'sale', 1);
  select unit_purchase_price, unit_sale_price
    into v_purchase_price, v_sale_price
  from public.stock_movements where id = v_sale_id;
  assert v_purchase_price = 14.25 and v_sale_price = 21.50,
    'venda deve guardar os novos preços do cadastro';

  -- A movimentação anterior não pode mudar quando o cadastro do produto muda.
  select unit_purchase_price, unit_sale_price
    into v_purchase_price, v_sale_price
  from public.stock_movements where id = v_purchase_id;
  assert v_purchase_price = 12.34 and v_sale_price = 18.90,
    'alterar o produto não pode reescrever snapshots anteriores';

  select current_stock into v_stock
  from public.products where id = v_product;
  assert v_stock = 6, 'movimentações de teste devem atualizar o saldo';

  raise notice 'TODOS OS TESTES DE SNAPSHOT PASSARAM';
end;
$$;

rollback;

-- Testes de clientes, fiado, contas a receber e estorno (Etapa 4).
-- Pré-requisito: migrations 20261225200000 e 20261225210000 aplicadas e 1 gerente ativo.
-- Rode no SQL Editor. Tudo é desfeito pelo ROLLBACK final.
begin;

do $$
declare
  v_mgr       uuid;
  v_prod      uuid;
  v_customer  uuid;
  v_tx        uuid;
  v_rec       uuid;
  v_pay_1     uuid;
  v_req_pay_1 uuid := gen_random_uuid();
  v_stock     integer;
  v_paid      numeric(12,2);
  v_status    public.receivable_status;
begin
  select id into v_mgr from public.profiles where role = 'manager' and ativo limit 1;
  if v_mgr is null then
    raise exception 'Ative um gerente antes de testar';
  end if;

  perform set_config('request.jwt.claims',
    json_build_object('sub', v_mgr, 'role', 'authenticated')::text, true);
  set local role authenticated;

  insert into public.customers (nome, telefone) values ('Cliente Teste Fiado', '81999990000')
    returning id into v_customer;

  v_prod := public.create_product('Bebida Fiado ' || gen_random_uuid(), null, 5, 20, 0, 10);
  v_tx := public.register_commercial_operation(
    'sale', gen_random_uuid(),
    jsonb_build_array(jsonb_build_object('product_id', v_prod, 'input_quantity', 3)),
    'Venda fiada'
  );

  v_rec := public.create_receivable_for_sale(v_tx, v_customer, current_date + 7, 'Combinado para 7 dias');
  select current_stock into v_stock from public.products where id = v_prod;
  assert v_stock = 7, 'venda fiada deve baixar o estoque';

  -- Pagamento parcial de R$ 20,00 (NÃO deve alterar estoque)
  v_pay_1 := public.register_receivable_payment(v_rec, v_req_pay_1, 20.00, 'pix', 'Entrada');
  select paid_amount, status into v_paid, v_status from public.receivables where id = v_rec;
  assert v_paid = 20.00 and v_status = 'partially_paid', 'status deve ser partially_paid';
  select current_stock into v_stock from public.products where id = v_prod;
  assert v_stock = 7, 'pagamento de dívida não pode alterar estoque';

  -- Idempotência do pagamento
  assert public.register_receivable_payment(v_rec, v_req_pay_1, 20.00, 'pix') = v_pay_1,
    'repetição deve retornar o mesmo pagamento';

  -- Estorno auditável
  perform public.reverse_receivable_payment(v_pay_1, 'Lançamento incorreto');
  select paid_amount, status into v_paid, v_status from public.receivables where id = v_rec;
  assert v_paid = 0 and v_status = 'open', 'estorno deve restaurar saldo devedor';

  raise notice 'TODOS OS TESTES DA ETAPA 4 PASSARAM';
end;
$$;

rollback;

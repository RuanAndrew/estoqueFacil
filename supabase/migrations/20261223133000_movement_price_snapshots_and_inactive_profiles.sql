-- EstoqueFácil — snapshots de preços e ativação segura de novos perfis
-- Compatível com o schema inicial do MVP.
-- Movimentações anteriores permanecem com preços NULL: não há fonte confiável
-- para reconstruir os valores históricos que vigoravam na data do lançamento.

begin;

-- Novas contas criadas via Supabase Auth não recebem acesso automaticamente.
-- O status das contas existentes não é alterado por esta migration.
alter table public.profiles
  alter column ativo set default false;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, nome, ativo)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'nome', ''), new.email, 'Usuário'),
    false
  );
  return new;
end;
$$;

-- Fotografia dos preços unitários no momento em que a movimentação é criada.
-- NULL representa registros anteriores à implantação desta funcionalidade.
alter table public.stock_movements
  add column unit_purchase_price numeric(12,2),
  add column unit_sale_price numeric(12,2),
  add constraint stock_movements_unit_prices_nonnegative check (
    (unit_purchase_price is null or unit_purchase_price >= 0)
    and (unit_sale_price is null or unit_sale_price >= 0)
  ),
  add constraint stock_movements_unit_prices_pair check (
    (unit_purchase_price is null) = (unit_sale_price is null)
  );

comment on column public.stock_movements.unit_purchase_price is
  'Preço unitário de compra cadastrado no produto no momento da movimentação. NULL indica histórico sem snapshot.';
comment on column public.stock_movements.unit_sale_price is
  'Preço unitário de venda cadastrado no produto no momento da movimentação. NULL indica histórico sem snapshot.';

-- O saldo inicial também recebe a fotografia dos preços usados na criação do produto.
create or replace function public.create_product(
  p_nome text,
  p_category_id uuid default null,
  p_purchase_price numeric default 0,
  p_sale_price numeric default 0,
  p_minimum_stock integer default 0,
  p_initial_quantity integer default 0,
  p_pack_name text default null,
  p_pack_size integer default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_purchase_price numeric(12,2);
  v_sale_price numeric(12,2);
begin
  if not public.is_staff() then
    raise exception 'Acesso negado' using errcode = '42501';
  end if;
  if coalesce(p_initial_quantity, 0) < 0 then
    raise exception 'Quantidade inicial inválida' using errcode = '22023';
  end if;

  insert into public.products
    (nome, category_id, purchase_price, sale_price, minimum_stock,
     current_stock, pack_name, pack_size)
  values
    (btrim(p_nome), p_category_id, coalesce(p_purchase_price, 0), coalesce(p_sale_price, 0),
     coalesce(p_minimum_stock, 0), coalesce(p_initial_quantity, 0), p_pack_name, p_pack_size)
  returning id, purchase_price, sale_price
    into v_id, v_purchase_price, v_sale_price;

  if coalesce(p_initial_quantity, 0) > 0 then
    insert into public.stock_movements
      (product_id, type, direction, quantity, description, created_by,
       unit_purchase_price, unit_sale_price)
    values
      (v_id, 'initial_balance', 'in', p_initial_quantity, 'Saldo inicial', auth.uid(),
       v_purchase_price, v_sale_price);
  end if;

  return v_id;
end;
$$;

-- A linha do produto é bloqueada antes da leitura dos preços e da atualização do saldo.
-- Assim, estoque e preços são capturados de uma mesma versão consistente do produto.
create or replace function public.register_movement(
  p_product_id uuid,
  p_type public.movement_type,
  p_quantity integer,
  p_direction public.movement_direction default null,
  p_description text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_fixed public.movement_direction;
  v_dir public.movement_direction;
  v_stock integer;
  v_purchase_price numeric(12,2);
  v_sale_price numeric(12,2);
  v_id uuid;
begin
  if not public.is_staff() then
    raise exception 'Acesso negado' using errcode = '42501';
  end if;
  if p_type = 'initial_balance' then
    raise exception 'Saldo inicial só é gerado no cadastro do produto' using errcode = '22023';
  end if;
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'Quantidade deve ser maior que zero' using errcode = '22023';
  end if;

  v_fixed := public.movement_direction_for(p_type);
  v_dir := coalesce(v_fixed, p_direction);
  if v_dir is null then
    raise exception 'Informe se o movimento é entrada ou saída' using errcode = '22023';
  end if;
  if v_fixed is not null and p_direction is not null and p_direction <> v_fixed then
    raise exception 'Direção incompatível com o tipo de movimento' using errcode = '22023';
  end if;

  select current_stock, purchase_price, sale_price
    into v_stock, v_purchase_price, v_sale_price
  from public.products
  where id = p_product_id and ativo
  for update;
  if not found then
    raise exception 'Produto não encontrado ou inativo' using errcode = 'P0002';
  end if;

  if v_dir = 'out' and v_stock < p_quantity then
    raise exception 'Estoque insuficiente (disponível: %)', v_stock using errcode = '23514';
  end if;

  update public.products
     set current_stock = v_stock + public.movement_effect(v_dir, p_quantity)
   where id = p_product_id;

  insert into public.stock_movements
    (product_id, type, direction, quantity, description, created_by,
     unit_purchase_price, unit_sale_price)
  values
    (p_product_id, p_type, v_dir, p_quantity, nullif(btrim(p_description), ''), auth.uid(),
     v_purchase_price, v_sale_price)
  returning id into v_id;

  return v_id;
end;
$$;

-- As assinaturas das RPCs não mudaram; os privilégios EXECUTE existentes são preservados.
commit;

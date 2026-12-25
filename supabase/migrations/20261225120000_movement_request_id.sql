-- Impede que uma nova tentativa de envio grave a mesma movimentação duas vezes.
begin;

alter table public.stock_movements add column request_id uuid;
create unique index movements_request_id_uniq on public.stock_movements (request_id);

-- A assinatura muda: remover a antiga evita duas versões da função.
drop function public.register_movement(
  uuid, public.movement_type, integer, public.movement_direction, text);

create function public.register_movement(
  p_product_id uuid,
  p_type public.movement_type,
  p_quantity integer,
  p_direction public.movement_direction default null,
  p_description text default null,
  p_request_id uuid default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_fixed public.movement_direction;
  v_dir public.movement_direction;
  v_product public.products%rowtype;
  v_old public.stock_movements%rowtype;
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

  -- trava o produto antes de procurar o envio: tentativas simultâneas esperam aqui
  select * into v_product from public.products where id = p_product_id for update;

  if p_request_id is not null then
    select * into v_old from public.stock_movements where request_id = p_request_id;
    if found then
      if v_old.canceled_at is null and v_old.created_by = auth.uid()
         and (v_old.product_id, v_old.type, v_old.direction, v_old.quantity)
             = (p_product_id, p_type, v_dir, p_quantity) then
        return v_old.id;
      end if;
      raise exception 'Este envio já foi gravado antes. Confira o Histórico.'
        using errcode = '22023';
    end if;
  end if;

  if v_product.id is null or not v_product.ativo then
    raise exception 'Produto não encontrado ou inativo' using errcode = 'P0002';
  end if;
  if v_dir = 'out' and v_product.current_stock < p_quantity then
    raise exception 'Estoque insuficiente (disponível: %)', v_product.current_stock
      using errcode = '23514';
  end if;

  update public.products
     set current_stock = v_product.current_stock + public.movement_effect(v_dir, p_quantity)
   where id = p_product_id;

  insert into public.stock_movements
    (product_id, type, direction, quantity, description, created_by,
     unit_purchase_price, unit_sale_price, request_id)
  values
    (p_product_id, p_type, v_dir, p_quantity, nullif(btrim(p_description), ''), auth.uid(),
     v_product.purchase_price, v_product.sale_price, p_request_id)
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.register_movement(
  uuid, public.movement_type, integer, public.movement_direction, text, uuid)
  from public, anon;
grant execute on function public.register_movement(
  uuid, public.movement_type, integer, public.movement_direction, text, uuid)
  to authenticated;

commit;

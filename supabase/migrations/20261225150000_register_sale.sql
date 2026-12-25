-- Venda com vários produtos: grava todos os itens ou nenhum.
begin;

alter table public.stock_movements add column batch_id uuid;
create index movements_batch_idx on public.stock_movements (batch_id) where batch_id is not null;

create function public.register_sale(p_items jsonb, p_batch_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_id uuid;
begin
  if not public.is_staff() then
    raise exception 'Acesso negado' using errcode = '42501';
  end if;
  if p_batch_id is null or coalesce(jsonb_array_length(p_items), 0) = 0 then
    raise exception 'Venda sem itens' using errcode = '22023';
  end if;

  -- duas tentativas do mesmo envio não rodam ao mesmo tempo
  perform pg_advisory_xact_lock(hashtextextended(p_batch_id::text, 0));

  if exists (select 1 from public.stock_movements where batch_id = p_batch_id) then
    if exists (
         select 1 from public.stock_movements
          where batch_id = p_batch_id
            and (canceled_at is not null or created_by <> auth.uid()))
       or (select jsonb_object_agg(product_id, quantity)
             from public.stock_movements where batch_id = p_batch_id)
          is distinct from
          (select jsonb_object_agg(product_id, quantity)
             from jsonb_to_recordset(p_items) as x(product_id uuid, quantity integer))
    then
      raise exception 'Este envio já foi gravado antes. Confira o Histórico.'
        using errcode = '22023';
    end if;
    return;
  end if;

  -- ordem fixa por produto evita deadlock entre duas vendas
  for r in
    select product_id, quantity
      from jsonb_to_recordset(p_items) as x(product_id uuid, quantity integer)
     order by product_id
  loop
    v_id := public.register_movement(r.product_id, 'sale', r.quantity);
    update public.stock_movements set batch_id = p_batch_id where id = v_id;
  end loop;
end;
$$;

create function public.cancel_sale(p_batch_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  r record;
begin
  for r in
    select id from public.stock_movements
     where batch_id = p_batch_id and canceled_at is null
     order by product_id
  loop
    perform public.cancel_movement(r.id, 'Venda desfeita logo após o registro');
  end loop;
end;
$$;

revoke all on function public.register_sale(jsonb, uuid), public.cancel_sale(uuid)
  from public, anon;
grant execute on function public.register_sale(jsonb, uuid), public.cancel_sale(uuid)
  to authenticated;

commit;

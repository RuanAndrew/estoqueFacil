-- EstoqueFácil — schema inicial
-- Premissas: uma embalagem por produto; quantidades inteiras (sempre em unidades).

-- =====================================================================
-- 1. Enums
-- =====================================================================
create type public.user_role as enum ('admin', 'manager');

create type public.movement_type as enum (
  'initial_balance',  -- saldo inicial (gerado por create_product)
  'purchase',         -- compra (entrada)
  'customer_return',  -- devolução de cliente (entrada)
  'sale',             -- venda (saída)
  'loss',             -- perda/avaria (saída)
  'supplier_return',  -- devolução a fornecedor (saída)
  'adjustment',       -- ajuste (direção escolhida)
  'other'             -- outros (direção escolhida, descrição obrigatória)
);

create type public.movement_direction as enum ('in', 'out');

-- =====================================================================
-- 2. Tabelas
-- =====================================================================
create table public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  nome       text not null,
  role       public.user_role not null default 'manager',
  ativo      boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.categories (
  id         uuid primary key default gen_random_uuid(),
  nome       text not null check (btrim(nome) <> ''),
  ativo      boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index categories_nome_uniq on public.categories (lower(nome));

create table public.products (
  id             uuid primary key default gen_random_uuid(),
  nome           text not null check (btrim(nome) <> ''),
  category_id    uuid references public.categories (id),
  purchase_price numeric(12,2) not null default 0 check (purchase_price >= 0),
  sale_price     numeric(12,2) not null default 0 check (sale_price >= 0),
  minimum_stock  integer not null default 0 check (minimum_stock >= 0),
  current_stock  integer not null default 0 check (current_stock >= 0),
  pack_name      text,
  pack_size      integer check (pack_size > 1),
  ativo          boolean not null default true,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint products_pack_both_or_none
    check ((pack_name is null) = (pack_size is null))
);
create index products_category_idx on public.products (category_id);

create table public.stock_movements (
  id            uuid primary key default gen_random_uuid(),
  product_id    uuid not null references public.products (id),
  type          public.movement_type not null,
  direction     public.movement_direction not null,
  quantity      integer not null check (quantity > 0),
  description   text,
  created_by    uuid not null references public.profiles (id),
  created_at    timestamptz not null default now(),
  updated_by    uuid references public.profiles (id),
  updated_at    timestamptz,
  canceled_by   uuid references public.profiles (id),
  canceled_at   timestamptz,
  cancel_reason text,
  constraint movement_type_direction check (
    (type in ('initial_balance','purchase','customer_return') and direction = 'in')
    or (type in ('sale','loss','supplier_return') and direction = 'out')
    or type in ('adjustment','other')
  ),
  constraint movement_other_needs_description check (
    type <> 'other' or btrim(coalesce(description, '')) <> ''
  ),
  constraint movement_cancel_consistent check (
    (canceled_at is null) = (canceled_by is null)
    and (canceled_at is null or btrim(coalesce(cancel_reason, '')) <> '')
  )
);
create index movements_product_date_idx on public.stock_movements (product_id, created_at desc);
create index movements_date_idx on public.stock_movements (created_at desc);

-- Valores anteriores de cada edição (auditoria)
create table public.stock_movement_revisions (
  id              uuid primary key default gen_random_uuid(),
  movement_id     uuid not null references public.stock_movements (id),
  old_direction   public.movement_direction not null,
  old_quantity    integer not null,
  old_description text,
  changed_by      uuid not null references public.profiles (id),
  changed_at      timestamptz not null default now()
);
create index revisions_movement_idx on public.stock_movement_revisions (movement_id);

-- =====================================================================
-- 3. Funções auxiliares
-- =====================================================================
create function public.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and ativo);
$$;

create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and ativo and role = 'admin'
  );
$$;

create function public.movement_direction_for(p_type public.movement_type)
returns public.movement_direction
language sql immutable set search_path = '' as $$
  select (case p_type
    when 'initial_balance' then 'in'
    when 'purchase'        then 'in'
    when 'customer_return' then 'in'
    when 'sale'            then 'out'
    when 'loss'            then 'out'
    when 'supplier_return' then 'out'
    else null
  end)::public.movement_direction;
$$;

create function public.movement_effect(p_direction public.movement_direction, p_quantity integer)
returns integer
language sql immutable set search_path = '' as $$
  select case when p_direction = 'in' then p_quantity else -p_quantity end;
$$;

create function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
create trigger products_set_updated_at
  before update on public.products
  for each row execute function public.set_updated_at();

-- Cria o profile quando o admin cria o usuário no painel do Supabase.
-- O papel NUNCA vem de metadata: todo usuário novo é 'manager'.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, nome)
  values (new.id, coalesce(nullif(new.raw_user_meta_data ->> 'nome', ''), new.email, 'Usuário'));
  return new;
end;
$$;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- =====================================================================
-- 4. RPCs de estoque (únicas que alteram saldo)
-- =====================================================================
create function public.create_product(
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
  returning id into v_id;

  if coalesce(p_initial_quantity, 0) > 0 then
    insert into public.stock_movements
      (product_id, type, direction, quantity, description, created_by)
    values
      (v_id, 'initial_balance', 'in', p_initial_quantity, 'Saldo inicial', auth.uid());
  end if;

  return v_id;
end;
$$;

create function public.register_movement(
  p_product_id uuid,
  p_type public.movement_type,
  p_quantity integer,
  p_direction public.movement_direction default null,
  p_description text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_fixed public.movement_direction;
  v_dir   public.movement_direction;
  v_stock integer;
  v_id    uuid;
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

  -- trava o produto: serializa movimentos concorrentes sobre o mesmo item
  select current_stock into v_stock
  from public.products where id = p_product_id and ativo for update;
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
    (product_id, type, direction, quantity, description, created_by)
  values
    (p_product_id, p_type, v_dir, p_quantity, nullif(btrim(p_description), ''), auth.uid())
  returning id into v_id;

  return v_id;
end;
$$;

-- Edita quantidade, descrição e (só adjustment/other) direção.
create function public.update_movement(
  p_movement_id uuid,
  p_quantity integer,
  p_description text default null,
  p_direction public.movement_direction default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_mov     public.stock_movements%rowtype;
  v_stock   integer;
  v_new_dir public.movement_direction;
  v_new_stock integer;
begin
  if not public.is_staff() then
    raise exception 'Acesso negado' using errcode = '42501';
  end if;
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'Quantidade deve ser maior que zero' using errcode = '22023';
  end if;

  -- ordem de travas: produto primeiro, depois movimento (evita deadlock)
  select * into v_mov from public.stock_movements where id = p_movement_id;
  if not found then
    raise exception 'Movimentação não encontrada' using errcode = 'P0002';
  end if;
  select current_stock into v_stock from public.products where id = v_mov.product_id for update;
  select * into v_mov from public.stock_movements where id = p_movement_id for update;

  if v_mov.canceled_at is not null then
    raise exception 'Movimentação cancelada não pode ser editada' using errcode = '22023';
  end if;

  v_new_dir := v_mov.direction;
  if p_direction is not null and p_direction <> v_mov.direction then
    if v_mov.type not in ('adjustment', 'other') then
      raise exception 'Direção não pode ser alterada para este tipo' using errcode = '22023';
    end if;
    v_new_dir := p_direction;
  end if;

  if v_mov.type = 'other' and btrim(coalesce(p_description, '')) = '' then
    raise exception 'Descrição obrigatória para "outros"' using errcode = '22023';
  end if;

  v_new_stock := v_stock
    - public.movement_effect(v_mov.direction, v_mov.quantity)
    + public.movement_effect(v_new_dir, p_quantity);
  if v_new_stock < 0 then
    raise exception 'A edição deixaria o estoque negativo' using errcode = '23514';
  end if;

  insert into public.stock_movement_revisions
    (movement_id, old_direction, old_quantity, old_description, changed_by)
  values (v_mov.id, v_mov.direction, v_mov.quantity, v_mov.description, auth.uid());

  update public.products set current_stock = v_new_stock where id = v_mov.product_id;

  update public.stock_movements
     set direction = v_new_dir,
         quantity = p_quantity,
         description = nullif(btrim(p_description), ''),
         updated_by = auth.uid(),
         updated_at = now()
   where id = v_mov.id;
end;
$$;

-- Cancelamento lógico: reverte o efeito no saldo, preserva o registro.
create function public.cancel_movement(p_movement_id uuid, p_reason text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_mov       public.stock_movements%rowtype;
  v_stock     integer;
  v_new_stock integer;
begin
  if not public.is_staff() then
    raise exception 'Acesso negado' using errcode = '42501';
  end if;
  if btrim(coalesce(p_reason, '')) = '' then
    raise exception 'Informe o motivo do cancelamento' using errcode = '22023';
  end if;

  select * into v_mov from public.stock_movements where id = p_movement_id;
  if not found then
    raise exception 'Movimentação não encontrada' using errcode = 'P0002';
  end if;
  select current_stock into v_stock from public.products where id = v_mov.product_id for update;
  select * into v_mov from public.stock_movements where id = p_movement_id for update;

  if v_mov.canceled_at is not null then
    raise exception 'Movimentação já cancelada' using errcode = '22023';
  end if;

  v_new_stock := v_stock - public.movement_effect(v_mov.direction, v_mov.quantity);
  if v_new_stock < 0 then
    raise exception 'O cancelamento deixaria o estoque negativo' using errcode = '23514';
  end if;

  update public.products set current_stock = v_new_stock where id = v_mov.product_id;

  update public.stock_movements
     set canceled_at = now(), canceled_by = auth.uid(), cancel_reason = btrim(p_reason)
   where id = v_mov.id;
end;
$$;

-- =====================================================================
-- 5. View de estoque baixo (regra: current_stock <= minimum_stock)
-- =====================================================================
create view public.low_stock_products
with (security_invoker = true) as
select id, nome, category_id, current_stock, minimum_stock
from public.products
where ativo and current_stock <= minimum_stock;

-- =====================================================================
-- 6. RLS
-- =====================================================================
alter table public.profiles                enable row level security;
alter table public.categories              enable row level security;
alter table public.products                enable row level security;
alter table public.stock_movements         enable row level security;
alter table public.stock_movement_revisions enable row level security;

create policy profiles_select on public.profiles
  for select to authenticated using (id = auth.uid() or public.is_admin());
create policy profiles_update_admin on public.profiles
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

create policy categories_select on public.categories
  for select to authenticated using (public.is_staff());
create policy categories_insert on public.categories
  for insert to authenticated with check (public.is_staff());
create policy categories_update on public.categories
  for update to authenticated using (public.is_staff()) with check (public.is_staff());

create policy products_select on public.products
  for select to authenticated using (public.is_staff());
create policy products_update on public.products
  for update to authenticated using (public.is_staff()) with check (public.is_staff());

create policy movements_select on public.stock_movements
  for select to authenticated using (public.is_staff());
create policy revisions_select on public.stock_movement_revisions
  for select to authenticated using (public.is_staff());

-- =====================================================================
-- 7. Privilégios (menor privilégio; sem DELETE para ninguém)
-- =====================================================================
revoke all on all tables    in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;

grant select on public.profiles, public.categories, public.products,
                public.stock_movements, public.stock_movement_revisions,
                public.low_stock_products to authenticated;

grant insert, update on public.categories to authenticated;
grant update (nome, role, ativo) on public.profiles to authenticated;           -- RLS: só admin
-- products: sem INSERT direto (create_product) e sem UPDATE em current_stock
grant update (nome, category_id, purchase_price, sale_price, minimum_stock,
              pack_name, pack_size, ativo) on public.products to authenticated;

grant execute on function
  public.is_staff(), public.is_admin(),
  public.create_product(text, uuid, numeric, numeric, integer, integer, text, integer),
  public.register_movement(uuid, public.movement_type, integer, public.movement_direction, text),
  public.update_movement(uuid, integer, text, public.movement_direction),
  public.cancel_movement(uuid, text)
to authenticated;

-- Primeiro admin (rode manualmente depois de criar o usuário no painel):
--   update public.profiles set role = 'admin' where id = '<UUID_DO_USUARIO>';

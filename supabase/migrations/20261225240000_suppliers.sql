-- Etapa 6.1 — Cadastro de fornecedores e vínculo opcional em compras
-- Migration incremental: não altera migrations anteriores.
begin;

create table public.suppliers (
  id          uuid primary key default gen_random_uuid(),
  nome        text not null check (btrim(nome) <> ''),
  telefone    text,
  observacoes text,
  ativo       boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index suppliers_nome_idx on public.suppliers (lower(nome));

create trigger suppliers_set_updated_at
  before update on public.suppliers
  for each row execute function public.set_updated_at();

alter table public.stock_transactions
  add column supplier_id uuid references public.suppliers (id);

alter table public.suppliers enable row level security;

create policy suppliers_select on public.suppliers
  for select to authenticated using (public.is_staff());
create policy suppliers_insert on public.suppliers
  for insert to authenticated with check (public.is_staff());
create policy suppliers_update on public.suppliers
  for update to authenticated using (public.is_staff()) with check (public.is_staff());

revoke all on public.suppliers from public, anon, authenticated;
grant select, insert, update on public.suppliers to authenticated;

commit;

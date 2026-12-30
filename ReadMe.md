# EstoqueFácil

Aplicativo mobile para gerenciamento de estoque da **CR Adega** (Olinda, PE — fuso `America/Recife`), desenvolvido com React Native, Expo e Supabase.

O EstoqueFácil substitui o controle manual em cadernos por uma aplicação digital para administrar produtos, categorias, fornecedores, compras e vendas agrupadas, clientes/fiado, inventário físico, histórico auditável e relatórios.

O sistema utiliza PostgreSQL para armazenar os dados e executar as operações críticas de estoque e financeiro de forma transacional, preservando consistência, idempotência e rastreabilidade.

**Status:** Etapas 0 a 6 implementadas no repositório.

## Principais funcionalidades

- **Autenticação e controle de acesso:** Supabase Auth, persistência de sessão, perfis `Admin` e `Gerente` (novos perfis nascem inativos por padrão) e RLS rigorosa.
- **Produtos e categorias:** cadastro, edição, preços padrão, estoque mínimo, embalagem, confirmação de desativação e filtros rápidos (`Ativos`, `Estoque baixo`, `Sem estoque`, `Inativos`, `Todos`).
- **Operações comerciais agrupadas (`stock_transactions`):** compras e vendas com múltiplos produtos, preço/custo efetivo por item, atomicidade e idempotência por `request_id`.
- **Histórico (Opção A):** alternância entre **Operações** (todos os produtos, quantidades, valores individuais e total visíveis sem expansão; detalhes e cancelamento ao expandir) e **Avulsas** (movimentações individuais com busca, paginação e filtro **Ontem** em intervalo semiaberto `[início de ontem, início de hoje)` no fuso `America/Recife`).
- **Clientes, fiado e contas a receber:** cadastro de clientes, contas a receber vinculadas às vendas, pagamentos parciais/totais idempotentes e estorno auditável — sem gerar movimentação de estoque ao receber pagamento.
- **Inventário físico com bloqueio por produto:** contagem com loja aberta, bloqueio temporário exclusivo do produto contado sob `FOR UPDATE`, expiração contra abandono, ajuste apenas em caso de divergência e cancelamento auditado.
- **Custo Médio Ponderado Móvel (CMP):** arquitetura documentada em [docs/arquitetura-custeio-e-inventario.md](docs/arquitetura-custeio-e-inventario.md) e migration de recálculo atômico em compras com snapshot `applied_unit_cost` em vendas e auditoria em `product_cost_history`.
- **Fornecedores e lista de compras sugerida:** cadastro de fornecedores e sugestão de reposição baseada em estoque baixo (sem alterar o saldo).
- **Relatórios básicos:** totais de unidades por tipo e valor atual do estoque (com filtro **Ontem** unificado ao histórico).

## Tecnologias

- React Native / Expo SDK 58 / Expo Router / TypeScript
- Supabase (PostgreSQL, Auth, RLS, RPCs transacionais)
- AsyncStorage / EAS Build

## Executar o aplicativo

```bash
npx expo start
```

Para validar tipos e lint:

```bash
npm run typecheck
npx eslint src
```

## Migrations e testes SQL

As migrations versionadas estão em `supabase/migrations/` e os scripts de teste SQL (com `ROLLBACK` ao final) estão em `supabase/tests/`.

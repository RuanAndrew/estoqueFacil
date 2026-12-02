# EstoqueFácil — Estado Atual do Repositório

**Data da atualização:** 02/12/2026  
**Status:** Ambiente Expo configurado e validado. Desenvolvimento funcional do MVP pendente.

## 1. Visão geral

O EstoqueFácil é um aplicativo Android de gerenciamento de estoque desenvolvido para a CR Adega, como parte de um projeto acadêmico realizado por uma equipe de dois desenvolvedores.

O objetivo é oferecer uma solução simples e gratuita para substituir o controle manual de estoque, atualmente realizado em caderno.

O MVP deverá contemplar:

- Autenticação de usuários.
- Controle de acesso por perfil (Admin e Gerente).
- Cadastro e gerenciamento de produtos.
- Organização de produtos por categorias.
- Registro de entradas e saídas de estoque.
- Histórico de movimentações.
- Controle de estoque mínimo.
- Relatórios básicos.

**Prazo definido para o desenvolvimento do MVP:** 15 dias.

## 2. Estrutura atual do repositório

O repositório possui a seguinte organização:

```text
estoqueFacil/
├── app/
│   ├── (auth)/
│   │   └── login.tsx
│   ├── (tabs)/
│   │   ├── movements/
│   │   │   ├── history.tsx
│   │   │   └── new.tsx
│   │   ├── products/
│   │   │   ├── index.tsx
│   │   │   ├── new.tsx
│   │   │   └── [id].tsx
│   │   ├── reports/
│   │   │   └── index.tsx
│   │   ├── settings/
│   │   │   └── index.tsx
│   │   ├── index.tsx
│   │   └── _layout.tsx
│   ├── index.tsx
│   └── _layout.tsx
│
├── assets/
│   ├── icons/
│   │   └── .gitkeep
│   └── images/
│       └── .gitkeep
│
├── docs/
│   ├── 01-plano-de-trabalho.md
│   ├── 02-backlog.md
│   ├── 03-cronograma-e-equipe.md
│   ├── 04-qualidade-riscos-e-entrega.md
│   ├── architecture.md
│   ├── business-rules.md
│   ├── database.md
│   └── Plano-de-Trabalho-MVP.md
│
├── src/
│   ├── components/
│   │   ├── layout/
│   │   │   ├── Header.tsx
│   │   │   └── ScreenContainer.tsx
│   │   └── ui/
│   │       ├── Button.tsx
│   │       ├── ConfirmationModal.tsx
│   │       ├── EmptyState.tsx
│   │       ├── Input.tsx
│   │       └── Loading.tsx
│   │
│   ├── constants/
│   │   └── movement-types.ts
│   │
│   ├── features/
│   │   ├── auth/
│   │   ├── categories/
│   │   ├── inventory/
│   │   ├── products/
│   │   └── reports/
│   │
│   ├── hooks/
│   ├── lib/
│   │   └── supabase/
│   │       ├── client.ts
│   │       └── database.types.ts
│   ├── types/
│   └── utils/
│       ├── currency.ts
│       ├── date.ts
│       └── formatters.ts
│
├── supabase/
│   ├── migrations/
│   │   ├── 001_initial_schema.sql
│   │   ├── 002_create_stock_functions.sql
│   │   └── 003_create_rls_policies.sql
│   ├── tests/
│   └── seed.sql
│
├── .env.example
├── .gitignore
├── app.json
├── eslint.config.js
├── package.json
├── README.md
└── tsconfig.json
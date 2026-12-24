# EstoqueFácil

Aplicativo mobile para gerenciamento de estoque da **CR Adega**, desenvolvido com React Native, Expo e Supabase.

O EstoqueFácil foi desenvolvido para substituir o controle manual de estoque realizado em cadernos por uma aplicação digital que permita administrar produtos e categorias, registrar movimentações, acompanhar quantidades disponíveis e consultar informações operacionais e financeiras do estoque.

O sistema utiliza PostgreSQL para armazenar os dados e executar as operações críticas de movimentação, garantindo consistência dos saldos, validação das regras de negócio e preservação do histórico das operações.

**Status:** MVP implementado, em etapa de melhoria e expansão.

## Objetivos

- Centralizar o cadastro e o gerenciamento de produtos e categorias.
- Registrar entradas e saídas de estoque.
- Acompanhar o saldo disponível de cada produto.
- Identificar produtos com estoque abaixo do mínimo configurado.
- Controlar os preços de compra e venda dos produtos.
- Preservar o histórico das movimentações para consulta e auditoria.
- Permitir correções e cancelamentos de movimentações sem excluir os registros originais.
- Disponibilizar indicadores e informações sobre o estoque.
- Oferecer uma interface simples para as operações diárias da CR Adega.

## Funcionalidades implementadas

### Autenticação e controle de acesso

- Autenticação por e-mail e senha utilizando Supabase Auth.
- Persistência da sessão do usuário.
- Carregamento do perfil diretamente do PostgreSQL.
- Verificação do status de ativação do usuário.
- Controle de acesso conforme o perfil cadastrado.

### Produtos

- Cadastro de produtos.
- Consulta e edição dos produtos cadastrados.
- Ativação e desativação de produtos.
- Associação de produtos a categorias.
- Cadastro dos preços de compra e venda.
- Configuração do estoque mínimo.
- Definição de quantidade inicial.
- Configuração de embalagens, com nome e quantidade de unidades por embalagem.
- Consulta do saldo atual.

### Categorias

- Cadastro de categorias.
- Consulta e edição dos nomes.
- Ativação e desativação.
- Organização dos produtos por categoria.

### Controle de estoque

- Registro de entradas e saídas.
- Atualização automática do saldo pelo PostgreSQL.
- Bloqueio de saídas superiores à quantidade disponível.
- Processamento transacional das movimentações.
- Proteção contra conflitos em operações simultâneas sobre o mesmo produto.
- Identificação automática de produtos com estoque baixo.

### Tipos de movimentação

| Tipo | Direção |
|---|---|
| Saldo inicial | Entrada |
| Compra | Entrada |
| Devolução de cliente | Entrada |
| Venda | Saída |
| Perda / avaria | Saída |
| Devolução ao fornecedor | Saída |
| Ajuste manual | Entrada ou saída |
| Outros | Entrada ou saída |

As movimentações de ajuste e outros exigem a definição da direção. O tipo "Outros" também exige uma descrição.

### Histórico e auditoria

- Consulta das movimentações registradas.
- Identificação do produto, quantidade, tipo e data.
- Edição de quantidade, descrição e direção, quando aplicável.
- Cancelamento lógico de movimentações mediante justificativa.
- Preservação dos registros cancelados.
- Registro dos valores anteriores das movimentações editadas.

O histórico disponibiliza atualmente as 100 movimentações mais recentes.

### Histórico de preços

O banco registra os preços unitários de compra e venda vigentes no momento da criação de cada movimentação.

São armazenados os seguintes campos:

- `unit_purchase_price`: preço unitário de compra.
- `unit_sale_price`: preço unitário de venda.

Esses valores são copiados diretamente do cadastro do produto no PostgreSQL, durante a transação de movimentação.

Alterações posteriores nos preços do produto não modificam os valores já registrados.

**Observação:** movimentações anteriores à implementação dessa funcionalidade permanecem sem os preços históricos, pois esses valores não podem ser reconstruídos com segurança.

### Relatórios

O sistema disponibiliza consultas e indicadores básicos:

- Quantidade de movimentações por tipo e direção.
- Consulta de movimentações nos períodos de hoje, últimos 7 dias e últimos 30 dias.
- Valor financeiro do estoque atual calculado a partir dos preços de compra cadastrados.

Os relatórios atuais ainda não representam um módulo completo de faturamento, lucro ou contabilidade de estoque.

## Estado atual do desenvolvimento

**Etapa concluída: implementação do MVP e integração das principais funcionalidades com o Supabase.**

- [x] Criação e configuração do projeto Expo.
- [x] Configuração do Expo Router.
- [x] Configuração do TypeScript.
- [x] Integração com Supabase.
- [x] Modelagem do banco de dados PostgreSQL.
- [x] Implementação da autenticação.
- [x] Implementação dos perfis Admin e Gerente.
- [x] Implementação das políticas de RLS.
- [x] Cadastro e gerenciamento de produtos.
- [x] Cadastro e gerenciamento de categorias.
- [x] Registro transacional das movimentações.
- [x] Validação de saldo disponível.
- [x] Edição e cancelamento lógico de movimentações.
- [x] Histórico e auditoria.
- [x] Identificação de estoque baixo.
- [x] Relatórios básicos.
- [x] Armazenamento de preços históricos no banco.
- [x] Criação de novos perfis inativos por padrão.
- [x] Sincronização do histórico de migrations do Supabase.

## Melhorias previstas para versões futuras

Para evoluir o sistema além do MVP, estão previstas melhorias que poderão ser priorizadas conforme as necessidades identificadas durante a utilização real.

- Registro de vendas com vários produtos em uma única operação.
- Lançamento de quantidades por fardo, caixa e outras embalagens.
- Filtros avançados e paginação no histórico.
- Identificação do usuário responsável por cada movimentação na interface.
- Tela de contagem física de estoque com geração automática de ajustes.
- Recuperação de senha e gerenciamento de usuários no aplicativo.
- Melhorias para situações de conexão instável.
- Relatórios financeiros mais completos, incluindo faturamento, margem e perdas em reais.
- Implementação de custo médio ou outro método de custeio adequado.
- Inclusão do perfil Funcionário, com permissões específicas no PostgreSQL e nas políticas de RLS.

## Escopo fora da versão atual

Para manter o foco no gerenciamento de estoque da CR Adega, não fazem parte da versão atual:

- Integração com sistemas ERP.
- Emissão ou integração com NF-e.
- Integração com plataformas de e-commerce.
- Funcionamento completamente offline.
- Inteligência artificial.
- Notificações push.

## Perfis de acesso

O sistema trabalha com dois perfis inicialmente:

| Perfil | Responsabilidade |
|---|---|
| **Admin** | Responsável técnico pelo sistema, com acesso às operações e administração dos perfis de usuários. |
| **Gerente** | Responsável pela gestão da loja, com acesso completo às operações comerciais e administrativas do estoque. |

O gerente possui liberdade para cadastrar produtos, modificar preços, registrar movimentações, corrigir lançamentos e consultar relatórios.

A administração dos usuários é realizada pelo administrador por meio do backend do Supabase.

### Ativação de usuários

Por segurança, novos usuários recebem inicialmente um perfil inativo (`ativo = false`).

O administrador deve realizar a ativação e definir o papel adequado antes que o usuário possa acessar as funcionalidades operacionais.

O cadastro público de usuários deve permanecer desativado nas configurações de autenticação do Supabase.

Uma futura versão poderá incluir o perfil **Funcionário**, destinado a colaboradores que necessitem apenas das permissões operacionais autorizadas.

A implementação desse perfil exigirá regras específicas de autorização no PostgreSQL, incluindo políticas de RLS e validações nas funções RPC.

## Tecnologias

| Tecnologia | Finalidade |
|---|---|
| React Native | Desenvolvimento da aplicação mobile |
| Expo SDK 58 | Ambiente e ferramentas de desenvolvimento |
| TypeScript | Tipagem estática |
| Expo Router | Navegação e estrutura de rotas |
| Supabase | Backend como serviço (BaaS) |
| PostgreSQL | Banco de dados relacional |
| Supabase Auth | Autenticação de usuários |
| Row Level Security (RLS) | Controle de acesso aos dados |
| Supabase JavaScript Client | Comunicação com o backend |
| AsyncStorage | Persistência local da sessão de autenticação |
| EAS Build | Geração e distribuição de builds Android |

## Executar o aplicativo

```bash
npx expo start
```

Para iniciar diretamente no Android:

```bash
npx expo start --android
```

Também é possível utilizar o QR Code exibido pelo Expo para abrir o aplicativo em um dispositivo compatível.

### Sincronização do projeto remoto

Para consultar o histórico de migrations:

```bash
npx supabase migration list --remote
```

Para simular a aplicação de migrations pendentes:

```bash
npx supabase db push --dry-run --remote
```

Para aplicar migrations pendentes ao projeto remoto:

```bash
npx supabase db push --remote
```
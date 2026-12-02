# EstoqueFácil

Aplicativo mobile para gerenciamento de estoque da **CR Adega**, desenvolvido com React Native, Expo e Supabase.

O EstoqueFácil tem como objetivo substituir o controle manual de estoque realizado em cadernos por uma aplicação digital que permita registrar movimentações, acompanhar quantidades disponíveis e consultar o histórico de operações.

O projeto está em fase inicial de desenvolvimento.

## Objetivos

- Centralizar o controle de produtos e categorias.
- Registrar entradas e saídas de estoque.
- Acompanhar o saldo disponível de cada produto.
- Identificar produtos com estoque abaixo do mínimo configurado.
- Manter o histórico das movimentações para fins de consulta e auditoria.
- Oferecer uma interface simples para as operações diárias da CR Adega.

## Escopo do MVP

O MVP está planejado para contemplar:

| Módulo | Funcionalidades previstas |
|---|---|
| Autenticação | Login e controle de acesso por perfil |
| Produtos | Cadastro, consulta, edição e gerenciamento de produtos |
| Categorias | Organização dos produtos por categoria |
| Estoque | Consulta de quantidades e identificação de estoque baixo |
| Movimentações | Registro de entradas, saídas, perdas, devoluções e ajustes |
| Histórico | Consulta das movimentações realizadas |
| Relatórios | Indicadores e consultas básicas de estoque |

### Perfis de acesso

O sistema deverá trabalhar inicialmente com dois perfis:

- **Admin:** acesso administrativo e gerenciamento das operações do sistema.
- **Gerente:** acesso às funcionalidades operacionais de gerenciamento de estoque.

### Tipos de movimentação previstos

- Compra / entrada.
- Venda / saída.
- Perda / avaria.
- Devolução.
- Ajuste manual.
- Outras operações necessárias ao controle do estoque.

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
| AsyncStorage | Persistência local da sessão de autenticação |

## Arquitetura e regras de negócio

A aplicação utiliza uma arquitetura com frontend mobile e backend gerenciado pelo Supabase.

O PostgreSQL será responsável por armazenar os dados e executar as operações críticas relacionadas ao estoque.

Algumas regras importantes previstas para a implementação:

- O saldo de estoque não deverá ser alterado diretamente pelo frontend.
- As movimentações deverão atualizar o saldo de maneira transacional no PostgreSQL, preferencialmente por meio de funções RPC.
- Uma saída não poderá exceder a quantidade disponível.
- As operações deverão preservar o histórico para permitir auditoria.
- O cancelamento de movimentações deverá preservar os registros históricos, utilizando cancelamento lógico quando aplicável.
- O acesso aos dados deverá ser protegido por políticas de RLS.

## Estrutura atual do projeto

```text
estoqueFacil-bootstrap/
├── app/
│   ├── (tabs)/
│   │   ├── _layout.tsx
│   │   ├── index.tsx
│   │   └── two.tsx
│   ├── _layout.tsx
│   ├── +html.tsx
│   ├── +not-found.tsx
│   └── modal.tsx
├── assets/
│   ├── fonts/
│   └── images/
├── components/
├── constants/
│   └── Colors.ts
├── src/
│   └── lib/
│       └── supabase.ts
├── .env.example
├── .gitignore
├── app.json
├── package.json
├── tsconfig.json
└── README.md
```

A estrutura de navegação ainda parte do template inicial do Expo Router. Os módulos específicos do EstoqueFácil serão implementados ao longo do desenvolvimento.

## Configuração do ambiente

### Pré-requisitos

- Node.js.
- npm.
- Android Studio com emulador Android ou dispositivo Android físico.
- Conta no Supabase.

### 1. Clonar o repositório

```bash
git clone https://github.com/RuanAndrew/estoqueFacil.git
cd estoqueFacil
```

### 2. Instalar as dependências

```bash
npm install
```

### 3. Configurar as variáveis de ambiente

Crie um arquivo `.env` na raiz do projeto, utilizando `.env.example` como referência.

```env
EXPO_PUBLIC_SUPABASE_URL=https://SEU_PROJECT_ID.supabase.co
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=SUA_PUBLISHABLE_KEY
```

Os valores devem ser obtidos nas configurações do projeto no Supabase.

**Importante:** não versione o arquivo `.env`. Ele contém configurações específicas do ambiente. O arquivo `.env.example` deve permanecer no repositório sem valores reais.

A chave `publishable` é apropriada para uso no cliente mobile, desde que o banco esteja devidamente protegido por políticas de RLS. Nunca coloque chaves `secret` ou `service_role` no aplicativo.

### 4. Executar o aplicativo

```bash
npx expo start
```

Para iniciar diretamente no Android:

```bash
npx expo start --android
```

Também é possível utilizar o QR Code exibido pelo Expo para abrir o aplicativo em um dispositivo compatível.

## Verificação do projeto

Os seguintes comandos podem ser utilizados para verificar a consistência da aplicação:

### Verificação de tipos TypeScript

```bash
npx tsc --noEmit
```

### Diagnóstico do ambiente Expo

```bash
npx expo-doctor
```

### Estado das verificações em 02/12/2026

| Verificação | Resultado |
|---|---|
| TypeScript | Sem erros |
| Expo Doctor | 20/20 verificações aprovadas |

## Estado atual do desenvolvimento

**Etapa concluída: configuração inicial do ambiente e integração básica com Supabase.**

- [x] Criação do projeto Expo.
- [x] Configuração do Expo Router.
- [x] Configuração do TypeScript.
- [x] Instalação das dependências do Supabase.
- [x] Configuração das variáveis de ambiente.
- [x] Criação do cliente Supabase.
- [x] Correção das incompatibilidades de tipagem do template inicial.
- [x] Validação com TypeScript.
- [x] Validação com Expo Doctor.

**Próximas etapas previstas:**

- [ ] Validar a conexão entre o aplicativo e o Supabase.
- [ ] Modelar o banco de dados PostgreSQL.
- [ ] Implementar autenticação e controle de acesso.
- [ ] Criar políticas de RLS.
- [ ] Implementar as funções de movimentação de estoque.
- [ ] Desenvolver as telas e os módulos do MVP.
- [ ] Integrar frontend e backend.
- [ ] Realizar testes funcionais e de segurança.

## Escopo fora do MVP

Para manter o desenvolvimento focado, não fazem parte da primeira versão:

- Integração com sistemas ERP.
- Emissão ou integração com NF-e.
- Integração com plataformas de e-commerce.
- Leitura de códigos de barras.
- Funcionamento offline.
- Inteligência artificial.
- Notificações push.

## Desenvolvimento

Projeto desenvolvido como uma solução de gerenciamento de estoque para a CR Adega, utilizando tecnologias modernas de desenvolvimento mobile e backend como serviço.

---

**Status:** Em desenvolvimento  
**Plataforma inicial:** Android  
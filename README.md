# Formis CRM

Aplicação dividida em dois projetos independentes: frontend React/Vite e backend Node.js/Express com arquitetura MVC e MongoDB/Mongoose.

## Estrutura

- `frontend/`: painel React, componentes, estilos e configuração do Vite.
- `backend/`: API Express, modelos, controllers, rotas e middleware.
- `frontend/package.json` e `backend/package.json`: dependências isoladas por aplicação.

## Instalação

Na raiz, instale as dependências dos dois projetos:

```bash
npm run install:all
```

Configure o backend copiando `backend/.env.example` para `backend/.env` e definindo `MONGODB_URI` e um valor aleatório forte para `JWT_SECRET`. O CRM conecta ao banco isolado `formis_crm` usando `MONGODB_DB_NAME`, mesmo que a URI do Atlas não especifique um banco. Inicie o MongoDB localmente ou use uma instância MongoDB Atlas.

## Executar

Abra dois terminais na raiz do projeto:

```bash
npm run dev:backend
```

```bash
npm run dev:frontend
```

O frontend estará em `http://localhost:5173` e a API em `http://localhost:4000`. O Vite encaminha as chamadas `/api` para o backend.

## Publicar usando planos gratuitos

O arquivo `render.yaml` publica o frontend React como Static Site e a API Express como Web Service, vinculando automaticamente as URLs dos serviços. Para usar o Blueprint, envie o repositório ao GitHub, escolha **New > Blueprint** no Render e selecione o repositório. O Blueprint pedirá o valor secreto de `MONGODB_URI`; use uma instância MongoDB Atlas, com `MONGODB_DB_NAME=formis_crm`. No Atlas, configure acesso de rede para a API hospedada.

O Render gera `JWT_SECRET` e `BLING_TOKEN_ENCRYPTION_KEY` no deploy. Depois que os dois serviços estiverem no ar, configure no Web Service da API `BLING_CLIENT_ID`, `BLING_CLIENT_SECRET` e `BLING_REDIRECT_URI=https://<URL-da-api>/api/integrations/bling/callback`. Cadastre exatamente essa URL como redirecionamento no aplicativo Bling. O domínio do frontend será aplicado em `CLIENT_URL`; `VITE_API_URL` apontará para a API. Variáveis adicionadas manualmente exigem um novo deploy para entrarem em vigor no frontend.

Como alternativa, rode localmente e use `frontend/.env.local` com `VITE_API_URL=http://localhost:4000/api`.

Também é possível executar cada aplicação separadamente:

```bash
cd backend && npm install && npm run dev
```

```bash
cd frontend && npm install && npm run dev
```

## API atual

- `GET /api/health`
- `POST /api/auth/login`
- `POST /api/auth/register` (cria o primeiro administrador quando o banco está vazio; depois exige token de administrador)
- `GET /api/users` (administrador ou gerente)
- `PATCH /api/users/:id` (administrador; ativa ou suspende acesso)
- `DELETE /api/users/:id` (administrador)
- `GET /api/interactions?lead=<id>` (JWT; histórico de atendimentos do lead)
- `POST /api/interactions` (JWT; registra mensagem ou atendimento)
- `GET /api/leads` (JWT; aceita `search` e `stage`)
- `POST /api/leads` (JWT)
- `PATCH /api/leads/:id` (JWT)
- `DELETE /api/leads/:id` (JWT)
- `GET /api/integrations/bling/status` (JWT de administrador/gerente)
- `GET /api/integrations/bling/connect` (JWT de administrador/gerente; inicia OAuth 2.0)
- `GET /api/integrations/bling/callback` (retorno OAuth do Bling)
- `GET /api/integrations/bling/clientes|produtos|pedidos` (JWT; somente leitura)
- `GET /api/integrations/bling/summary` (JWT; indicadores de pedidos sincronizados)
- `GET /api/integrations/bling/sellers` (JWT de administrador/gerente; lista vendedores do ERP para vincular)
- `POST /api/integrations/bling/sync` (JWT de administrador/gerente; sincronização idempotente)
- `DELETE /api/integrations/bling` (JWT; desconecta o CRM)

Os papéis previstos são `admin`, `manager` e `seller`. A senha é armazenada com bcrypt. O primeiro acesso cria a conta administradora; cadastros seguintes exigem autenticação de administrador.

## Conversas e WhatsApp Business

A tela de conversas registra o histórico de mensagens no backend quando há login real; em modo de demonstração, os registros ficam neste navegador. A seleção de anexos funciona e permite baixar o arquivo no mesmo navegador. O envio real de mensagens e dos arquivos pelo CRM requer a API oficial WhatsApp Business Cloud, credenciais protegidas no backend, webhook verificado e armazenamento de arquivos. Não coloque tokens da Meta no frontend.

Com uma sessão real, leads, follow-ups, colaboradores e histórico de mensagens usam a API autenticada e o MongoDB. O modo de demonstração permite explorar as telas sem banco, mas seus cadastros e mensagens ficam locais e não são compartilhados com os colaboradores. Anexos podem ser selecionados; o arquivo em si continua no navegador até ser configurado um serviço de armazenamento. A API precisa de MongoDB disponível para iniciar.

## Integração com Bling

A integração importa clientes do Bling para Leads e sincroniza produtos, vendedores e pedidos de venda em modo somente leitura; o CRM não grava no ERP. Na tela Equipe, o administrador pode vincular cada vendedor do CRM a um vendedor existente no Bling; os pedidos importados exibem os resultados desse vendedor vinculado. Crie um aplicativo privado na Central de Extensões do Bling, habilite os escopos mínimos de leitura desses módulos e cadastre `http://localhost:4000/api/integrations/bling/callback` como link de redirecionamento. Configure `BLING_CLIENT_ID`, `BLING_CLIENT_SECRET`, `BLING_REDIRECT_URI` e uma chave aleatória forte em `BLING_TOKEN_ENCRYPTION_KEY` no `backend/.env`; as credenciais e tokens ficam no servidor, e os tokens OAuth são criptografados no MongoDB. Para produção, use a URL HTTPS publicada do backend como redirecionamento. Depois, em Configurações > Bling, conecte a conta. Os novos clientes são distribuídos entre vendedores ativos. A sincronização roda a cada 15 minutos quando o serviço está ativo, ao abrir o CRM se os dados estiverem vencidos, ou pode ser iniciada manualmente. O Bling exige autorização OAuth 2.0 e só permite os recursos incluídos nos escopos autorizados.

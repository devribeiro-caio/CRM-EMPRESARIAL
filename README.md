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

Configure o backend copiando `backend/.env.example` para `backend/.env` e definindo `MONGODB_URI` e um valor aleatório forte para `JWT_SECRET`. Inicie o MongoDB localmente ou use uma instância MongoDB Atlas.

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

Uma configuração inicial sem custo pode usar **Render** para hospedar o frontend estático e a API, e **MongoDB Atlas Free** para o banco. O serviço web gratuito do Render pode hibernar após 15 minutos sem tráfego, então a primeira requisição pode demorar para acordar. O Atlas Free tem limites de armazenamento e transferência; serve para iniciar e validar o CRM.

1. Crie um cluster gratuito no MongoDB Atlas e um usuário de banco. Copie a connection string para o backend.
2. No Render, crie um **Web Service** apontando para `backend/`, com `npm install` como build e `npm start` como start command. Configure `MONGODB_URI`, `JWT_SECRET` e `CLIENT_URL` com a URL pública do frontend.
3. Crie um **Static Site** apontando para `frontend/`, com `npm install && npm run build` como build e `dist` como diretório publicado.
4. Nas variáveis de ambiente do Static Site, defina `VITE_API_URL` com a URL pública do backend terminando em `/api` (por exemplo, `https://formis-crm-api.onrender.com/api`) e publique novamente.
5. No Atlas, permita conexões de rede do serviço hospedado. Guarde a senha do banco e o `JWT_SECRET` somente nas variáveis privadas do Render.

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

Os papéis previstos são `admin`, `manager` e `seller`. A senha é armazenada com bcrypt. O primeiro acesso cria a conta administradora; cadastros seguintes exigem autenticação de administrador.

## Conversas e WhatsApp Business

A tela de conversas registra o histórico de mensagens no backend quando há login real; em modo de demonstração, os registros ficam neste navegador. A seleção de anexos funciona e permite baixar o arquivo no mesmo navegador. O envio real de mensagens e dos arquivos pelo CRM requer a API oficial WhatsApp Business Cloud, credenciais protegidas no backend, webhook verificado e armazenamento de arquivos. Não coloque tokens da Meta no frontend.

Com uma sessão real, leads, follow-ups, colaboradores e histórico de mensagens usam a API autenticada e o MongoDB. O modo de demonstração permite explorar as telas sem banco, mas seus cadastros e mensagens ficam locais e não são compartilhados com os colaboradores. Anexos podem ser selecionados; o arquivo em si continua no navegador até ser configurado um serviço de armazenamento. A API precisa de MongoDB disponível para iniciar.

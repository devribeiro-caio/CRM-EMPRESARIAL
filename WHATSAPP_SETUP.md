# Integração WhatsApp — ZapPlataforma / Júpiter

O Formis CRM integra-se à API Júpiter da ZapPlataforma. A chave da API é usada exclusivamente pelo backend. O pareamento do número por QR Code é feito no painel da ZapPlataforma, conforme o fluxo do serviço.

## Configuração no Render

No serviço `formis-crm-api`, configure:

- `ZAPPLATAFORMA_API_KEY`: chave criada em ZapPlataforma → Configurações → Integração → Chaves de API.
- `ZAPPLATAFORMA_API_URL`: `https://api-formis.zapplataforma.chat` (já é o padrão).
- `ZAPPLATAFORMA_CONNECTION_FROM`: `0` (padrão usado na chamada de envio; ajuste somente se a ZapPlataforma indicar outro identificador).

Não configure a chave `ZAPPLATAFORMA_API_KEY` no serviço estático do frontend nem a compartilhe em mensagens. Salve a variável no Render e faça redeploy da API.

## Ativação

1. No painel da ZapPlataforma, conecte o número de WhatsApp por QR Code e crie/consulte uma chave de API com as permissões necessárias.
2. Salve a chave em `ZAPPLATAFORMA_API_KEY` no backend do Render.
3. No CRM, abra **Configurações → WhatsApp Business** e clique em **Validar conexão ZapPlataforma**.
4. Clique em **Sincronizar contatos e mensagens** para importar os dados disponíveis.
5. Na caixa de entrada, a API é consultada periodicamente enquanto houver uma sessão conectada.

## Escopo implementado e observações

- A validação consulta `GET /api/connections`.
- O envio de mensagens de texto usa `POST /api/send/{to}` com `body` e `connectionFrom`.
- A importação consulta `GET /api/contacts` e `GET /api/messages`; contatos são associados a leads pelo telefone e mensagens são registradas no histórico.
- A sincronização usa IDs externos para evitar duplicar mensagens já importadas.
- O envio de anexos/mídia depende do contrato exato do endpoint de mídia da API Júpiter. O CRM não tenta enviar anexos até que o formato documentado seja configurado.
- Se a API paginar contatos ou mensagens, a rotina deve percorrer as páginas segundo os parâmetros descritos na documentação da ZapPlataforma; confira os totais após a primeira importação.
- Confirme no painel/API da ZapPlataforma que a chave tem acesso às conexões, contatos, mensagens e envio de mensagens.

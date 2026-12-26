# Ingressos das lives

O cliente escolhe o ingresso, paga pela VenoPag e recebe o botão da comunidade quando o pagamento é confirmado.

## Colocar no ar
1. Crie uma chave nova na VenoPag, com a permissão `cashin`.
2. No servidor (Node 22.13 ou mais novo), preencha as variáveis do arquivo `.env.example`.
3. Na Railway, crie um volume em `/data` e use `DATA_DIR=/data`. Sem o volume, os pedidos somem a cada atualização.
4. Rode `npm start`. Não há pacotes para instalar.
5. Faça uma compra real do ingresso de menor valor antes de divulgar.

Para rodar no computador: `node --env-file=.env server.js`

## Endereços
- `/` página de venda
- `/admin` vendas (usuário `admin`, senha em `ADMIN_PASSWORD`)
- `/webhook/venopag` avisos da VenoPag, enviado automaticamente em cada cobrança

## Mudanças comuns
- Link da comunidade: variável `COMMUNITY_LINK`
- Preços: lista `TICKETS` em `server.js`
- Cartão: `CARD_ENABLED=1`, depois que a VenoPag liberar cartão na conta

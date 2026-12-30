# Overlord FX: venda do robô de Forex

Venda direta do robô Overlord FX (MT5), pagamento único de R$ 997 pela VenoPag. Após o pagamento, o cliente recebe a página de liberação com o vídeo, o passo a passo e o download do robô. Mesma base do site de ingressos das lives (branch `main`).

- `/` página de venda do robô
- `/liberacao/<token>` página de liberação (vídeo, passo a passo e download), só com pagamento confirmado
- `/baixar/<token>` download do robô `OverlordFX.ex5` (arquivo compilado em `privado/`, sem código-fonte)
- `/admin` vendas
- `/webhook/venopag` avisos da VenoPag

Na Railway, este serviço usa a branch `copy-evolute`, volume em `/data` e as chaves VenoPag do serviço `ingressos` por referência.

# Copy Evolute: página de inscrição

Taxa única de R$ 997 paga pela VenoPag. Mesma base do site de ingressos das lives (branch `main`).

- `/` página de inscrição
- `/liberacao/<token>` página de liberação (vídeo, passo a passo e download), só com pagamento confirmado
- `/baixar/<token>` download do robô `CopyEvolute.ex5` (arquivo compilado em `privado/`, sem código-fonte)
- `/admin` vendas
- `/webhook/venopag` avisos da VenoPag

Na Railway, este serviço usa a branch `copy-evolute`, volume em `/data` e as chaves VenoPag do serviço `ingressos` por referência.

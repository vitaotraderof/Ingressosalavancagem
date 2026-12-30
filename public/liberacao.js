{
  const cfg = [
    ['Configuração automática', 'true', 'Testa timeframes e tamanhos de take/stop e escolhe o melhor para o ativo. Deixe ligado.'],
    ['Lote por operação', '0.01', 'Tamanho de cada entrada. Comece pequeno e aumente aos poucos.'],
    ['Stop WIN diário', '50', 'Meta do dia. Ao atingir, o robô fecha tudo e pausa até amanhã. 0 desliga.'],
    ['Stop LOSS diário', '30', 'Perda máxima do dia, em valor fixo. Ao atingir, fecha tudo e pausa. 0 desliga.'],
    ['Máximo de posições', '10', 'Quantas operações podem ficar abertas ao mesmo tempo naquele gráfico.'],
    ['Notificação no celular', 'true', 'Envia avisos de entrada, WIN, LOSS e metas para o app do MT5.'],
    ['Posição do painel', 'Direita', 'Lado do gráfico onde o painel aparece.'],
    ['Arte de fundo', 'true · 10%', 'Liga a arte do Overlord no fundo do gráfico e define a opacidade.'],
    ['Alvo do Canal de Referência', '2', 'Alvo da estratégia Canal de Referência, em canais a partir da entrada. O método original usa 4.'],
    ['Bloquear spread alto', 'false', 'Se ligado, pula entradas quando o spread estiver muito acima do normal.']
  ];
  document.getElementById('cfg').innerHTML = cfg.map(([p, v, d]) =>
    `<tr><td data-l="Parâmetro"><b>${p}</b></td><td data-l="Recomendado" class="v${v === 'true' ? ' t' : ''}">${v}</td><td data-l="Para que serve">${d}</td></tr>`).join('');

  const faq = [
    ['Preciso compilar ou abrir algum código?', 'Não. O arquivo OverlordFX.ex5 já vem pronto. É só colar na pasta Experts e arrastar para o gráfico.'],
    ['O chapéu no canto do gráfico está cinza. E agora?', 'Falta liberar o algotrading. Aperte F7 no gráfico, marque “Permitir algotrading” na aba Comum e deixe o botão Algotrading da barra de cima verde.'],
    ['Apareceu “Nenhum robô aprovado nesse ativo”.', 'Nenhuma estratégia passou de 55% de acerto naquele ativo. O robô fica ligado, mas não opera ali, para te proteger. Experimente outro ativo.'],
    ['O painel mostra “Otimizando” ou “Aguardando histórico”.', 'Ao ligar, ele testa cada timeframe no histórico do ativo. Leva de 1 a 3 minutos. Deixe o MT5 aberto que ele termina sozinho.'],
    ['Posso usar em vários ativos ao mesmo tempo?', 'Pode. Abra um gráfico para cada ativo e coloque o robô em cada um. Cada gráfico faz a sua própria configuração.'],
    ['Funciona no MT5 do celular?', 'O app de celular não roda robôs. Deixe o robô no computador ou numa VPS e acompanhe as operações e os avisos pelo celular, entrando na mesma conta.'],
    ['Por que conta HEDGE?', 'Em conta NETTING o MT5 junta as posições do mesmo ativo, e o robô fica limitado a uma operação por vez.'],
    ['Posso desligar quando quiser?', 'Sim. Clique no botão Algotrading para ficar vermelho, ou remova o robô do gráfico. As posições abertas continuam com o take e o stop já definidos.']
  ];
  document.getElementById('faq').innerHTML = faq.map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join('');

  fetch('/api/config').then(r => r.json()).then(c => {
    if (c.support) { document.getElementById('sp').hidden = false; document.getElementById('sl').href = 'https://wa.me/' + c.support; }
  }).catch(() => {});
}

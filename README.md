# Zentra Mobilidade

Acompanhe os ônibus municipais de Belo Horizonte em [bus.jarod.com.br](https://bus.jarod.com.br). O site mostra a última posição disponível de cada veículo, o horário do GPS, os pontos e os itinerários da SUMOB. O projeto é independente da Prefeitura de Belo Horizonte.

## Como usar

- **Viagem**: pesquise e selecione os pontos oficiais de embarque e desembarque. Veja os itinerários diretos que passam por ambos na ordem correta, classificados por número de paradas, e abra o trajeto no mapa. Quando disponível, a duração é uma referência de tabela a bordo, não uma previsão de chegada. Esta versão não calcula baldeações nem deslocamentos a pé.

- Na busca, digite a linha ou parte do nome que aparece no itinerário. A aba **Pontos** também permite buscar o endereço de uma parada.
- Toque no ônibus no mapa ou na aba **Ônibus** da linha. Use **Acompanhar ônibus** para manter o veículo selecionado no centro. Arrastar o mapa pausa o acompanhamento.
- Escolha o sentido e um ponto para ver a estimativa. Na falta de sinal, o site mostra as próximas passagens programadas no dia quando a tabela está disponível.
- Para receber o aviso de cinco minutos, deixe a página aberta e visível. O aviso é único, dura até duas horas e depende de uma estimativa por GPS. Sem sinal ou com o celular bloqueado pode não haver aviso.
- **Por perto** calcula a distância em linha reta até pontos num raio de 2 km. A localização é opcional e calculada no navegador. Os favoritos e avisos usam o armazenamento local.

## Publicação e atualização

Use Node.js 24.22.3 ou mais recente da série 24, npm e Python 3. O build baixa o GTFS de BH. Para testar com uma cópia autorizada, defina a variável GTFS_ZIP com o caminho do arquivo. O ZIP descompactado ultrapassa 500 MB. O processo lê os horários em sequência, sem descompactar todos os arquivos no disco.

```sh
npm ci
npm run build
npm test
```

Na Vercel, use a raiz do projeto, o comando de build acima e o diretório de saída `public`. A região configurada é São Paulo. O comando `vercel dev` permite testar localmente as rotas do servidor. O provedor de dados pode restringir o acesso conforme a rede de origem.

A cada nova publicação, o build atualiza os itinerários, os pontos, os horários de tabela e as bibliotecas de interface. Para incorporar uma troca de quadro de horários, refaça o build. O GPS e os comunicados são consultados enquanto o mapa está em uso. Nenhuma posição de ônibus é simulada. O aplicativo não requer cadastro, banco de dados ou chave pessoal.

## Dados e limites

- A API `/api/posicoes` combina a tabela de posições da PBH e o fluxo GTFS Realtime indicado no catálogo municipal. A coluna NL é traduzida pela tabela de conversão, enquanto EV identifica o evento. O horário de BH é convertido para UTC. São descartadas as posições inválidas ou com mais de 150 segundos. O mapa prioriza marcadores legíveis e exibe mais veículos quando o usuário aproxima.
- A rota `/api/suplementar` usa uma consulta isolada. Quando a fonte não responde, há uma pausa antes da próxima tentativa. A rota `/api/avisos` consulta os comunicados oficiais. O endereço do GTFS Realtime publicado pela PBH usa HTTP e é consultado apenas pelo servidor. As informações de transporte são indicativas.
- A estimativa do Zentra usa o trajeto mais compatível com o veículo, sua direção, a distância no percurso, a idade do sinal e os tempos previstos entre paradas. São descartadas estimativas de posições com mais de 95 segundos, distantes da rota ou com distâncias regressivas no cadastro. Os horários programados podem variar em feriados e mudanças de operação.
- O navegador consulta a frota a cada 20 segundos com a aba visível. O horário de cada sinal pode ser anterior à consulta. O serviço de instalação armazena os arquivos do site e os dados estáticos consultados, sem guardar as respostas das APIs de GPS. A visualização do mapa depende da conexão externa.

## Versão 1.1.0 · 26/12/2026

- Planejador de viagens diretas entre pontos oficiais, com busca por endereço ou código, indicação do sentido, número de paradas, embarque e desembarque no itinerário.
- Indicadores de disponibilidade das fontes GPS: distinguem falha de consulta de ausência de posições recentes. O filtro de tipo não usa o sinal de outra categoria para indicar atividade.
- Correção de dados inválidos recebidos pelo cliente e de centralização durante o carregamento do trajeto.
- Cache do aplicativo atualizado para incluir o planejador.
- Build local com GTFS 202612261928: 326 linhas, 970 itinerários, 9.778 pontos; sete variantes com distâncias inconsistentes continuam sem estimativas de GPS.

## Versão 1.0.0 · 23/12/2026

Inclui mapas claro e escuro, acompanhamento individual, filtros, busca, paradas próximas, itinerários, estimativas, horários programados, favoritos, compartilhamento por link, avisos e instalação na tela inicial.

Na validação foram lidos 326 serviços de linha, 970 itinerários e 9.778 pontos em uso. Os sete testes automatizados passaram. A fonte de GPS suplementar devolveu erro na validação. As linhas S continuam com horários de tabela. Sete variantes das linhas 815, 9104, 838, 4107, 809 e 6150 apresentaram distâncias inconsistentes. O sistema omite estimativas nas variantes afetadas.

## Créditos

Dados abertos sob [CC BY](https://creativecommons.org/licenses/by/4.0/) da Superintendência de Mobilidade de Belo Horizonte e Transfácil. As fontes foram filtradas, convertidas e combinadas com estimativas locais.

[GPS convencional e MOVE](https://dados.pbh.gov.br/dataset/tempo_real_onibus_-_coordenada) · [Suplementar](https://dados.pbh.gov.br/dataset/tempo-real-suplementar-coordenada-atualizada) · [GTFS](https://dados.pbh.gov.br/dataset/gtfs) · [GTFS RT](https://dados.pbh.gov.br/dataset/gtfs-rt)

Cartografia [OpenFreeMap](https://openfreemap.org/) © [OpenMapTiles](https://openmaptiles.org/) © [colaboradores do OpenStreetMap](https://www.openstreetmap.org/copyright). O build copia as licenças da fonte Manrope, Leaflet, MapLibre e Lucide para `public/licencas.txt`.

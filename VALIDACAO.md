# Validação — Zentra Mobilidade 1.1.0

Data: 26/12/2026.

| Verificação | Resultado |
|---|---|
| npm ci | Dependências instaladas |
| npm run build | GTFS 202612261928: 326 linhas, 970 itinerários e 9.778 pontos |
| npm test | 15 testes aprovados |
| Navegador Chromium local | Fluxo do planejador aprovado em 390, 820 e 1366 px |
| Fontes GPS locais | Ambas as fontes principais indisponíveis no ambiente de validação; interface de falha testada |
| Produção | Não alterada nesta entrega |

O teste de navegador carregou os dados GTFS reais, buscou os pontos 15140072 e 14788235, abriu uma opção encontrada no mesmo itinerário e verificou a seleção de embarque/desembarque. As respostas GPS foram simuladas como indisponíveis exclusivamente nesse teste para validar a mensagem de erro; a rede externa de mapas foi bloqueada. Isso não constitui validação do GPS ou dos mapas ao vivo.

## Problemas encontrados e mitigados
- Indicador de GPS podia considerar veículos de outra categoria: filtragem corrigida.
- Falha no provedor era indistinguível da ausência de veículos: API e interface sinalizam disponibilidade.
- Centralização enquanto o itinerário estava carregando podia acessar uma rota inexistente: guarda adicionada.
- Respostas inválidas de GPS podiam contaminar o mapa: validação adicional.
- Sete variantes GTFS com distâncias inconsistentes permanecem excluídas das estimativas GPS, conforme a regra existente.

## Próxima etapa
Validação em preview servido pela Vercel com fontes e mapa externos; planejamento integrado com baldeações e caminhada.

# Changelog

## 1.1.0 — 26/12/2026

### Adicionado
- Planejador de viagens diretas com pontos oficiais de embarque e desembarque.
- Resultados por itinerário e sentido, número de paradas e duração indicativa de tabela quando confiável.
- Identificação de embarque e desembarque no mapa e na lista de pontos.
- Estado de disponibilidade das fontes de GPS.

### Corrigido
- Status ao vivo respeita a categoria selecionada.
- Respostas inválidas de GPS são descartadas.
- A centralização do mapa não tenta ajustar uma geometria ainda não carregada.
- O PWA inclui o novo módulo no cache.

### Limitações
- Sem cálculo automático de baldeação ou caminhada.
- A duração de tabela não considera trânsito, espera ou atrasos.
- A disponibilidade do GPS depende dos provedores externos.

# Plano de implementação

Produto: **Campo & Medição** (nome provisório, centralizado em `src/lib/brand.ts`).
Fluxo: obra/contrato → apontamento em campo → aprovação → boletim de medição → conferência do cliente → exportação para faturamento.

## Ponto de partida

O repositório estava vazio (sem commits nem arquivos), então não havia código para preservar. Foi adotada a arquitetura sugerida no pedido. Não existe dependência de nenhum repositório externo (inclusive do Checkly).

## Supostos

| Tema | Suposição adotada |
| --- | --- |
| Primeiro segmento | Terraplenagem: hora de máquina, viagem, m³, diária e unidade. O mesmo modelo serve a locadoras e manutenção industrial. |
| Hora faturável | Hora informada (início/fim − pausas). O horímetro é evidência e gera alerta de divergência; não define a cobrança. |
| Turno noturno | Fim ≤ início significa que o turno cruza a meia-noite; a data operacional é a do início. |
| Arredondamento | Quantidades somadas sem arredondar; o valor é arredondado uma única vez **por linha** da medição (meio centavo para cima). Ex.: 90 min × R$ 150,00/h = R$ 225,00. |
| Tarifa | Versionada por vigência (DATE); sem sobreposição (garantido no banco). Mudança de tarifa no período gera duas linhas. |
| Franquia mínima | Por item; aplicada quando o item tem uma única linha no período. |
| Aceite | Registro interno de conferência comercial (quem, quando, evidência). Não é assinatura eletrônica certificada. |
| Medição × NF | A medição não é nota fiscal; "exportar" marca a entrega ao faturamento. |
| Envio atrasado | Prazo padrão de 2 dias (configurável por empresa); vira pendência, não bloqueio. |
| E-mail | Sem credenciais: o convite gera um link que o administrador copia. Envio real depende de configuração externa. |
| Offline | Não há fila offline robusta. Há rascunho local automático, aviso de conectividade e bloqueio de envio sem rede (ver Limitações). |

## Etapas (fatias verticais)

Cada etapa terminou com a aplicação executável.

1. **Empresas, acesso e cadastros** — modelo multiempresa, Better Auth com cadastro público desativado, convites (expiração, uso único, revogação), papéis, troca de empresa, cadastros com busca/paginação/desativação, tarifas versionadas, alocações por obra, auditoria append-only.
2. **Campo e revisão** — formulário mobile (rascunho automático, câmera/galeria, upload com progresso e nova tentativa, idempotência por `clientRequestId`), regras e pendências, versões congeladas, devolução com motivo, nova versão na correção, aprovação individual e em lote (somente sem pendências), reabertura, cancelamento.
3. **Medição e exportação** — rascunho por contrato/período, conferência com exclusões justificadas, fechamento com trava e conferência do total visto, congelamento de linhas/tarifas/versões, alocação única garantida no banco, retificação por nova versão, cancelamento, PDF A4 e CSV, publicação ao cliente, aceite, exportação, relatórios e painel financeiro calculados no banco.
4. **Operação, testes e polimento** — saúde (`live`/`ready`), logs estruturados com request ID, métricas protegidas, limpeza de órfãos, Docker multi-stage + Compose, CI, testes unitários/integração/E2E, documentação.

## Estado

Todas as etapas foram implementadas e verificadas neste ambiente (detalhes e resultados no README). O que depende de credenciais externas está listado em `README.md` → "Depende de configuração externa".

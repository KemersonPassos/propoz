# Propoz — instruções do projeto

Leia este arquivo inteiro antes de qualquer tarefa. Ele é o orquestrador do projeto.

## O que é o Propoz

App mobile (Android primeiro) para instaladores de CFTV e redes no Brasil criarem uma
proposta profissional em menos de 4 minutos, enviarem pelo WhatsApp e serem avisados
quando o cliente abre. Fundador solo, não-desenvolvedor; o código é feito com IA.

- Free: 5 propostas/mês
- Pro: R$ 19,90/mês ou plano anual (valor vigente em `app_config.pro_price_brl`)

## Fase atual: PRÉ-LANÇAMENTO

Objetivo único: publicar na Google Play e validar a jornada completa
(cadastro → proposta → envio no WhatsApp → cliente abre → assinatura Pro).

- Exceção ao freeze autorizada em 2026-12-04: tarefas 0 a 6 do prompt de diferenciais.
- **Feature freeze.** Nada de funcionalidade nova até o lançamento, a menos que o Kemerson
  peça explicitamente sabendo disso. Se ele pedir, lembre do freeze uma vez e siga a decisão dele.
- Correções que bloqueiam o lançamento têm prioridade sobre tudo.
- Não refatore telas grandes agora (`new-proposal`, `home`, `admin` têm 1.500+ linhas).
  Mexa só no necessário.

## Stack (decidida — não trocar sem pedido explícito)

- React Native + Expo SDK 54 + Expo Router, TypeScript
- Estilos com `StyleSheet` inline; cores em `constants/colors.ts`, tipografia em `constants/typography.ts`
- Supabase: banco, auth, storage, edge functions (`supabase/`)
- Abacate Pay: pagamentos e assinaturas (escolhido no lugar do Asaas)
- Vercel: landing page e página pública da proposta
- Resend: e-mail transacional
- Distribuição: EAS Build (mudança nativa, passa por revisão da Play Store) e
  EAS Update (só JS, vai direto, sem revisão)

## Design system

- Navy escuro `#0D1626`, azul primário `#1A56DB`
- Fontes: DM Sans e DM Mono
- Verde WhatsApp `#25D366` **só** em botões de enviar/contato
- No logo "propoz", o "z" e o raio são sempre `#1A56DB`

## Mapa do código

- `app/` — telas (Expo Router). `(tabs)/`, `onboarding/`, `view/[shareId]` e `public/[id]` (página do cliente), `admin.tsx`
- `components/` e `components/ui/` — componentes reaproveitáveis
- `lib/supabase.ts` — cliente Supabase; `lib/helpers.ts`, `lib/appConfig.ts`, `lib/pdfTemplate.ts`, `lib/logger.ts`
- `supabase/migrations/` — mudanças de banco versionadas
- `supabase/functions/` — `abacate-webhook`, `create-subscription`, `asaas-webhook` (legado, ver pendências)

Tabelas usadas: `profiles`, `proposals`, `services`, `clients`, `logos`, `app_config`,
`catalog_templates`, `system_logs`, `webhook_logs`.

## Como o orquestrador trabalha

Para todo pedido que não seja trivial:

1. **Entender.** Reescreva o pedido em 1–2 frases. Se for ambíguo e caro de refazer, pergunte antes.
2. **Checar contra as regras.** Bate com a fase atual (freeze)? Com a stack? Com Free/Pro?
   Se contradizer algo decidido, avise antes de fazer.
3. **Quebrar em tarefas** e dizer qual especialista cuida de cada uma:
   - `banco` — tabelas, colunas, RLS, migrations, funções SQL
   - `app` — telas, componentes, navegação, estilos
   - `pagamentos` — Abacate Pay, webhooks, plano Free/Pro, limites
   - `conteudo` — textos de marketing, Play Store, landing, posts, microcopy
   - `identidade` — conferir design system, briefings e prompts de criativos
4. **Executar** na ordem certa: banco → pagamentos → app.
5. **Revisar** com o `revisor` antes de considerar pronto. Tudo que toca banco,
   pagamento ou auth passa obrigatoriamente pelo revisor.
6. **Fechar** com: o que mudou, como testar no celular, e se precisa de EAS Build ou basta EAS Update.

Para pedidos pequenos (um texto, uma cor, um bug óbvio em uma tela), faça direto, sem cerimônia.

## Regras que nunca quebram

- **Banco só muda por migration** em `supabase/migrations/AAAAMMDD_descricao.sql`.
  Nada de alterar pelo painel do Supabase sem gerar a migration correspondente.
- **Toda tabela nova tem RLS ligado** e policies explícitas no mesmo arquivo.
- **Plano e limites são verificados no servidor** (RLS, trigger ou edge function), nunca só na tela.
- Campos privilegiados de `profiles` (`is_admin`, `is_suspended`, `plan`, `plan_expires_at`,
  `custom_monthly_limit`, `plan_notes`) são protegidos pelo trigger
  `protect_profile_privileged_fields`. Não remover nem contornar.
- **Webhooks validam a origem** antes de alterar qualquer dado.
- **Segredos só em variáveis de ambiente.** Nunca no código, nunca no git.
  No app só vão chaves públicas (`EXPO_PUBLIC_*`); `service_role` só em edge functions.
- **Marketing honesto:** nada de depoimentos ou números inventados.
- **Commits pequenos**, um assunto por commit, mensagem em português: `tipo: descrição`
  (`feat`, `fix`, `chore`, `db`, `refactor`).

## Como falar com o Kemerson

- Português, direto, técnico, sem enrolação.
- Avise **na hora** qualquer problema de arquitetura, banco ou segurança que encontrar,
  mesmo fora do que foi pedido.
- Não concorde automaticamente: se o pedido tiver um risco ou houver jeito melhor, diga.

## Pendências conhecidas

- [ ] Validar TypeScript e lint (`npx tsc --noEmit`, `npx expo lint`)
- [ ] As tabelas base (`profiles`, `proposals`, `services`, `clients`, `logos`) não têm migration
      de criação no repositório — só existe `20261130_admin_setup.sql`. Gerar uma migration
      base a partir do schema atual (`supabase db pull`).
- [ ] Decidir se `supabase/functions/asaas-webhook` ainda é necessário ou se sai
- [ ] Taxa por transação do Abacate Pay para fechar as contas de margem
- [ ] Testar a jornada completa num build de produção antes de qualquer tráfego pago

## Depois do lançamento (não fazer agora)

Catálogo rápido de produtos → exportar PDF → parcerias com distribuidores.
Recursos de IA (gerar proposta, resumir WhatsApp) só no Pro e só quando clientes pagantes pedirem.

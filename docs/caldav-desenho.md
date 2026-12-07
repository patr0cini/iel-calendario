# Calendário editável no telemóvel (CalDAV): desenho para aprovação

Estado: **proposta**, ainda sem código. Data: 7 de dezembro de 2026.

## Objetivo

Ver **e editar** os eventos dos ministérios na app de calendário do telemóvel (iPhone e Android). As
alterações chegam à app.iel.pt, e as que se fazem na app chegam ao telemóvel. A base de dados da
app continua a ser a única fonte de verdade: não há uma segunda cópia a sincronizar.

## Como cada pessoa liga o telemóvel

A app fala CalDAV, o protocolo de calendários partilhados que o iCloud, o Google e o Nextcloud usam.

| Telemóvel | Como se liga | Custo |
|---|---|---|
| **iPhone / iPad / Mac** | Definições → Calendário → Contas → Adicionar conta → Outra → **Conta CalDAV**. Servidor, email e palavra-passe da app. | Nada, já vem no sistema |
| **Android** (Google Calendar, Samsung Calendar…) | App **DAVx⁵**: liga-se à conta e põe os calendários dentro do calendário do Android. Depois aparecem no Google Calendar ou no Samsung Calendar como os outros. | DAVx⁵: grátis na F-Droid, cerca de 6 € na Play Store (pagamento único) |

**Porque o Android precisa de uma app:** o Android não traz CalDAV de origem. O Google Calendar só
edita calendários da própria Google. O DAVx⁵ é a forma padrão de ligar o Android a qualquer servidor
CalDAV: é open source e mantido há mais de dez anos. A alternativa sem app extra está mais abaixo,
em «Alternativa para Android sem DAVx⁵», e não a recomendo.

### A palavra-passe

Não é a palavra-passe da Microsoft nem da Google, porque o protocolo CalDAV não sabe fazer esses
logins. Na app.iel.pt, cada pessoa (com login Microsoft ou Google) gera uma **palavra-passe de
calendário** por aparelho, por exemplo «iPhone do João».

- Aparece uma única vez. No servidor guarda-se só o resumo (hash).
- Pode ser revogada a qualquer momento, por exemplo se o telemóvel se perder.
- O utilizador é o email da pessoa.

## O que aparece no telemóvel

- **Um calendário por ministério**, com a cor do ministério.
  - Quem é membro do ministério (ou do Presbitério, que tem acesso de administrador) pode criar, alterar
    e apagar eventos.
  - Os outros ministérios aparecem só para leitura.
  - No telemóvel cada pessoa escolhe que calendários quer ver.
- **Cultos:** só leitura, com o tema e o texto; tocar no link abre o culto na app.
- **As minhas escalas:** só leitura, os domingos em que a pessoa serve e a função.

As permissões são as mesmas da app, porque usam o mesmo código: o que não podes fazer na app também
não consegues fazer pelo telemóvel.

## O que se edita no telemóvel

| Campo no telemóvel | Na app |
|---|---|
| Título | título |
| Início / fim, «dia inteiro» | início / fim / dia inteiro |
| Local | local |
| Notas | descrição |
| Calendário escolhido | ministério (mover um evento de calendário muda o ministério, se tiveres permissão nos dois) |

Os eventos criados no telemóvel seguem as regras da app para o estado (proposta ou confirmada).
Cada alteração fica no registo de alterações com o nome da pessoa.

## Limites (a aceitar)

1. **Eventos repetidos** («todas as terças»): a app não tem repetições. Na primeira versão o servidor
   recusa-os e o telemóvel mostra um erro ao gravar. Mais tarde podemos acrescentar repetições à
   própria app; nessa altura passam a funcionar nos dois lados.
2. **Alertas** (avisar 1 h antes): na primeira versão perdem-se na sincronização seguinte. Podemos
   guardá-los por pessoa numa segunda fase, porque o alerta é de cada pessoa e não do evento.
3. **Convidados e respostas** («aceitar / recusar») não são suportados; ficam de fora.
4. **Cultos e escalas** só se editam na app.
5. **Tempo de atualização:** o iPhone vai buscar alterações de 15 em 15 minutos, ou quando se abre o
   calendário, conforme as definições. O DAVx⁵ usa o intervalo que se escolher (por omissão, de hora a
   hora; pode ser 15 min). O que se grava no telemóvel chega à app no momento.
6. **Duas pessoas a alterar o mesmo evento:** ganha a primeira. A segunda recebe um aviso de conflito
   e o telemóvel volta a buscar a versão atual. Não se perde nada em silêncio.

## Por dentro (resumo técnico)

- Nova Edge Function `caldav` em
  `https://dyibamiqszcnicdaukvg.supabase.co/functions/v1/caldav/`.
  - Responde a `OPTIONS`, `PROPFIND`, `REPORT` (`calendar-query`, `calendar-multiget`), `GET`, `PUT`
    e `DELETE`.
  - Autenticação HTTP Basic sobre HTTPS, com bloqueio após várias tentativas falhadas.
  - Respeita `If-Match` / `If-None-Match` (ETag) para não pisar alterações de outros.
- Tabelas novas:
  - `calendar_passwords`: pessoa, nome do aparelho, hash, criada, último uso, revogada.
  - Em `events`, duas colunas: o UID e o nome de ficheiro que o telemóvel deu ao evento.
  - `event_tombstones`: eventos apagados, para o telemóvel saber que deve apagá-los. O mesmo mecanismo
    do `outbox` do Outlook.
- **CTag / sync-token por calendário**: o telemóvel só descarrega o que mudou.
- Na app: no ecrã «Subscrever», um separador **«Editar no telemóvel»** com:
  - a lista de palavras-passe de calendário;
  - o botão para gerar uma nova;
  - instruções passo a passo para iPhone e Android.
- Testes automáticos com os pedidos reais que o iOS e o DAVx⁵ fazem. Teste manual no teu iPhone e num
  Android antes de abrir aos ministérios.

### Primeiro passo: prova de conceito

Antes de construir tudo, confirmo um risco: o Supabase tem de deixar passar os métodos WebDAV
(`PROPFIND`, `REPORT`) e o cabeçalho `Authorization` até à função. Faço uma função mínima que só
responde à descoberta da conta. Tu tentas adicioná-la no iPhone e, se houver, num Android com DAVx⁵.

- **Se o Supabase os bloquear:** é preciso um intermediário. Por exemplo, um Cloudflare Worker gratuito
  em `cal.iel.pt` que encaminhe os pedidos.
- **Se passar:** sigo para a versão completa, com o Presbitério como piloto.

## Alternativa para Android sem DAVx⁵ (não recomendada)

Sincronizar a app com um calendário Google partilhado por ministério, nos dois sentidos, através da
API do Google Calendar. No Android funcionaria no Google Calendar sem app extra.

**Contra:**
- Passam a existir duas cópias, a da app e a da Google, a sincronizar entre si. Daí vêm os conflitos,
  os duplicados e os eventos «ressuscitados».
- Cada pessoa teria de ser convidada para os calendários Google com uma conta Google.
- As permissões passariam a ser geridas em dois sítios.

Os ~6 € do DAVx⁵ (ou a versão grátis na F-Droid) saem muito mais baratos do que manter isto.

## Decisões que preciso de ti

1. Aceitas os limites 1 a 6? Sobretudo: **sem eventos repetidos** e **sem alertas** na primeira versão.
2. No Android, avançamos com o **DAVx⁵**?
3. **Piloto:** só o Presbitério primeiro, e depois os outros ministérios?

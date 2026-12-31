-- ============================================================
-- 0054 — aviso no WhatsApp da barbearia
--
-- Rodar DEPOIS da 0053. Pode rodar mais de uma vez. Só acrescenta.
--
-- Dois avisos, pela API oficial do WhatsApp (Meta): agendamento marcado
-- pelo link e atualização do sistema. A barbearia liga e escolhe o número;
-- sem linha em `avisos_whatsapp`, nada sai.
--
-- Quem marca pelo link não tem sessão, e o telefone da barbearia não pode
-- vazar pela chave anon (pública). Por isso as funções do servidor exigem um
-- segredo, como as do Asaas (0041): o mesmo valor na variável
-- WHATSAPP_SEGREDO e na tabela `segredos`, nome 'whatsapp'.
-- Ver supabase/manutencao/whatsapp.sql.
-- ============================================================

begin;

create table if not exists public.avisos_whatsapp (
  barbearia_id   uuid primary key default auth.uid()
                   references public.barbearias(id) on delete cascade,
  -- Só dígitos, com DDD e sem o país. Não é `barbearias.telefone`: aquele é
  -- público na página de agendar, este não aparece para ninguém.
  telefone       text not null check (telefone ~ '^[1-9][0-9]{9,10}$'),
  agendamentos   boolean not null default true,
  atualizacoes   boolean not null default true,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now()
);

comment on table public.avisos_whatsapp is
  'Para onde e o que avisar no WhatsApp da barbearia. Sem linha = desligado. 0054.';

drop trigger if exists tocar_avisos_whatsapp on public.avisos_whatsapp;
create trigger tocar_avisos_whatsapp
  before update on public.avisos_whatsapp
  for each row execute function public.tocar_atualizado_em();

-- Uma linha por mensagem. A trava `unique` é o que impede avisar duas vezes.
create table if not exists public.envios_whatsapp (
  id             uuid primary key default gen_random_uuid(),
  barbearia_id   uuid not null references public.barbearias(id) on delete cascade,
  tipo           text not null check (tipo in ('agendamento', 'atualizacao', 'teste')),
  -- O agendamento ou o comunicado. Sem chave estrangeira: o registro fica
  -- quando o agendamento é excluído.
  referencia     uuid not null,
  -- 'aceita' = a Meta recebeu. NÃO quer dizer que chegou no aparelho: isso só
  -- o webhook de status conta (0055).
  situacao       text not null default 'enviando'
                   check (situacao in ('enviando', 'aceita', 'falhou')),
  mensagem_id    text,
  erro           text,
  criado_em      timestamptz not null default now(),
  unique (barbearia_id, tipo, referencia)
);

comment on table public.envios_whatsapp is
  'Cada mensagem de WhatsApp e o que a Meta respondeu. Só as funções escrevem. 0054.';

create index if not exists envios_whatsapp_da_casa
  on public.envios_whatsapp (barbearia_id, criado_em desc);

alter table public.avisos_whatsapp enable row level security;
alter table public.envios_whatsapp enable row level security;

revoke all on public.avisos_whatsapp, public.envios_whatsapp from anon, authenticated;
grant select, insert, update, delete on public.avisos_whatsapp to authenticated;
grant select on public.envios_whatsapp to authenticated;

-- Só a dona, nunca o barbeiro: é dado da conta.
drop policy if exists "aviso da propria barbearia" on public.avisos_whatsapp;
create policy "aviso da propria barbearia" on public.avisos_whatsapp
  for all to authenticated
  using (barbearia_id = (select public.barbearia_dona()))
  with check (barbearia_id = (select public.barbearia_dona()));

drop policy if exists "ve os proprios envios" on public.envios_whatsapp;
create policy "ve os proprios envios" on public.envios_whatsapp
  for select to authenticated
  using (barbearia_id = (select public.barbearia_dona()));

-- ---------- as funções do servidor ----------

create or replace function public.whatsapp_segredo_confere(p_segredo text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_segredo is not null and exists (
    select 1 from public.segredos where nome = 'whatsapp' and valor = p_segredo
  )
$$;

-- Reserva o aviso de um agendamento recém-marcado e devolve o que escrever.
-- `null` = não há o que mandar (aviso desligado, já avisado ou antigo).
create or replace function public.whatsapp_do_agendamento(p_segredo text, p_agendamento uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_a     record;
  v_envio uuid;
begin
  if not public.whatsapp_segredo_confere(p_segredo) then
    raise exception 'segredo inválido' using errcode = '42501';
  end if;

  select a.barbearia_id, a.data, a.horario, w.telefone, ba.nome as barbearia,
         coalesce(a.nome_atendido, cl.nome, a.cliente_nome) as cliente,
         s.nome as servico, coalesce(b.nome, '') as barbeiro
  into v_a
  from public.agendamentos a
  join public.avisos_whatsapp w on w.barbearia_id = a.barbearia_id and w.agendamentos
  join public.barbearias ba on ba.id = a.barbearia_id and ba.pagamento_ativo
  join public.servicos s on s.id = a.servico_id
  left join public.barbeiros b on b.id = a.barbeiro_id
  left join public.clientes cl on cl.id = a.cliente_id
  where a.id = p_agendamento
    and a.criado_em > now() - interval '2 minutes';
  if not found then return null; end if;

  insert into public.envios_whatsapp (barbearia_id, tipo, referencia)
  values (v_a.barbearia_id, 'agendamento', p_agendamento)
  on conflict do nothing
  returning id into v_envio;
  if v_envio is null then return null; end if;

  return jsonb_build_object(
    'envio',     v_envio,
    'telefone',  '55' || v_a.telefone,
    'barbearia', v_a.barbearia,
    'cliente',   v_a.cliente,
    'data',      to_char(v_a.data, 'YYYY-MM-DD'),
    'horario',   to_char(v_a.horario, 'HH24:MI'),
    'servico',   v_a.servico,
    'barbeiro',  v_a.barbeiro
  );
end $$;

-- Reserva o aviso de uma atualização RECÉM-publicada para toda barbearia que
-- pediu. Corrigir versão antiga não avisa ninguém: passou dos 10 minutos.
create or replace function public.whatsapp_da_atualizacao(p_segredo text, p_comunicado uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_c record;
  v_destinos jsonb;
begin
  if not public.whatsapp_segredo_confere(p_segredo) then
    raise exception 'segredo inválido' using errcode = '42501';
  end if;

  select c.titulo, c.texto into v_c
  from public.comunicados c
  where c.id = p_comunicado
    and c.tipo = 'atualizacao'
    and c.publicado_em > now() - interval '10 minutes';
  if not found then return null; end if;

  with novos as (
    insert into public.envios_whatsapp (barbearia_id, tipo, referencia)
    select w.barbearia_id, 'atualizacao', p_comunicado
    from public.avisos_whatsapp w
    join public.barbearias b on b.id = w.barbearia_id and b.pagamento_ativo
    where w.atualizacoes
    on conflict do nothing
    returning id, barbearia_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'envio', n.id, 'telefone', '55' || w.telefone, 'barbearia', b.nome)), '[]'::jsonb)
  into v_destinos
  from novos n
  join public.avisos_whatsapp w on w.barbearia_id = n.barbearia_id
  join public.barbearias b on b.id = n.barbearia_id;

  return jsonb_build_object('titulo', v_c.titulo, 'texto', v_c.texto, 'destinos', v_destinos);
end $$;

-- Mensagem de teste, pedida pela dona. Cada uma custa dinheiro e o número é
-- ela quem digita, então há limite: 1 por minuto e 5 por dia.
create or replace function public.whatsapp_teste(p_segredo text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_casa uuid := public.barbearia_dona();
  v_tel  text;
  v_nome text;
  v_envio uuid;
begin
  if v_casa is null or not public.whatsapp_segredo_confere(p_segredo) then
    raise exception 'sem permissão' using errcode = '42501';
  end if;

  -- `for update`: dois toques seguidos entram em fila e o segundo já conta.
  select w.telefone, b.nome into v_tel, v_nome
  from public.avisos_whatsapp w
  join public.barbearias b on b.id = w.barbearia_id
  where w.barbearia_id = v_casa
  for update of w;
  if not found then return jsonb_build_object('motivo', 'sem-numero'); end if;

  if exists (select 1 from public.envios_whatsapp
             where barbearia_id = v_casa and tipo = 'teste'
               and criado_em > now() - interval '1 minute')
     or (select count(*) from public.envios_whatsapp
         where barbearia_id = v_casa and tipo = 'teste'
           and criado_em > now() - interval '1 day') >= 5 then
    return jsonb_build_object('motivo', 'limite');
  end if;

  insert into public.envios_whatsapp (barbearia_id, tipo, referencia)
  values (v_casa, 'teste', gen_random_uuid())
  returning id into v_envio;

  return jsonb_build_object('envio', v_envio, 'telefone', '55' || v_tel, 'barbearia', v_nome);
end $$;

-- O que a Meta respondeu.
create or replace function public.whatsapp_resultado(
  p_segredo text, p_envio uuid, p_mensagem_id text, p_erro text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.whatsapp_segredo_confere(p_segredo) then
    raise exception 'segredo inválido' using errcode = '42501';
  end if;
  update public.envios_whatsapp
     set situacao = case when p_erro is null then 'aceita' else 'falhou' end,
         mensagem_id = p_mensagem_id,
         erro = left(p_erro, 300)
   where id = p_envio and situacao = 'enviando';
end $$;

revoke all on function public.whatsapp_segredo_confere(text) from public, anon, authenticated;
revoke all on function public.whatsapp_do_agendamento(text, uuid) from public;
revoke all on function public.whatsapp_da_atualizacao(text, uuid) from public, anon;
revoke all on function public.whatsapp_teste(text) from public, anon;
revoke all on function public.whatsapp_resultado(text, uuid, text, text) from public;
grant execute on function public.whatsapp_do_agendamento(text, uuid) to anon, authenticated;
grant execute on function public.whatsapp_da_atualizacao(text, uuid) to authenticated;
grant execute on function public.whatsapp_teste(text) to authenticated;
grant execute on function public.whatsapp_resultado(text, uuid, text, text) to anon, authenticated;

notify pgrst, 'reload schema';

commit;

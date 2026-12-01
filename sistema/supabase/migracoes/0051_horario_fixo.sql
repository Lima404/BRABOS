-- ============================================================
-- BARBOS — migração 0051: horário fixo
--
-- Rodar em: Supabase → SQL Editor → New query → colar → Run.
-- Depende de 0026, 0041 (hoje_na_barbearia, pg_cron), 0042 e 0043.
-- Pode rodar mais de uma vez.
--
-- Compatível com o código no ar: duas tabelas novas, duas colunas
-- anuláveis em `agendamentos`, e a `excluir_agendamento` com um trecho a
-- mais. Migração primeiro, deploy depois.
--
-- ============================================================
-- A REGRA (Gabriel, 01/12/2026)
-- ============================================================
--
-- "Toda quinta às 18h é do João." O barbeiro fixa o horário na agenda, ao
-- marcar ou ao editar, e escolhe de quantas em quantas semanas.
--
-- A REGRA mora em `horarios_fixos`; cada DATA é um agendamento comum,
-- ligado a ela por (`horario_fixo_id`, `data_original`). Nada precisou
-- aprender a ler regra: a trava de sobreposição, o link público, a loja, a
-- comanda e o dashboard continuam lendo `agendamentos`.
--
--   - Ficam reservados 120 dias. O link público marca até 90 (0042): com
--     menos, um cliente pegaria a quinta do João daqui a três meses.
--   - Data ocupada, de folga ou fora do expediente é PULADA e anotada em
--     `horarios_fixos_pulos`. Se o motivo sair, a rotina da noite cria.
--   - Data excluída à mão NÃO volta (motivo `excluido`).
--   - `data_original` é a data que a regra pediu. Mover um dia muda `data`
--     e deixa ela quieta: é o que impede a rotina de recriar o dia movido.
--   - Precisa de cliente (telefone): a rotina da noite não tem sessão, e o
--     gatilho da 0047 só aceita agendamento sem cliente de quem tem.
--   - O preço das datas FUTURAS acompanha o serviço. A duração não: mudar a
--     duração de 17 datas criaria conflito que ninguém pediu.
--   - Barbeiro ou serviço desativado pausa a regra. O que já está marcado
--     continua marcado.
--
-- A regra não é editada: "este e os próximos" ENCERRA a antiga (`fim`) e
-- abre outra. Assim o passado continua contando o que foi.
-- ============================================================

create table if not exists public.horarios_fixos (
  id                 uuid primary key default gen_random_uuid(),
  barbearia_id       uuid not null references public.barbearias(id) on delete cascade,
  cliente_id         uuid not null,
  -- Quem senta, quando não é o dono do telefone (0042).
  nome_atendido      text check (nome_atendido is null or length(btrim(nome_atendido)) between 1 and 80),
  -- Sem `on delete`: o padrão confere no FIM do comando, e apagar a
  -- barbearia inteira (cascata) passa. Ver a 0042.
  barbeiro_id        uuid not null references public.barbeiros(id),
  servico_id         uuid not null references public.servicos(id),
  -- A primeira data. É dela que saem o dia da semana e a contagem.
  inicio             date not null,
  horario            time not null,
  duracao_min        smallint not null check (duracao_min between 5 and 480),
  intervalo_semanas  smallint not null check (intervalo_semanas between 1 and 4),
  observacao         text,
  -- Exclusivo: a regra vale para datas ANTES desta. Null = vigente.
  fim                date,
  criado_em          timestamptz not null default now(),
  constraint horarios_fixos_da_barbearia unique (barbearia_id, id),
  constraint horarios_fixos_cliente_da_mesma_barbearia
    foreign key (barbearia_id, cliente_id) references public.clientes (barbearia_id, id)
);

comment on table public.horarios_fixos is
  'A regra de um horário fixo. As datas são agendamentos comuns ligados a ela — 0051.';

create index if not exists horarios_fixos_vigentes
  on public.horarios_fixos (barbearia_id) where fim is null;

create table if not exists public.horarios_fixos_pulos (
  horario_fixo_id  uuid not null references public.horarios_fixos(id) on delete cascade,
  data             date not null,
  motivo           text not null check (motivo in ('folga', 'fechado', 'ocupado', 'excluido')),
  primary key (horario_fixo_id, data)
);

comment on table public.horarios_fixos_pulos is
  'Datas que a regra pediu e não viraram agendamento. Só `excluido` é definitivo — 0051.';

alter table public.agendamentos
  add column if not exists horario_fixo_id uuid,
  add column if not exists data_original   date;

do $$
begin
  alter table public.agendamentos
    add constraint agendamento_do_fixo_da_mesma_barbearia
    foreign key (barbearia_id, horario_fixo_id)
    references public.horarios_fixos (barbearia_id, id);
exception when duplicate_object then null;
end $$;

do $$
begin
  alter table public.agendamentos
    add constraint agendamento_fixo_com_data_original
    check ((horario_fixo_id is null) = (data_original is null));
exception when duplicate_object then null;
end $$;

-- Uma data da regra, um agendamento. É o que torna a rotina repetível.
create unique index if not exists agendamentos_uma_vez_por_data_do_fixo
  on public.agendamentos (horario_fixo_id, data_original)
  where horario_fixo_id is not null;

-- A barbearia LÊ o que é dela. Escrever, só pelas funções.
alter table public.horarios_fixos enable row level security;
alter table public.horarios_fixos_pulos enable row level security;
revoke all on public.horarios_fixos, public.horarios_fixos_pulos from anon, authenticated;
grant select on public.horarios_fixos, public.horarios_fixos_pulos to authenticated;

drop policy if exists "le os proprios horarios fixos" on public.horarios_fixos;
create policy "le os proprios horarios fixos" on public.horarios_fixos
  for select to authenticated
  using (barbearia_id = auth.uid());

drop policy if exists "le os proprios pulos" on public.horarios_fixos_pulos;
create policy "le os proprios pulos" on public.horarios_fixos_pulos
  for select to authenticated
  using (exists (
    select 1 from public.horarios_fixos f
    where f.id = horario_fixo_id and f.barbearia_id = auth.uid()
  ));

-- ------------------------------------------------------------
-- 1. As datas de uma regra, e por que cada uma seria pulada
--
-- UMA função para a conferência da tela e para a gravação: duas respostas
-- para "essa data está livre?" é como o aviso e o banco divergem.
-- ------------------------------------------------------------

create or replace function public.cabe_no_expediente(
  p_barbearia uuid,
  p_data      date,
  p_horario   time,
  p_duracao   integer
)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  c      record;
  -- Em minutos, e não em `time`: 23:30 + 60 min daria 00:30.
  v_ini  integer := extract(hour from p_horario) * 60 + extract(minute from p_horario);
  v_fim  integer := extract(hour from p_horario) * 60 + extract(minute from p_horario) + p_duracao;
begin
  select k.dias_atendimento, k.abre, k.fecha, k.por_turno,
         k.manha_abre, k.manha_fecha, k.tarde_abre, k.tarde_fecha
  into c
  from public.configuracao_agenda k
  where k.barbearia_id = p_barbearia;

  if not (extract(dow from p_data)::smallint
          = any (coalesce(c.dias_atendimento, array[1,2,3,4,5,6]::smallint[]))) then
    return false;
  end if;

  if coalesce(c.por_turno, false)
     and c.manha_abre is not null and c.manha_fecha is not null
     and c.tarde_abre is not null and c.tarde_fecha is not null then
    return (v_ini >= extract(epoch from c.manha_abre) / 60 and v_fim <= extract(epoch from c.manha_fecha) / 60)
        or (v_ini >= extract(epoch from c.tarde_abre) / 60 and v_fim <= extract(epoch from c.tarde_fecha) / 60);
  end if;

  return v_ini >= extract(epoch from coalesce(c.abre, '09:00'::time)) / 60
     and v_fim <= extract(epoch from coalesce(c.fecha, '19:00'::time)) / 60;
end $$;

create or replace function public.datas_do_fixo(
  p_barbearia  uuid,
  p_barbeiro   uuid,
  p_inicio     date,
  p_horario    time,
  p_duracao    integer,
  p_intervalo  integer,
  p_ate        date,
  -- O agendamento e a regra que NÃO contam como conflito: os próprios.
  p_agendamento uuid default null,
  p_fixo        uuid default null
)
returns table (data date, motivo text, quem text)
language sql
stable
security definer
set search_path = public
as $$
  select
    d.dia,
    case
      when exists (
        select 1 from public.folgas f
        where f.barbearia_id = p_barbearia and f.data = d.dia
      ) then 'folga'
      when not public.cabe_no_expediente(p_barbearia, d.dia, p_horario, p_duracao) then 'fechado'
      when o.quem is not null then 'ocupado'
    end,
    o.quem
  from (
    select g::date as dia
    from generate_series(p_inicio::timestamp, p_ate::timestamp, make_interval(days => 7 * p_intervalo)) as g
  ) d
  left join lateral (
    select coalesce(a.nome_atendido, c.nome, a.cliente_nome, '') as quem
    from public.agendamentos a
    left join public.clientes c on c.id = a.cliente_id
    where a.barbearia_id = p_barbearia
      and a.barbeiro_id = p_barbeiro
      and a.estado <> 'cancelado'
      and a.id is distinct from p_agendamento
      and (p_fixo is null or a.horario_fixo_id is distinct from p_fixo)
      and a.periodo && tsrange(
            (d.dia + p_horario)::timestamp,
            (d.dia + p_horario)::timestamp + make_interval(mins => p_duracao), '[)')
    order by a.horario
    limit 1
  ) o on true
  -- O que já passou não se marca. Comparado com o relógio da barbearia.
  where (d.dia + p_horario)::timestamp > (now() at time zone 'America/Sao_Paulo')
  order by d.dia
$$;

-- ------------------------------------------------------------
-- 2. Criar as datas que faltam
-- ------------------------------------------------------------

-- Devolve quantas criou. Uma data que falha não derruba as outras.
create or replace function public.gerar_datas_do_fixo(p_fixo uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  f        record;
  d        record;
  v_preco  integer;
  v_n      integer := 0;
begin
  -- `for update`: a rotina da noite e um "Salvar" no mesmo segundo andam em
  -- fila.
  select * into f from public.horarios_fixos where id = p_fixo for update;
  if f.id is null or f.fim is not null then
    return 0;
  end if;

  -- Pausada: barbeiro ou serviço fora de uso.
  select s.preco_centavos into v_preco
  from public.servicos s
  join public.barbeiros b on b.id = f.barbeiro_id and b.ativo
  where s.id = f.servico_id and s.ativo;
  if not found then
    return 0;
  end if;

  for d in
    select x.data, x.motivo
    from public.datas_do_fixo(
      f.barbearia_id, f.barbeiro_id, f.inicio, f.horario, f.duracao_min,
      f.intervalo_semanas, public.hoje_na_barbearia() + 120) x
    where not exists (
        select 1 from public.agendamentos a
        where a.horario_fixo_id = f.id and a.data_original = x.data)
      and not exists (
        select 1 from public.horarios_fixos_pulos p
        where p.horario_fixo_id = f.id and p.data = x.data and p.motivo = 'excluido')
  loop
    if d.motivo is null then
      begin
        insert into public.agendamentos (
          barbearia_id, barbeiro_id, cliente_id, nome_atendido, servico_id,
          data, horario, estado, preco_centavos, duracao_min, observacao,
          horario_fixo_id, data_original
        ) values (
          f.barbearia_id, f.barbeiro_id, f.cliente_id, f.nome_atendido, f.servico_id,
          d.data, f.horario, 'agendado', v_preco, f.duracao_min, f.observacao,
          f.id, d.data
        );
        delete from public.horarios_fixos_pulos
         where horario_fixo_id = f.id and data = d.data;
        v_n := v_n + 1;
        continue;
      exception
        -- Alguém marcou entre a leitura e a gravação. Quem decide é a trava.
        when exclusion_violation then d.motivo := 'ocupado';
        when unique_violation then continue;
      end;
    end if;

    insert into public.horarios_fixos_pulos (horario_fixo_id, data, motivo)
    values (f.id, d.data, d.motivo)
    on conflict (horario_fixo_id, data) do update set motivo = excluded.motivo;
  end loop;

  return v_n;
end $$;

-- A rotina da noite: todas as regras vigentes. Uma que estoura não impede
-- as outras.
create or replace function public.gerar_horarios_fixos()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_n  integer := 0;
begin
  for v_id in select id from public.horarios_fixos where fim is null loop
    begin
      v_n := v_n + public.gerar_datas_do_fixo(v_id);
    exception when others then
      raise warning '[BARBOS] horário fixo % não gerado: %', v_id, sqlerrm;
    end;
  end loop;

  -- Pulo que já passou não diz mais nada a ninguém.
  delete from public.horarios_fixos_pulos where data < public.hoje_na_barbearia() - 7;
  return v_n;
end $$;

-- As regras da própria barbearia, agora. Chamada ao desmarcar uma folga.
create or replace function public.refazer_horarios_fixos()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_n  integer := 0;
begin
  for v_id in
    select id from public.horarios_fixos where fim is null and barbearia_id = auth.uid()
  loop
    v_n := v_n + public.gerar_datas_do_fixo(v_id);
  end loop;
  return v_n;
end $$;

-- ------------------------------------------------------------
-- 3. O que a tela chama
-- ------------------------------------------------------------

-- Antes de salvar: quantas datas, e quais seriam puladas.
create or replace function public.conferir_horario_fixo(
  p_barbeiro    uuid,
  p_servico     uuid,
  p_inicio      date,
  p_horario     time,
  p_intervalo   integer,
  p_agendamento uuid default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_duracao  integer;
  v_fixo     uuid;
begin
  if auth.uid() is null then
    raise exception 'Sem sessão.' using errcode = '42501';
  end if;
  if p_intervalo not between 1 and 4 then
    raise exception 'intervalo inválido' using errcode = '22023';
  end if;

  select s.duracao_min into v_duracao
  from public.servicos s where s.id = p_servico and s.barbearia_id = auth.uid();
  if v_duracao is null or not exists (
    select 1 from public.barbeiros b where b.id = p_barbeiro and b.barbearia_id = auth.uid()
  ) then
    return jsonb_build_object('abre', false, 'datas', 0, 'pulos', '[]'::jsonb);
  end if;

  select a.horario_fixo_id into v_fixo
  from public.agendamentos a where a.id = p_agendamento and a.barbearia_id = auth.uid();

  return (
    select jsonb_build_object(
      'abre', public.cabe_no_expediente(auth.uid(), p_inicio, p_horario, v_duracao),
      'datas', count(*) filter (where x.motivo is null),
      'pulos', coalesce(
        jsonb_agg(jsonb_build_object('data', x.data, 'motivo', x.motivo, 'quem', x.quem)
                  order by x.data) filter (where x.motivo is not null),
        '[]'::jsonb)
    )
    from public.datas_do_fixo(
      auth.uid(), p_barbeiro, p_inicio, p_horario, v_duracao, p_intervalo,
      public.hoje_na_barbearia() + 120, p_agendamento, v_fixo) x
  );
end $$;

-- A resposta de fixar e de alterar, igual nas duas.
create or replace function public.resumo_do_fixo(p_fixo uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'ok', true,
    'datas', (select count(*) from public.agendamentos a
               where a.horario_fixo_id = p_fixo and a.data >= public.hoje_na_barbearia()),
    'pulos', coalesce((select jsonb_agg(jsonb_build_object('data', p.data, 'motivo', p.motivo) order by p.data)
                         from public.horarios_fixos_pulos p
                        where p.horario_fixo_id = p_fixo and p.motivo <> 'excluido'), '[]'::jsonb)
  )
$$;

-- Abre uma regra a partir de um agendamento JÁ GRAVADO, que vira a primeira
-- data dela. Interna: quem chama já conferiu o dono.
create or replace function public.abrir_fixo(p_agendamento uuid, p_intervalo integer)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  a    record;
  v_id uuid;
begin
  select * into a from public.agendamentos where id = p_agendamento;

  insert into public.horarios_fixos (
    barbearia_id, cliente_id, nome_atendido, barbeiro_id, servico_id,
    inicio, horario, duracao_min, intervalo_semanas, observacao
  ) values (
    a.barbearia_id, a.cliente_id, a.nome_atendido, a.barbeiro_id, a.servico_id,
    a.data, a.horario, a.duracao_min, p_intervalo, a.observacao
  )
  returning id into v_id;

  update public.agendamentos
     set horario_fixo_id = v_id, data_original = a.data
   where id = a.id;

  return v_id;
end $$;

-- O que impede de fixar, em português, ou null.
create or replace function public.motivo_para_nao_fixar(p_agendamento uuid, p_intervalo integer)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  a record;
begin
  select * into a from public.agendamentos where id = p_agendamento;

  if a.id is null then
    return 'Esse agendamento já não existe. Recarregue a página.';
  elsif a.barbearia_id is distinct from auth.uid() then
    return 'Esse agendamento não é desta barbearia.';
  elsif p_intervalo is null or p_intervalo not between 1 and 4 then
    return 'Escolha de quantas em quantas semanas o horário se repete.';
  elsif a.cliente_id is null then
    return 'Para fixar o horário, informe o telefone do cliente.';
  elsif a.estado = 'cancelado' then
    return 'Esse agendamento está cancelado.';
  elsif not exists (select 1 from public.barbeiros b where b.id = a.barbeiro_id and b.ativo) then
    return 'Esse barbeiro está inativo. Escolha outro.';
  elsif not exists (select 1 from public.servicos s where s.id = a.servico_id and s.ativo) then
    return 'Esse serviço está desativado. Escolha outro.';
  elsif not public.cabe_no_expediente(a.barbearia_id, a.data, a.horario, a.duracao_min) then
    return 'A barbearia não atende nesse dia da semana e horário. Ajuste em Configurar agenda.';
  end if;
  return null;
end $$;

create or replace function public.fixar_horario(p_agendamento uuid, p_intervalo integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_fixo   uuid;
  v_motivo text;
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', false, 'erro', 'Sua sessão expirou. Entre de novo.');
  end if;

  perform 1 from public.agendamentos where id = p_agendamento for update;

  v_motivo := public.motivo_para_nao_fixar(p_agendamento, p_intervalo);
  if v_motivo is not null then
    return jsonb_build_object('ok', false, 'erro', v_motivo);
  end if;

  -- Já fixo numa regra vigente: dois cliques não abrem duas.
  if exists (
    select 1 from public.agendamentos a
    join public.horarios_fixos f on f.id = a.horario_fixo_id and f.fim is null
    where a.id = p_agendamento
  ) then
    return jsonb_build_object('ok', false, 'erro', 'Esse horário já está fixo.');
  end if;

  v_fixo := public.abrir_fixo(p_agendamento, p_intervalo);
  perform public.gerar_datas_do_fixo(v_fixo);
  return public.resumo_do_fixo(v_fixo);
end $$;

-- Tira as datas da regra de `p_de` em diante. Interna.
--
-- Fica o que já aconteceu, o que mudou de estado (concluído, faltou…) e o
-- que tem consumo lançado: apagar junto mexeria no estoque e no caixa.
create or replace function public.tirar_datas_do_fixo(p_fixo uuid, p_de date)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_n integer;
begin
  delete from public.agendamentos a
   where a.horario_fixo_id = p_fixo
     and a.data_original >= p_de
     and a.data >= public.hoje_na_barbearia()
     and a.estado in ('agendado', 'confirmado')
     and not exists (select 1 from public.vendas v where v.agendamento_id = a.id);
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- "Este e os próximos": o agendamento já foi salvo com o que mudou. A regra
-- antiga acaba nele, e a nova começa nele.
create or replace function public.alterar_horario_fixo(p_agendamento uuid, p_intervalo integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_antigo   uuid;
  v_original date;
  v_novo     uuid;
  v_motivo   text;
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', false, 'erro', 'Sua sessão expirou. Entre de novo.');
  end if;

  perform 1 from public.agendamentos where id = p_agendamento for update;

  v_motivo := public.motivo_para_nao_fixar(p_agendamento, p_intervalo);
  if v_motivo is not null then
    return jsonb_build_object('ok', false, 'erro', v_motivo);
  end if;

  select f.id, a.data_original into v_antigo, v_original
  from public.agendamentos a
  join public.horarios_fixos f on f.id = a.horario_fixo_id and f.fim is null
  where a.id = p_agendamento
  for update of f;

  if v_antigo is null then
    return jsonb_build_object('ok', false, 'erro', 'Esse horário não está mais fixo. Recarregue a página.');
  end if;

  update public.horarios_fixos set fim = v_original where id = v_antigo;

  v_novo := public.abrir_fixo(p_agendamento, p_intervalo);
  perform public.tirar_datas_do_fixo(v_antigo, v_original);

  -- A quinta em que o cliente viaja continua fora na regra nova.
  insert into public.horarios_fixos_pulos (horario_fixo_id, data, motivo)
  select v_novo, p.data, 'excluido'
  from public.horarios_fixos_pulos p
  where p.horario_fixo_id = v_antigo and p.motivo = 'excluido' and p.data > v_original
  on conflict do nothing;

  -- Regra que não ficou com data nenhuma não conta história: some.
  delete from public.horarios_fixos f
   where f.id = v_antigo
     and not exists (select 1 from public.agendamentos a where a.horario_fixo_id = f.id);

  perform public.gerar_datas_do_fixo(v_novo);
  return public.resumo_do_fixo(v_novo);
end $$;

-- Soltar: de `p_de` em diante o horário volta a ficar livre.
create or replace function public.soltar_horario_fixo(p_fixo uuid, p_de date)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_n integer;
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', false, 'erro', 'Sua sessão expirou. Entre de novo.');
  end if;

  perform 1 from public.horarios_fixos
   where id = p_fixo and barbearia_id = auth.uid() and fim is null
   for update;
  if not found then
    return jsonb_build_object('ok', false, 'erro', 'Esse horário não está mais fixo. Recarregue a página.');
  end if;

  update public.horarios_fixos set fim = p_de where id = p_fixo;
  v_n := public.tirar_datas_do_fixo(p_fixo, p_de);
  return jsonb_build_object('ok', true, 'liberadas', v_n);
end $$;

-- A lista de Configurar agenda.
create or replace function public.meus_horarios_fixos()
returns table (
  id                 uuid,
  cliente            text,
  barbeiro           text,
  servico            text,
  inicio             date,
  horario            text,
  intervalo_semanas  smallint,
  proxima            date,
  pausado            boolean,
  pulos              jsonb
)
language sql
stable
security definer
set search_path = public
as $$
  select
    f.id,
    coalesce(f.nome_atendido, c.nome),
    b.nome,
    s.nome,
    f.inicio,
    to_char(f.horario, 'HH24:MI'),
    f.intervalo_semanas,
    (select min(a.data) from public.agendamentos a
      where a.horario_fixo_id = f.id
        and a.estado in ('agendado', 'confirmado')
        and a.data >= public.hoje_na_barbearia()),
    not (b.ativo and s.ativo),
    coalesce((select jsonb_agg(jsonb_build_object('data', p.data, 'motivo', p.motivo) order by p.data)
                from public.horarios_fixos_pulos p
               where p.horario_fixo_id = f.id and p.data >= public.hoje_na_barbearia()), '[]'::jsonb)
  from public.horarios_fixos f
  join public.clientes  c on c.id = f.cliente_id
  join public.barbeiros b on b.id = f.barbeiro_id
  join public.servicos  s on s.id = f.servico_id
  where f.barbearia_id = auth.uid() and f.fim is null
  order by extract(dow from f.inicio), f.horario, 2
$$;

-- ------------------------------------------------------------
-- 4. Reajuste: as datas futuras do fixo acompanham o preço
-- ------------------------------------------------------------

create or replace function public.reajustar_horarios_fixos()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.agendamentos
     set preco_centavos = new.preco_centavos
   where barbearia_id = new.barbearia_id
     and servico_id = new.id
     and horario_fixo_id is not null
     and estado in ('agendado', 'confirmado')
     and data > public.hoje_na_barbearia();
  return null;
end $$;

drop trigger if exists reajustar_horarios_fixos on public.servicos;
create trigger reajustar_horarios_fixos
  after update of preco_centavos on public.servicos
  for each row
  when (old.preco_centavos is distinct from new.preco_centavos)
  execute function public.reajustar_horarios_fixos();

-- ------------------------------------------------------------
-- 5. Excluir
--
-- O corpo é o da 0026, igual, mais a anotação do pulo: sem ela, a data
-- excluída à mão renasceria na rotina da noite.
-- ------------------------------------------------------------

create or replace function public.excluir_agendamento(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_barbearia  uuid;
  v_fixo       uuid;
  v_original   date;
  v_unidades   bigint := 0;
  v_centavos   bigint := 0;
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', false, 'erro', 'Sua sessão expirou. Entre de novo.');
  end if;

  -- `for update` segura a linha: sem isso, um "Concluir" disparado do
  -- celular no mesmo segundo poderia entrar entre a devolução do
  -- estoque e o delete.
  select a.barbearia_id, a.horario_fixo_id, a.data_original
  into v_barbearia, v_fixo, v_original
  from public.agendamentos a
  where a.id = p_id
  for update;

  if v_barbearia is null then
    return jsonb_build_object('ok', false, 'erro', 'Esse agendamento já não existe. Recarregue a página.');
  end if;

  if v_barbearia <> auth.uid() then
    return jsonb_build_object('ok', false, 'erro', 'Esse agendamento não é desta barbearia.');
  end if;

  -- Quanto vai voltar. Serve para a mensagem na tela e para pular o
  -- update quando não houve consumo nenhum.
  select coalesce(sum(i.quantidade), 0),
         coalesce(sum(i.preco_centavos * i.quantidade), 0)
  into v_unidades, v_centavos
  from public.itens_venda i
  join public.vendas v on v.id = i.venda_id
  where v.agendamento_id = p_id
    and v.barbearia_id = v_barbearia;

  if v_unidades > 0 then
    -- O `group by` não é enfeite: o mesmo produto pode ter sido lançado
    -- em duas vendas do mesmo atendimento (cada lançamento vira uma
    -- venda, ver 0011). Sem agrupar, o UPDATE ... FROM casaria duas
    -- linhas com a mesma linha de `produtos` e o Postgres aplicaria só
    -- UMA delas — o segundo refrigerante nunca voltaria à prateleira.
    update public.produtos p
    set unidades = p.unidades + d.quantidade
    from (
      select i.produto_id, sum(i.quantidade) as quantidade
      from public.itens_venda i
      join public.vendas v on v.id = i.venda_id
      where v.agendamento_id = p_id
        and v.barbearia_id = v_barbearia
      group by i.produto_id
    ) d
    where p.id = d.produto_id
      and p.barbearia_id = v_barbearia;
  end if;

  -- As vendas do atendimento. `itens_venda` desce junto por cascade
  -- (0007). O cascade da parte 2 faria isso sozinho no delete abaixo,
  -- mas apagar aqui deixa a ordem explícita para quem for ler depois.
  delete from public.vendas
  where agendamento_id = p_id
    and barbearia_id = v_barbearia;

  delete from public.agendamentos
  where id = p_id;

  -- 0051: a data sai da regra de vez.
  if v_fixo is not null then
    insert into public.horarios_fixos_pulos (horario_fixo_id, data, motivo)
    values (v_fixo, v_original, 'excluido')
    on conflict (horario_fixo_id, data) do update set motivo = 'excluido';
  end if;

  return jsonb_build_object(
    'ok', true,
    'unidadesDevolvidas', v_unidades,
    'centavosDevolvidos', v_centavos
  );
end $$;

-- "Este e os próximos", ao excluir: solta a regra e apaga o dia, juntos.
create or replace function public.excluir_agendamento_e_proximos(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_fixo     uuid;
  v_original date;
  v_solto    jsonb;
  v_excluido jsonb;
begin
  select a.horario_fixo_id, a.data_original into v_fixo, v_original
  from public.agendamentos a
  where a.id = p_id and a.barbearia_id = auth.uid()
  for update;

  if v_fixo is null then
    return jsonb_build_object('ok', false, 'erro', 'Esse horário não está mais fixo. Recarregue a página.');
  end if;

  v_solto := public.soltar_horario_fixo(v_fixo, v_original + 1);
  if not (v_solto->>'ok')::boolean then
    return v_solto;
  end if;

  v_excluido := public.excluir_agendamento(p_id);
  if not (v_excluido->>'ok')::boolean then
    -- Nada de meio caminho: desfaz o soltar também.
    raise exception '%', v_excluido->>'erro';
  end if;
  return v_excluido || v_solto;
end $$;

-- ------------------------------------------------------------
-- 6. Quem pode chamar o quê
-- ------------------------------------------------------------

-- Internas: ninguém pela API. `create function` dá execute a PUBLIC.
revoke all on function
  public.cabe_no_expediente(uuid, date, time, integer),
  public.datas_do_fixo(uuid, uuid, date, time, integer, integer, date, uuid, uuid),
  public.gerar_datas_do_fixo(uuid),
  public.gerar_horarios_fixos(),
  public.resumo_do_fixo(uuid),
  public.abrir_fixo(uuid, integer),
  public.motivo_para_nao_fixar(uuid, integer),
  public.tirar_datas_do_fixo(uuid, date),
  public.reajustar_horarios_fixos()
from public, anon, authenticated;

revoke all on function
  public.conferir_horario_fixo(uuid, uuid, date, time, integer, uuid),
  public.fixar_horario(uuid, integer),
  public.alterar_horario_fixo(uuid, integer),
  public.soltar_horario_fixo(uuid, date),
  public.meus_horarios_fixos(),
  public.refazer_horarios_fixos(),
  public.excluir_agendamento_e_proximos(uuid)
from public, anon;

grant execute on function
  public.conferir_horario_fixo(uuid, uuid, date, time, integer, uuid),
  public.fixar_horario(uuid, integer),
  public.alterar_horario_fixo(uuid, integer),
  public.soltar_horario_fixo(uuid, date),
  public.meus_horarios_fixos(),
  public.refazer_horarios_fixos(),
  public.excluir_agendamento_e_proximos(uuid)
to authenticated;

-- ------------------------------------------------------------
-- 7. A rotina: todo dia, 00h30 no horário da barbearia (03h30 UTC)
-- ------------------------------------------------------------

create extension if not exists pg_cron;

select cron.schedule(
  'barbos-horarios-fixos',
  '30 3 * * *',
  $$select public.gerar_horarios_fixos()$$
);

notify pgrst, 'reload schema';

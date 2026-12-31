-- ============================================================
-- BARBOS — migração 0052: conta própria para o barbeiro
--
-- Rodar em: Supabase → SQL Editor → New query → colar → Run.
-- Depende da 0051. Pode rodar mais de uma vez.
--
-- Compatível com o código que está no ar: só acrescenta. Migração
-- primeiro, deploy depois. Nenhuma linha existente é alterada.
--
-- ============================================================
-- O QUE ENTRA
-- ============================================================
--
--   - `barbeiros.user_id`: a conta de login do barbeiro. Nulo = sem acesso
--     próprio, como todos hoje. O ID DO BARBEIRO NÃO MUDA, e é nele que
--     agenda, histórico, horário fixo e venda estão pendurados.
--   - `convites_barbeiro`: o convite que a barbearia gera e manda à mão.
--   - `horarios_barbeiro` e `bloqueios_barbeiro`: expediente próprio,
--     folga, férias e pausa. Sem linha = segue a barbearia.
--
-- ============================================================
-- QUEM É A SESSÃO
-- ============================================================
--
-- Até aqui `auth.uid()` ERA a barbearia. Agora a mesma conta pode ser dona
-- de uma casa e barbeiro em outra, e misturar as duas agendas numa tela
-- seria vazamento. O sistema manda no cabeçalho `x-barbos-perfil` qual
-- perfil está em uso, e o banco CONFERE: o cabeçalho só escolhe entre
-- vínculos que a conta realmente tem. Inventar um id não abre nada.
--
--   barbeiro_da_sessao()  → o barbeiro em uso, ou nulo se é a dona
--   barbearia_da_sessao() → a casa em uso (da dona ou do barbeiro)
--   barbearia_dona()      → a casa, só quando a sessão é a dona dela
--
-- As políticas da dona trocam `auth.uid()` por `barbearia_dona()`; para
-- quem não é barbeiro, as duas valem a mesma coisa.
-- ============================================================

begin;

-- ---------- o barbeiro ----------
alter table public.barbeiros
  add column if not exists user_id   uuid references auth.users(id) on delete set null,
  add column if not exists instagram text,
  add column if not exists foto      text;

comment on table public.barbeiros is
  'Equipe da barbearia. `user_id` nulo = sem conta própria — 0014, 0052.';
comment on column public.barbeiros.user_id is
  'Conta de login do barbeiro. Só `vincular_barbeiro` escreve — 0052.';
comment on column public.barbeiros.foto is
  'Caminho no bucket `barbeiros`: <id do barbeiro>/<arquivo> — 0052.';

alter table public.barbeiros drop constraint if exists barbeiros_instagram_valido;
alter table public.barbeiros add constraint barbeiros_instagram_valido
  check (instagram is null or instagram ~ '^[a-z0-9._]{1,30}$');
alter table public.barbeiros drop constraint if exists barbeiros_foto_valida;
alter table public.barbeiros add constraint barbeiros_foto_valida
  check (foto is null or foto ~ ('^' || id::text || '/[0-9a-f-]{36}\.(webp|jpg|png)$'));

-- Alvo das chaves compostas: horário e bloqueio só de barbeiro da casa.
do $$ begin
  alter table public.barbeiros
    add constraint barbeiros_da_barbearia unique (barbearia_id, id);
exception when duplicate_table or duplicate_object then null; end $$;

-- Uma conta, um barbeiro ativo por casa. Em casas diferentes, pode.
create unique index if not exists barbeiros_uma_conta_por_casa
  on public.barbeiros (barbearia_id, user_id) where user_id is not null and ativo;
create index if not exists barbeiros_da_conta
  on public.barbeiros (user_id) where user_id is not null;
create index if not exists agendamentos_cliente_barbeiro_idx
  on public.agendamentos (cliente_id, barbeiro_id);

-- A dona edita a equipe pela API, e a política dela cobre a linha inteira.
-- O vínculo, não: escrever `user_id` à mão seria dar acesso sem convite.
-- Mesmo desenho de `proteger_admin` (0044).
create or replace function public.proteger_vinculo_do_barbeiro()
returns trigger
language plpgsql
as $$
begin
  if current_user in ('anon', 'authenticated') then
    if tg_op = 'INSERT' then
      new.user_id := null;
    else
      new.user_id := old.user_id;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists proteger_vinculo_do_barbeiro on public.barbeiros;
create trigger proteger_vinculo_do_barbeiro
  before insert or update on public.barbeiros
  for each row execute function public.proteger_vinculo_do_barbeiro();

-- ---------- quem é a sessão ----------
create or replace function public.barbeiro_da_sessao()
returns uuid
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid    uuid := auth.uid();
  v_pedido text;
  v_id     uuid;
begin
  if v_uid is null then
    return null;
  end if;

  v_pedido := nullif(current_setting('request.headers', true), '')::json->>'x-barbos-perfil';

  if v_pedido ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select b.id into v_id
    from public.barbeiros b
    where b.id = v_pedido::uuid and b.user_id = v_uid and b.ativo;
    if v_id is not null then
      return v_id;
    end if;
  end if;

  -- Sem escolha válida: a dona é a dona; quem só é barbeiro, é barbeiro.
  if exists (select 1 from public.barbearias where id = v_uid) then
    return null;
  end if;

  select b.id into v_id
  from public.barbeiros b
  where b.user_id = v_uid and b.ativo
  order by b.criado_em, b.id
  limit 1;
  return v_id;
end $$;

create or replace function public.barbearia_da_sessao()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select b.barbearia_id from public.barbeiros b where b.id = public.barbeiro_da_sessao()),
    auth.uid()
  )
$$;

create or replace function public.barbearia_dona()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select case when public.barbeiro_da_sessao() is null then auth.uid() end
$$;

-- A dona alcança a agenda da casa inteira; o barbeiro, só a dele.
create or replace function public.agenda_ao_alcance(p_barbearia uuid, p_barbeiro uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    auth.uid() is not null
    and p_barbearia = public.barbearia_da_sessao()
    and (public.barbeiro_da_sessao() is null or p_barbeiro = public.barbeiro_da_sessao()),
    false
  )
$$;

-- As políticas também são avaliadas para `anon`: sem o execute, a leitura
-- sem sessão viraria erro em vez de lista vazia.
grant execute on function
  public.barbeiro_da_sessao(), public.barbearia_da_sessao(),
  public.barbearia_dona(), public.agenda_ao_alcance(uuid, uuid)
to anon, authenticated;

-- ---------- horário e bloqueio do barbeiro ----------
create table if not exists public.horarios_barbeiro (
  barbeiro_id       uuid primary key,
  barbearia_id      uuid not null,
  dias_atendimento  smallint[] not null
    check (cardinality(dias_atendimento) between 1 and 7
           and dias_atendimento <@ array[0,1,2,3,4,5,6]::smallint[]),
  abre              time not null,
  fecha             time not null check (fecha > abre),
  por_turno         boolean not null default false,
  manha_abre        time,
  manha_fecha       time,
  tarde_abre        time,
  tarde_fecha       time,
  atualizado_em     timestamptz not null default now(),
  foreign key (barbearia_id, barbeiro_id)
    references public.barbeiros (barbearia_id, id) on delete cascade,
  check (not por_turno or (
    manha_abre is not null and manha_fecha is not null
    and tarde_abre is not null and tarde_fecha is not null
    and manha_abre < manha_fecha and manha_fecha <= tarde_abre and tarde_abre < tarde_fecha))
);
comment on table public.horarios_barbeiro is
  'Expediente próprio do barbeiro, DENTRO do da barbearia. Sem linha = segue a casa — 0052.';

create table if not exists public.bloqueios_barbeiro (
  id            uuid primary key default gen_random_uuid(),
  barbearia_id  uuid not null,
  barbeiro_id   uuid not null,
  tipo          text not null check (tipo in ('folga', 'ferias', 'bloqueio')),
  inicio        date not null,
  fim           date not null,
  hora_inicio   time,
  hora_fim      time,
  criado_em     timestamptz not null default now(),
  foreign key (barbearia_id, barbeiro_id)
    references public.barbeiros (barbearia_id, id) on delete cascade,
  check (fim >= inicio and fim - inicio <= 366),
  check ((hora_inicio is null) = (hora_fim is null)),
  check (hora_inicio is null or hora_fim > hora_inicio)
);
comment on table public.bloqueios_barbeiro is
  'Folga, férias e pausa do barbeiro. Horas nulas = dia inteiro. Não cancela quem já está marcado — 0052.';
create index if not exists bloqueios_barbeiro_idx
  on public.bloqueios_barbeiro (barbeiro_id, inicio, fim);

drop trigger if exists tocar_horarios_barbeiro on public.horarios_barbeiro;
create trigger tocar_horarios_barbeiro
  before update on public.horarios_barbeiro
  for each row execute function public.tocar_atualizado_em();

alter table public.horarios_barbeiro  enable row level security;
alter table public.bloqueios_barbeiro enable row level security;
revoke all on public.horarios_barbeiro, public.bloqueios_barbeiro from anon, authenticated;
grant select, insert, update, delete on public.horarios_barbeiro, public.bloqueios_barbeiro to authenticated;

drop policy if exists "horario ao alcance" on public.horarios_barbeiro;
create policy "horario ao alcance" on public.horarios_barbeiro
  for all to authenticated
  using (public.agenda_ao_alcance(barbearia_id, barbeiro_id))
  with check (public.agenda_ao_alcance(barbearia_id, barbeiro_id));
drop policy if exists "bloqueio ao alcance" on public.bloqueios_barbeiro;
create policy "bloqueio ao alcance" on public.bloqueios_barbeiro
  for all to authenticated
  using (public.agenda_ao_alcance(barbearia_id, barbeiro_id))
  with check (public.agenda_ao_alcance(barbearia_id, barbeiro_id));

-- O outro lado da fila de `criar_agendamento_publico`: ver a trava lá.
create or replace function public.bloqueio_em_fila()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform 1 from public.barbeiros where id = new.barbeiro_id for update;
  return new;
end $$;
drop trigger if exists bloqueio_em_fila on public.bloqueios_barbeiro;
create trigger bloqueio_em_fila
  before insert or update on public.bloqueios_barbeiro
  for each row execute function public.bloqueio_em_fila();

create or replace function public.cabe_no_horario_do_barbeiro(
  p_barbeiro uuid, p_data date, p_horario time, p_duracao integer)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  h     record;
  v_ini integer := extract(epoch from p_horario) / 60;
  v_fim integer := extract(epoch from p_horario) / 60 + p_duracao;
begin
  select * into h from public.horarios_barbeiro where barbeiro_id = p_barbeiro;
  if not found then
    return true;
  end if;
  if not (extract(dow from p_data)::smallint = any (h.dias_atendimento)) then
    return false;
  end if;
  if h.por_turno then
    return (v_ini >= extract(epoch from h.manha_abre) / 60 and v_fim <= extract(epoch from h.manha_fecha) / 60)
        or (v_ini >= extract(epoch from h.tarde_abre) / 60 and v_fim <= extract(epoch from h.tarde_fecha) / 60);
  end if;
  return v_ini >= extract(epoch from h.abre) / 60 and v_fim <= extract(epoch from h.fecha) / 60;
end $$;

create or replace function public.barbeiro_bloqueado(
  p_barbeiro uuid, p_data date, p_horario time, p_duracao integer)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.bloqueios_barbeiro q
    where q.barbeiro_id = p_barbeiro
      and p_data between q.inicio and q.fim
      and (q.hora_inicio is null or (
        extract(epoch from q.hora_inicio) / 60 < extract(epoch from p_horario) / 60 + p_duracao
        and extract(epoch from q.hora_fim) / 60 > extract(epoch from p_horario) / 60))
  )
$$;

revoke execute on function
  public.cabe_no_horario_do_barbeiro(uuid, date, time, integer),
  public.barbeiro_bloqueado(uuid, date, time, integer),
  public.bloqueio_em_fila(), public.proteger_vinculo_do_barbeiro()
from public, anon, authenticated;

-- A agenda interna pergunta aqui antes de gravar. Nulo = pode marcar.
create or replace function public.motivo_para_nao_marcar(
  p_barbeiro uuid, p_data date, p_horario time, p_duracao integer)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.barbeiros b
    where b.id = p_barbeiro and public.agenda_ao_alcance(b.barbearia_id, b.id)
  ) then
    return 'barbeiro';
  elsif not public.cabe_no_horario_do_barbeiro(p_barbeiro, p_data, p_horario, p_duracao) then
    return 'horario';
  elsif public.barbeiro_bloqueado(p_barbeiro, p_data, p_horario, p_duracao) then
    return 'bloqueio';
  end if;
  return null;
end $$;

-- ---------- o convite ----------
create table if not exists public.convites_barbeiro (
  id            uuid primary key default gen_random_uuid(),
  barbearia_id  uuid not null references public.barbearias(id) on delete cascade,
  -- O profissional de destino. Nulo = profissional novo, criado no aceite.
  barbeiro_id   uuid,
  email         text not null check (email = lower(btrim(email)) and char_length(email) between 5 and 254),
  -- 244 bits sorteados. É a chave do link, e só `convidar_barbeiro` e
  -- `convites_da_equipe` devolvem, só para a dona.
  codigo        text not null unique
                default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  situacao      text not null default 'pendente'
                check (situacao in ('pendente', 'aceito', 'cancelado', 'substituido')),
  expira_em     timestamptz not null default now() + interval '7 days',
  criado_em     timestamptz not null default now(),
  aceito_em     timestamptz,
  aceito_por    uuid references auth.users(id) on delete set null,
  foreign key (barbearia_id, barbeiro_id)
    references public.barbeiros (barbearia_id, id) on delete cascade,
  check ((situacao = 'aceito') = (aceito_em is not null))
);
comment on table public.convites_barbeiro is
  'Convite de barbeiro. Fechada para a API: só as funções da 0052 leem e escrevem. O link é secreto — não registrar em log.';

create unique index if not exists convites_barbeiro_pendente_email
  on public.convites_barbeiro (barbearia_id, email) where situacao = 'pendente';
create unique index if not exists convites_barbeiro_pendente_destino
  on public.convites_barbeiro (barbeiro_id) where situacao = 'pendente' and barbeiro_id is not null;

alter table public.convites_barbeiro enable row level security;
revoke all on public.convites_barbeiro from anon, authenticated;

create or replace function public.convite_em_json(c public.convites_barbeiro)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', c.id,
    'email', c.email,
    'barbeiroId', c.barbeiro_id,
    'nome', (select b.nome from public.barbeiros b where b.id = c.barbeiro_id),
    'situacao', case when c.situacao = 'pendente' and now() >= c.expira_em then 'expirado' else c.situacao end,
    -- O código só sai enquanto o link vale.
    'codigo', case when c.situacao = 'pendente' and now() < c.expira_em then c.codigo end,
    'expiraEm', c.expira_em,
    'criadoEm', c.criado_em)
$$;

create or replace function public.convidar_barbeiro(p_email text, p_barbeiro uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_casa  uuid := public.barbearia_dona();
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_alvo  record;
  v_c     public.convites_barbeiro;
begin
  -- A trava serializa os convites da casa: dois cliques no mesmo segundo
  -- andam em fila, e o segundo encontra o convite do primeiro.
  perform 1 from public.barbearias where id = v_casa for update;
  if not found then
    raise exception 'só a barbearia convida' using errcode = '42501';
  end if;

  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(v_email) > 254 then
    return jsonb_build_object('ok', false, 'motivo', 'email', 'erro', 'Escreva um e-mail válido.');
  end if;
  if exists (select 1 from auth.users u where u.id = v_casa and lower(u.email) = v_email) then
    return jsonb_build_object('ok', false, 'motivo', 'email',
      'erro', 'Esse é o e-mail da barbearia. Use o e-mail pessoal do barbeiro.');
  end if;

  if p_barbeiro is not null then
    select b.id, b.user_id into v_alvo
    from public.barbeiros b
    where b.id = p_barbeiro and b.barbearia_id = v_casa and b.ativo;
    if not found then
      return jsonb_build_object('ok', false, 'motivo', 'barbeiro', 'erro', 'Esse barbeiro não está mais na equipe.');
    end if;
    if v_alvo.user_id is not null then
      return jsonb_build_object('ok', false, 'motivo', 'vinculado', 'erro', 'Esse barbeiro já tem acesso.');
    end if;
  end if;

  if exists (
    select 1 from public.barbeiros b join auth.users u on u.id = b.user_id
    where b.barbearia_id = v_casa and b.ativo and lower(u.email) = v_email
  ) then
    return jsonb_build_object('ok', false, 'motivo', 'vinculado', 'erro', 'Esse profissional já possui acesso.');
  end if;

  -- Vencido, ou de quem já saiu da equipe, não segura a vaga: sai do
  -- caminho e o link velho morre.
  update public.convites_barbeiro c
     set situacao = 'substituido'
   where c.barbearia_id = v_casa and c.situacao = 'pendente'
     and (c.email = v_email or c.barbeiro_id = p_barbeiro)
     and (now() >= c.expira_em
       or exists (select 1 from public.barbeiros b where b.id = c.barbeiro_id and not b.ativo));

  select * into v_c from public.convites_barbeiro
   where barbearia_id = v_casa and situacao = 'pendente' and email = v_email;
  if found then
    if v_c.barbeiro_id is not distinct from p_barbeiro then
      return jsonb_build_object('ok', true, 'jaExistia', true, 'convite', public.convite_em_json(v_c));
    end if;
    return jsonb_build_object('ok', false, 'motivo', 'pendente',
      'erro', 'Já existe um convite pendente para esse e-mail nesta barbearia. Cancele aquele antes de gerar outro.');
  end if;

  if p_barbeiro is not null and exists (
    select 1 from public.convites_barbeiro where barbeiro_id = p_barbeiro and situacao = 'pendente'
  ) then
    return jsonb_build_object('ok', false, 'motivo', 'pendente',
      'erro', 'Esse barbeiro já tem um convite pendente para outro e-mail. Cancele aquele antes de gerar outro.');
  end if;

  insert into public.convites_barbeiro (barbearia_id, barbeiro_id, email)
  values (v_casa, p_barbeiro, v_email)
  returning * into v_c;
  return jsonb_build_object('ok', true, 'jaExistia', false, 'convite', public.convite_em_json(v_c));
end $$;

-- O último convite de cada destino (barbeiro, ou e-mail quando é novo), e
-- só o que ainda pede alguma ação. Cancelado de gente nova some em 30 dias.
create or replace function public.convites_da_equipe()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_casa uuid := public.barbearia_dona();
begin
  if not exists (select 1 from public.barbearias where id = v_casa) then
    raise exception 'só a barbearia vê os convites' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(public.convite_em_json(x::public.convites_barbeiro) order by x.criado_em desc)
    from (
      select distinct on (coalesce(c.barbeiro_id::text, c.email)) c.*
      from public.convites_barbeiro c
      where c.barbearia_id = v_casa
      order by coalesce(c.barbeiro_id::text, c.email), c.criado_em desc
    ) x
    where x.situacao in ('pendente', 'cancelado')
      and case when x.barbeiro_id is null then x.criado_em > now() - interval '30 days'
          else exists (select 1 from public.barbeiros b where b.id = x.barbeiro_id and b.ativo) end
      -- Quem foi convidado de novo pela linha, e aceitou, não volta aqui.
      and not exists (
        select 1 from public.barbeiros b join auth.users u on u.id = b.user_id
        where b.barbearia_id = v_casa and b.ativo
          and (b.id = x.barbeiro_id or lower(u.email) = x.email))
  ), '[]'::jsonb);
end $$;

-- Quem já tem acesso, para a tabela da equipe.
create or replace function public.acessos_da_equipe()
returns table (barbeiro_id uuid, email text)
language sql
stable
security definer
set search_path = public
as $$
  select b.id, u.email::text
  from public.barbeiros b join auth.users u on u.id = b.user_id
  where b.barbearia_id = public.barbearia_dona() and b.ativo
$$;

create or replace function public.cancelar_convite_barbeiro(p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.convites_barbeiro
     set situacao = 'cancelado'
   where id = p_id and barbearia_id = public.barbearia_dona() and situacao = 'pendente';
  return found;
end $$;

-- A tela do convite. Sem sessão: o código é a chave. Só lê — abrir o link
-- quantas vezes for não gasta nada.
create or replace function public.ver_convite_barbeiro(p_codigo text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  c record;
begin
  select k.*, ba.nome as casa, b.nome as barbeiro, b.ativo, b.user_id
  into c
  from public.convites_barbeiro k
  join public.barbearias ba on ba.id = k.barbearia_id
  left join public.barbeiros b on b.id = k.barbeiro_id
  where k.codigo = p_codigo;

  if not found then
    return jsonb_build_object('estado', 'invalido');
  elsif c.situacao = 'aceito' then
    return jsonb_build_object('estado', 'usado');
  elsif c.situacao <> 'pendente'
     or (c.barbeiro_id is not null and (not c.ativo or c.user_id is not null)) then
    return jsonb_build_object('estado', 'cancelado');
  elsif now() >= c.expira_em then
    return jsonb_build_object('estado', 'expirado');
  end if;

  return jsonb_build_object(
    'estado', 'valido',
    'barbearia', c.casa,
    'email', c.email,
    'nome', c.barbeiro,
    'novo', c.barbeiro_id is null,
    'temConta', exists (select 1 from auth.users u where lower(u.email) = c.email));
end $$;

-- O vínculo. INTERNA: quem chama é o gatilho da conta nova e o aceite de
-- quem já tem conta. Tudo ou nada — ou o convite vira vínculo inteiro, ou
-- nada mudou e dá para tentar de novo.
create or replace function public.vincular_barbeiro(
  p_codigo text, p_user uuid, p_email text, p_nome text, p_telefone text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  c      public.convites_barbeiro;
  v_id   uuid;
  v_nome text := left(btrim(regexp_replace(coalesce(p_nome, ''), '\s+', ' ', 'g')), 80);
  v_tel  text := public.normalizar_telefone(p_telefone);
begin
  -- A trava: dois aceites no mesmo segundo andam em fila.
  select * into c from public.convites_barbeiro where codigo = p_codigo for update;

  if c.id is null then
    raise exception 'convite inválido' using errcode = 'P0001', hint = 'invalido';
  end if;
  if lower(btrim(coalesce(p_email, ''))) <> c.email then
    raise exception 'convite de outro e-mail' using errcode = 'P0001', hint = 'outro_email';
  end if;
  if c.situacao = 'aceito' and c.aceito_por = p_user then
    -- A resposta se perdeu no caminho e a pessoa tentou de novo.
    select b.id into v_id from public.barbeiros b
     where b.barbearia_id = c.barbearia_id and b.user_id = p_user and b.ativo;
    if v_id is not null then
      return v_id;
    end if;
  end if;
  if c.situacao = 'aceito' then
    raise exception 'convite já usado' using errcode = 'P0001', hint = 'usado';
  elsif c.situacao <> 'pendente' then
    raise exception 'convite cancelado' using errcode = 'P0001', hint = 'cancelado';
  elsif now() >= c.expira_em then
    raise exception 'convite expirado' using errcode = 'P0001', hint = 'expirado';
  end if;
  if exists (
    select 1 from public.barbeiros b
    where b.barbearia_id = c.barbearia_id and b.user_id = p_user and b.ativo
  ) then
    raise exception 'conta já vinculada' using errcode = 'P0001', hint = 'ja_vinculado';
  end if;

  if c.barbeiro_id is not null then
    -- O profissional que já existe: SÓ o `user_id` muda. O id, a agenda e
    -- tudo o que aponta para ele ficam como estão.
    update public.barbeiros
       set user_id = p_user
     where id = c.barbeiro_id and barbearia_id = c.barbearia_id
       and ativo and user_id is null
    returning id into v_id;
    if v_id is null then
      raise exception 'barbeiro indisponível' using errcode = 'P0001', hint = 'cancelado';
    end if;
  else
    -- Voltou para a equipe com a mesma conta: é a mesma pessoa, e o
    -- histórico dela está na linha antiga.
    update public.barbeiros set ativo = true
     where id = (
       select b.id from public.barbeiros b
       where b.barbearia_id = c.barbearia_id and b.user_id = p_user and not b.ativo
       order by b.atualizado_em desc limit 1)
    returning id into v_id;

    if v_id is null then
      if v_nome = '' or v_tel is null or v_tel !~ '^[0-9]{10,11}$' then
        raise exception 'faltam nome e telefone' using errcode = 'P0001', hint = 'dados';
      end if;
      insert into public.barbeiros (barbearia_id, nome, telefone, user_id)
      values (c.barbearia_id, v_nome, btrim(p_telefone), p_user)
      returning id into v_id;
    end if;
  end if;

  update public.convites_barbeiro
     set situacao = 'aceito', aceito_em = now(), aceito_por = p_user, barbeiro_id = v_id
   where id = c.id;
  return v_id;
end $$;

-- Quem já tem conta. O e-mail vem de `auth.users`, nunca do navegador.
create or replace function public.aceitar_convite_barbeiro(
  p_codigo text, p_nome text default null, p_telefone text default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text;
begin
  select u.email into v_email from auth.users u where u.id = auth.uid();
  if v_email is null then
    raise exception 'sem sessão' using errcode = '42501';
  end if;
  return public.vincular_barbeiro(p_codigo, auth.uid(), v_email, p_nome, p_telefone);
end $$;

-- ---------- a sessão, para a tela ----------
create or replace function public.meu_acesso()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'papel', case when b.id is not null then 'barbeiro'
                  when ba.id is not null then 'barbearia'
                  else 'nenhum' end,
    'barbearia', case when ba.id is not null then jsonb_build_object(
      'id', ba.id, 'nome', ba.nome, 'slug', ba.slug,
      'pagamentoAtivo', ba.pagamento_ativo,
      -- Dados da conta: só para a dona dela.
      'telefone', case when b.id is null then ba.telefone end,
      'admin', b.id is null and ba.admin) end,
    'barbeiro', case when b.id is not null then jsonb_build_object(
      'id', b.id, 'nome', b.nome, 'telefone', b.telefone,
      'instagram', b.instagram, 'foto', b.foto,
      'email', (select u.email from auth.users u where u.id = auth.uid())) end,
    'perfis', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'nome', p.nome) order by p.ordem, p.nome)
      from (
        select 'barbearia' as id, x.nome, 0 as ordem from public.barbearias x where x.id = auth.uid()
        union all
        select y.id::text, z.nome, 1
        from public.barbeiros y join public.barbearias z on z.id = y.barbearia_id
        where y.user_id = auth.uid() and y.ativo
      ) p), '[]'::jsonb))
  from (select public.barbeiro_da_sessao() as barbeiro, public.barbearia_da_sessao() as casa) s
  left join public.barbeiros  b  on b.id = s.barbeiro
  left join public.barbearias ba on ba.id = s.casa
$$;

-- O barbeiro não escreve em `barbeiros` direto: a linha também guarda a
-- casa, o vínculo e o `ativo`. Aqui passam os campos dele, e mais nada.
create or replace function public.salvar_meu_perfil(p_nome text, p_telefone text, p_instagram text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.normalizar_telefone(p_telefone) !~ '^[0-9]{10,11}$' then
    raise exception 'telefone inválido' using errcode = '23514';
  end if;
  update public.barbeiros
     set nome = left(btrim(p_nome), 80),
         telefone = btrim(p_telefone),
         instagram = nullif(lower(ltrim(btrim(coalesce(p_instagram, '')), '@')), '')
   where id = public.barbeiro_da_sessao();
  return found;
end $$;

-- Troca o caminho e devolve o antigo, para o servidor apagar o arquivo.
create or replace function public.salvar_minha_foto(p_foto text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id     uuid := public.barbeiro_da_sessao();
  v_antiga text;
begin
  select foto into v_antiga from public.barbeiros where id = v_id for update;
  if not found then
    raise exception 'sem perfil de barbeiro' using errcode = '42501';
  end if;
  update public.barbeiros set foto = p_foto where id = v_id;
  return v_antiga;
end $$;

revoke execute on function
  public.vincular_barbeiro(text, uuid, text, text, text),
  public.convite_em_json(public.convites_barbeiro)
from public, anon, authenticated;

revoke execute on function
  public.motivo_para_nao_marcar(uuid, date, time, integer),
  public.convidar_barbeiro(text, uuid), public.convites_da_equipe(),
  public.acessos_da_equipe(), public.cancelar_convite_barbeiro(uuid),
  public.aceitar_convite_barbeiro(text, text, text), public.meu_acesso(),
  public.salvar_meu_perfil(text, text, text), public.salvar_minha_foto(text)
from public, anon;
grant execute on function
  public.motivo_para_nao_marcar(uuid, date, time, integer),
  public.convidar_barbeiro(text, uuid), public.convites_da_equipe(),
  public.acessos_da_equipe(), public.cancelar_convite_barbeiro(uuid),
  public.aceitar_convite_barbeiro(text, text, text), public.meu_acesso(),
  public.salvar_meu_perfil(text, text, text), public.salvar_minha_foto(text)
to authenticated;
grant execute on function public.ver_convite_barbeiro(text) to anon, authenticated;

-- ============================================================
-- Políticas
-- ============================================================
--
-- As da dona são as mesmas, com `barbearia_dona()` no lugar de `auth.uid()`.
-- `(select ...)`: o banco calcula uma vez por consulta, e não por linha.

alter policy "agenda da propria barbearia" on public.agendamentos
  using (barbearia_id = (select public.barbearia_dona()))
  with check (barbearia_id = (select public.barbearia_dona()));
alter policy "assinaturas da propria barbearia" on public.assinaturas_push
  using (barbearia_id = (select public.barbearia_dona()))
  with check (barbearia_id = (select public.barbearia_dona()));
alter policy "ve a propria barbearia" on public.barbearias
  using (id = (select public.barbearia_dona()));
alter policy "edita a propria barbearia" on public.barbearias
  using (id = (select public.barbearia_dona()))
  with check (id = (select public.barbearia_dona()));
alter policy "barbeiros da propria barbearia" on public.barbeiros
  using (barbearia_id = (select public.barbearia_dona()))
  with check (barbearia_id = (select public.barbearia_dona()));
alter policy "clientes da propria barbearia" on public.clientes
  using (barbearia_id = (select public.barbearia_dona()))
  with check (barbearia_id = (select public.barbearia_dona()));
alter policy "configuracao da propria barbearia" on public.configuracao_agenda
  using (barbearia_id = (select public.barbearia_dona()))
  with check (barbearia_id = (select public.barbearia_dona()));
alter policy "convites da propria barbearia" on public.convites_agendamento
  using (barbearia_id = (select public.barbearia_dona()))
  with check (barbearia_id = (select public.barbearia_dona()));
alter policy "folgas da propria barbearia" on public.folgas
  using (barbearia_id = (select public.barbearia_dona()))
  with check (barbearia_id = (select public.barbearia_dona()));
alter policy "le os proprios horarios fixos" on public.horarios_fixos
  using (public.agenda_ao_alcance(barbearia_id, barbeiro_id));
alter policy "le os proprios pulos" on public.horarios_fixos_pulos
  using (exists (select 1 from public.horarios_fixos f
                 where f.id = horario_fixo_id
                   and public.agenda_ao_alcance(f.barbearia_id, f.barbeiro_id)));
alter policy "itens de venda da propria barbearia" on public.itens_venda
  using (exists (select 1 from public.vendas v
                 where v.id = venda_id and v.barbearia_id = (select public.barbearia_dona())));
alter policy "produtos da propria barbearia" on public.produtos
  using (barbearia_id = (select public.barbearia_dona()))
  with check (barbearia_id = (select public.barbearia_dona()));
alter policy "registro manual da propria barbearia" on public.registros_servico_manual
  using (barbearia_id = (select public.barbearia_dona()))
  with check (barbearia_id = (select public.barbearia_dona()));
alter policy "servicos da propria barbearia" on public.servicos
  using (barbearia_id = (select public.barbearia_dona()))
  with check (barbearia_id = (select public.barbearia_dona()));
alter policy "vendas da propria barbearia" on public.vendas
  using (barbearia_id = (select public.barbearia_dona()));

-- As do barbeiro. Agenda: a dele, para ler, marcar e editar. Excluir é só
-- pela função, que devolve o estoque.
drop policy if exists "barbeiro le a propria agenda" on public.agendamentos;
create policy "barbeiro le a propria agenda" on public.agendamentos
  for select to authenticated
  using (barbeiro_id = (select public.barbeiro_da_sessao()));
drop policy if exists "barbeiro marca na propria agenda" on public.agendamentos;
create policy "barbeiro marca na propria agenda" on public.agendamentos
  for insert to authenticated
  with check (barbeiro_id = (select public.barbeiro_da_sessao())
    and barbearia_id = (select public.barbearia_da_sessao())
    and exists (select 1 from public.servicos s
                where s.id = servico_id and s.barbearia_id = (select public.barbearia_da_sessao())));
drop policy if exists "barbeiro edita a propria agenda" on public.agendamentos;
create policy "barbeiro edita a propria agenda" on public.agendamentos
  for update to authenticated
  using (barbeiro_id = (select public.barbeiro_da_sessao()))
  with check (barbeiro_id = (select public.barbeiro_da_sessao())
    and barbearia_id = (select public.barbearia_da_sessao())
    and exists (select 1 from public.servicos s
                where s.id = servico_id and s.barbearia_id = (select public.barbearia_da_sessao())));

drop policy if exists "barbeiro se ve" on public.barbeiros;
create policy "barbeiro se ve" on public.barbeiros
  for select to authenticated
  using (id = (select public.barbeiro_da_sessao()));

-- Cliente é da casa; o barbeiro vê os que ele atende.
drop policy if exists "barbeiro ve quem atende" on public.clientes;
create policy "barbeiro ve quem atende" on public.clientes
  for select to authenticated
  using ((select public.barbeiro_da_sessao()) is not null
    and exists (select 1 from public.agendamentos a
                where a.cliente_id = clientes.id
                  and a.barbeiro_id = (select public.barbeiro_da_sessao())));

drop policy if exists "barbeiro le o cardapio" on public.servicos;
create policy "barbeiro le o cardapio" on public.servicos
  for select to authenticated
  using ((select public.barbeiro_da_sessao()) is not null
    and barbearia_id = (select public.barbearia_da_sessao()));
drop policy if exists "barbeiro le o expediente" on public.configuracao_agenda;
create policy "barbeiro le o expediente" on public.configuracao_agenda
  for select to authenticated
  using ((select public.barbeiro_da_sessao()) is not null
    and barbearia_id = (select public.barbearia_da_sessao()));
drop policy if exists "barbeiro le as folgas da casa" on public.folgas;
create policy "barbeiro le as folgas da casa" on public.folgas
  for select to authenticated
  using ((select public.barbeiro_da_sessao()) is not null
    and barbearia_id = (select public.barbearia_da_sessao()));

-- Só o que está à venda, que é o que ele lança no atendimento. O insumo
-- sem preço continua sendo assunto do Estoque.
drop policy if exists "barbeiro le o que esta a venda" on public.produtos;
create policy "barbeiro le o que esta a venda" on public.produtos
  for select to authenticated
  using ((select public.barbeiro_da_sessao()) is not null
    and barbearia_id = (select public.barbearia_da_sessao())
    and preco_centavos > 0);

-- O consumo dos atendimentos dele. A venda avulsa da loja é da casa.
drop policy if exists "barbeiro le o consumo da propria agenda" on public.vendas;
create policy "barbeiro le o consumo da propria agenda" on public.vendas
  for select to authenticated
  using ((select public.barbeiro_da_sessao()) is not null
    and exists (select 1 from public.agendamentos a
                where a.id = agendamento_id
                  and a.barbeiro_id = (select public.barbeiro_da_sessao())));
drop policy if exists "barbeiro le os itens da propria agenda" on public.itens_venda;
create policy "barbeiro le os itens da propria agenda" on public.itens_venda
  for select to authenticated
  using ((select public.barbeiro_da_sessao()) is not null
    and exists (select 1 from public.vendas v
                join public.agendamentos a on a.id = v.agendamento_id
                where v.id = venda_id
                  and a.barbeiro_id = (select public.barbeiro_da_sessao())));

-- ============================================================
-- A foto
-- ============================================================
--
-- Bucket PÚBLICO: a foto aparece na página de agendamento, que não tem
-- sessão para assinar endereço. O nome do arquivo é sorteado. Só o próprio
-- barbeiro envia e apaga, e só na pasta dele.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('barbeiros', 'barbeiros', true, 2097152, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Definer: a política roda como quem envia, e o RLS de `barbeiros` depende
-- do perfil em uso, que o Storage não recebe.
create or replace function public.pasta_de_foto_minha(p_caminho text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.barbeiros b
    where b.user_id = auth.uid() and b.ativo
      and b.id::text = split_part(p_caminho, '/', 1))
$$;
revoke execute on function public.pasta_de_foto_minha(text) from public, anon;
grant execute on function public.pasta_de_foto_minha(text) to authenticated;

drop policy if exists "foto do barbeiro: ele ve a propria pasta" on storage.objects;
create policy "foto do barbeiro: ele ve a propria pasta" on storage.objects
  for select to authenticated
  using (bucket_id = 'barbeiros' and public.pasta_de_foto_minha(name));
drop policy if exists "foto do barbeiro: ele envia" on storage.objects;
create policy "foto do barbeiro: ele envia" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'barbeiros' and public.pasta_de_foto_minha(name));
drop policy if exists "foto do barbeiro: ele apaga" on storage.objects;
create policy "foto do barbeiro: ele apaga" on storage.objects
  for delete to authenticated
  using (bucket_id = 'barbeiros' and public.pasta_de_foto_minha(name));

-- ============================================================
-- Funções que já existiam
-- ============================================================
--
-- O corpo é o que está no ar, igual. Muda só QUEM a sessão alcança
-- (`agenda_ao_alcance` no lugar de `auth.uid()`) e, no agendamento, a
-- conferência do horário e do bloqueio do barbeiro.

CREATE OR REPLACE FUNCTION public.agendamento_novo_tem_cliente()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
begin
  if new.cliente_id is null
     and (auth.uid() is null or public.barbearia_da_sessao() is distinct from new.barbearia_id) then
    raise exception 'Agendamento novo precisa de um cliente (telefone com DDD).'
      using errcode = '23502';
  end if;
  return new;
end $function$
;

CREATE OR REPLACE FUNCTION public.ajustar_comanda(p_agendamento_id uuid, p_mudancas jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_barbearia uuid;
  v_barbeiro  uuid;
  v_mudanca   jsonb;
  v_item      record;
  v_produto   record;
  v_delta     integer;
  v_qtd       integer;
  v_venda_id  uuid;
  v_mexeu     integer := 0;
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', false, 'erro', 'Sua sessão expirou. Entre de novo.');
  end if;

  select a.barbearia_id, a.barbeiro_id into v_barbearia, v_barbeiro
  from public.agendamentos a
  where a.id = p_agendamento_id;

  if v_barbearia is null or not public.agenda_ao_alcance(v_barbearia, v_barbeiro) then
    return jsonb_build_object('ok', false, 'erro', 'Esse agendamento não é da sua agenda.');
  end if;

  if p_mudancas is null or jsonb_typeof(p_mudancas) <> 'array' then
    return jsonb_build_object('ok', false, 'erro', 'Nada para alterar.');
  end if;

  -- Bloco com tratamento = subtransação: o `raise` lá dentro desfaz todas as
  -- linhas já mexidas neste laço, inclusive as baixas de estoque.
  begin
    for v_mudanca in select * from jsonb_array_elements(p_mudancas)
    loop
      v_qtd := coalesce((v_mudanca->>'quantidade')::integer, -1);

      if v_qtd < 0 or v_qtd > 99 then
        raise exception using errcode = 'BR001',
          message = 'Quantidade tem que ser de 0 a 99.';
      end if;

      -- ---------- linha que já existe: alterar ou remover ----------
      if (v_mudanca->>'item_id') is not null then

        select
          i.id,
          i.quantidade,
          i.produto_id,
          i.nome,
          v.id as venda_id
        into v_item
        from public.itens_venda i
        join public.vendas v on v.id = i.venda_id
        where i.id = (v_mudanca->>'item_id')::uuid
          and v.agendamento_id = p_agendamento_id
          and v.barbearia_id = v_barbearia
        for update of i, v;

        if not found then
          raise exception using errcode = 'BR001',
            message = 'Um dos itens já não está neste atendimento. Recarregue a página.';
        end if;

        -- Positivo = vai sair mais do estoque; negativo = volta pra prateleira.
        v_delta := v_qtd - v_item.quantidade;

        if v_delta <> 0 then
          update public.produtos
          set unidades = unidades - v_delta
          where id = v_item.produto_id
            and barbearia_id = v_barbearia
            and unidades - v_delta >= 0;

          if not found then
            raise exception using errcode = 'BR001',
              message = 'Não tem estoque suficiente de ' || v_item.nome || '.';
          end if;
        end if;

        if v_qtd = 0 then
          delete from public.itens_venda where id = v_item.id;
        else
          update public.itens_venda set quantidade = v_qtd where id = v_item.id;
        end if;

        v_mexeu := v_mexeu + 1;

      -- ---------- linha nova: acrescentar ----------
      elsif (v_mudanca->>'produto_id') is not null then

        if v_qtd < 1 then
          continue;
        end if;

        select p.id, p.nome, p.preco_centavos, p.unidades
        into v_produto
        from public.produtos p
        where p.id = (v_mudanca->>'produto_id')::uuid
          and p.barbearia_id = v_barbearia
        for update;

        if not found then
          raise exception using errcode = 'BR001',
            message = 'Produto não encontrado nesta barbearia.';
        end if;

        if v_produto.preco_centavos <= 0 then
          raise exception using errcode = 'BR001',
            message = v_produto.nome || ' está sem preço. Defina no estoque antes de lançar.';
        end if;

        if v_produto.unidades < v_qtd then
          raise exception using errcode = 'BR001',
            message = 'Só tem ' || v_produto.unidades || ' un. de ' || v_produto.nome || '.';
        end if;

        -- Uma venda por lançamento, igual à loja: assim o histórico continua
        -- sendo "o que foi comprado numa hora", e não um saco que cresce.
        insert into public.vendas (barbearia_id, total_centavos, status, agendamento_id)
        values (
          v_barbearia,
          v_produto.preco_centavos * v_qtd,
          'confirmada',
          p_agendamento_id
        )
        returning id into v_venda_id;

        -- Nome e preço congelados aqui, como na compra pela loja.
        insert into public.itens_venda (
          venda_id, produto_id, nome, preco_centavos, quantidade
        ) values (
          v_venda_id,
          v_produto.id,
          v_produto.nome,
          v_produto.preco_centavos,
          v_qtd
        );

        update public.produtos
        set unidades = unidades - v_qtd
        where id = v_produto.id;

        v_mexeu := v_mexeu + 1;

      else
        raise exception using errcode = 'BR001',
          message = 'Mudança sem item_id nem produto_id.';
      end if;
    end loop;

    -- O total da venda é derivado dos itens: recalcular é mais barato que
    -- manter somado à mão em três lugares e descobrir a diferença no caixa.
    update public.vendas v
    set total_centavos = coalesce(
      (select sum(i.preco_centavos * i.quantidade)
         from public.itens_venda i
        where i.venda_id = v.id),
      0
    )
    where v.agendamento_id = p_agendamento_id
      and v.barbearia_id = v_barbearia;

    -- Venda que ficou sem item nenhum sai: R$ 0,00 pendurado no atendimento
    -- vira linha fantasma no relatório.
    delete from public.vendas v
    where v.agendamento_id = p_agendamento_id
      and v.barbearia_id = v_barbearia
      and not exists (
        select 1 from public.itens_venda i where i.venda_id = v.id
      );

  exception
    when sqlstate 'BR001' then
      -- Só o erro de regra vira resposta. Falha de verdade (constraint,
      -- deadlock) sobe e aborta tudo, que é o que deve acontecer.
      return jsonb_build_object('ok', false, 'erro', sqlerrm);
  end;

  return jsonb_build_object('ok', true, 'mudancas', v_mexeu);
end $function$
;

CREATE OR REPLACE FUNCTION public.buscar_cliente(p_telefone text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select jsonb_build_object('id', c.id, 'nome', c.nome, 'telefone', c.telefone)
  from public.clientes c
  where auth.uid() is not null
    and c.barbearia_id = public.barbearia_da_sessao()
    and c.telefone = public.normalizar_telefone(p_telefone)
$function$
;

CREATE OR REPLACE FUNCTION public.excluir_agendamento(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_barbearia  uuid;
  v_barbeiro   uuid;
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
  select a.barbearia_id, a.barbeiro_id, a.horario_fixo_id, a.data_original
  into v_barbearia, v_barbeiro, v_fixo, v_original
  from public.agendamentos a
  where a.id = p_id
  for update;

  if v_barbearia is null then
    return jsonb_build_object('ok', false, 'erro', 'Esse agendamento já não existe. Recarregue a página.');
  end if;

  if not public.agenda_ao_alcance(v_barbearia, v_barbeiro) then
    return jsonb_build_object('ok', false, 'erro', 'Esse agendamento não é da sua agenda.');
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
end $function$
;

CREATE OR REPLACE FUNCTION public.excluir_agendamento_e_proximos(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_fixo     uuid;
  v_original date;
  v_solto    jsonb;
  v_excluido jsonb;
begin
  select a.horario_fixo_id, a.data_original into v_fixo, v_original
  from public.agendamentos a
  where a.id = p_id and public.agenda_ao_alcance(a.barbearia_id, a.barbeiro_id)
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
end $function$
;

CREATE OR REPLACE FUNCTION public.salvar_cliente(p_telefone text, p_nome text, p_corrigir boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_id       uuid;
  v_cadastro text;
  v_nome     text := nullif(btrim(regexp_replace(coalesce(p_nome, ''), '\s+', ' ', 'g')), '');
begin
  if auth.uid() is null then
    raise exception 'Sem sessão.' using errcode = '42501';
  end if;

  v_id := public.cliente_da_barbearia(
    public.barbearia_da_sessao(), p_telefone, v_nome,
    -- O cadastro é da casa. O barbeiro só corrige o nome de quem ele atende.
    coalesce(p_corrigir, false) and (
      public.barbeiro_da_sessao() is null
      or exists (
        select 1
        from public.agendamentos a
        join public.clientes c on c.id = a.cliente_id
        where a.barbeiro_id = public.barbeiro_da_sessao()
          and c.telefone = public.normalizar_telefone(p_telefone)
      )
    ));
  if v_id is null then
    return null;
  end if;

  select c.nome into v_cadastro from public.clientes c where c.id = v_id;

  return jsonb_build_object(
    'id', v_id,
    'nomeAtendido', case
      when v_nome is not null
       and public.normalizar_nome(v_nome) <> public.normalizar_nome(v_cadastro)
        then left(v_nome, 80)
    end
  );
end $function$
;

CREATE OR REPLACE FUNCTION public.motivo_para_nao_fixar(p_agendamento uuid, p_intervalo integer)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  a record;
begin
  select * into a from public.agendamentos where id = p_agendamento;

  if a.id is null then
    return 'Esse agendamento já não existe. Recarregue a página.';
  elsif not public.agenda_ao_alcance(a.barbearia_id, a.barbeiro_id) then
    return 'Esse agendamento não é da sua agenda.';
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
  elsif not public.cabe_no_horario_do_barbeiro(a.barbeiro_id, a.data, a.horario, a.duracao_min) then
    return 'O barbeiro não atende nesse dia da semana e horário.';
  end if;
  return null;
end $function$
;

CREATE OR REPLACE FUNCTION public.conferir_horario_fixo(p_barbeiro uuid, p_servico uuid, p_inicio date, p_horario time without time zone, p_intervalo integer, p_agendamento uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_duracao  integer;
  v_fixo     uuid;
  v_casa     uuid := public.barbearia_da_sessao();
begin
  if auth.uid() is null then
    raise exception 'Sem sessão.' using errcode = '42501';
  end if;
  if p_intervalo not between 1 and 4 then
    raise exception 'intervalo inválido' using errcode = '22023';
  end if;

  select s.duracao_min into v_duracao
  from public.servicos s where s.id = p_servico and s.barbearia_id = v_casa;
  if v_duracao is null or not exists (
    select 1 from public.barbeiros b where b.id = p_barbeiro and public.agenda_ao_alcance(b.barbearia_id, b.id)
  ) then
    return jsonb_build_object('abre', false, 'datas', 0, 'pulos', '[]'::jsonb);
  end if;

  select a.horario_fixo_id into v_fixo
  from public.agendamentos a where a.id = p_agendamento and public.agenda_ao_alcance(a.barbearia_id, a.barbeiro_id);

  return (
    select jsonb_build_object(
      'abre', public.cabe_no_expediente(v_casa, p_inicio, p_horario, v_duracao)
              and public.cabe_no_horario_do_barbeiro(p_barbeiro, p_inicio, p_horario, v_duracao),
      'datas', count(*) filter (where x.motivo is null),
      'pulos', coalesce(
        jsonb_agg(jsonb_build_object('data', x.data, 'motivo', x.motivo, 'quem', x.quem)
                  order by x.data) filter (where x.motivo is not null),
        '[]'::jsonb)
    )
    from public.datas_do_fixo(
      v_casa, p_barbeiro, p_inicio, p_horario, v_duracao, p_intervalo,
      public.hoje_na_barbearia() + 120, p_agendamento, v_fixo) x
  );
end $function$
;

CREATE OR REPLACE FUNCTION public.datas_do_fixo(p_barbearia uuid, p_barbeiro uuid, p_inicio date, p_horario time without time zone, p_duracao integer, p_intervalo integer, p_ate date, p_agendamento uuid DEFAULT NULL::uuid, p_fixo uuid DEFAULT NULL::uuid)
 RETURNS TABLE(data date, motivo text, quem text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select
    d.dia,
    case
      when exists (
        select 1 from public.folgas f
        where f.barbearia_id = p_barbearia and f.data = d.dia
      ) then 'folga'
      when not public.cabe_no_expediente(p_barbearia, d.dia, p_horario, p_duracao) then 'fechado'
      when not public.cabe_no_horario_do_barbeiro(p_barbeiro, d.dia, p_horario, p_duracao) then 'fechado'
      when public.barbeiro_bloqueado(p_barbeiro, d.dia, p_horario, p_duracao) then 'folga'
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
$function$
;

CREATE OR REPLACE FUNCTION public.soltar_horario_fixo(p_fixo uuid, p_de date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_n integer;
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', false, 'erro', 'Sua sessão expirou. Entre de novo.');
  end if;

  perform 1 from public.horarios_fixos
   where id = p_fixo and public.agenda_ao_alcance(barbearia_id, barbeiro_id) and fim is null
   for update;
  if not found then
    return jsonb_build_object('ok', false, 'erro', 'Esse horário não está mais fixo. Recarregue a página.');
  end if;

  update public.horarios_fixos set fim = p_de where id = p_fixo;
  v_n := public.tirar_datas_do_fixo(p_fixo, p_de);
  return jsonb_build_object('ok', true, 'liberadas', v_n);
end $function$
;

CREATE OR REPLACE FUNCTION public.refazer_horarios_fixos()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_id uuid;
  v_n  integer := 0;
begin
  for v_id in
    select id from public.horarios_fixos where fim is null and public.agenda_ao_alcance(barbearia_id, barbeiro_id)
  loop
    v_n := v_n + public.gerar_datas_do_fixo(v_id);
  end loop;
  return v_n;
end $function$
;

CREATE OR REPLACE FUNCTION public.meus_horarios_fixos()
 RETURNS TABLE(id uuid, cliente text, barbeiro text, servico text, inicio date, horario text, intervalo_semanas smallint, proxima date, pausado boolean, pulos jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  where public.agenda_ao_alcance(f.barbearia_id, f.barbeiro_id) and f.fim is null
  order by extract(dow from f.inicio), f.horario, 2
$function$
;

CREATE OR REPLACE FUNCTION public.agenda_publica(p_slug text, p_data date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_id    uuid;
  v_nome  text;
  v_tel   text;
  v_cfg   record;
  v_folga boolean;
begin
  select b.id, b.nome, b.telefone into v_id, v_nome, v_tel
  from public.barbearias b
  where b.slug = p_slug
  limit 1;

  if v_id is null then
    return jsonb_build_object('ok', false, 'erro', 'Barbearia não encontrada.');
  end if;

  select c.dias_atendimento, c.abre, c.fecha, c.por_turno,
         c.manha_abre, c.manha_fecha,
         c.tarde_abre, c.tarde_fecha, c.passo_min
  into v_cfg
  from public.configuracao_agenda c
  where c.barbearia_id = v_id;

  select exists (
    select 1 from public.folgas f
    where f.barbearia_id = v_id and f.data = p_data
  ) into v_folga;

  return jsonb_build_object(
    'ok', true,
    'barbearia', jsonb_build_object(
      'id', v_id, 'nome', v_nome, 'slug', p_slug,
      -- Novo na 0036. Vira a RESERVA desde a 0039: o cliente é mandado
      -- para o barbeiro, e só cai aqui quando o barbeiro não tem número.
      'telefone', v_tel),
    'folga', v_folga,

    'configuracao', jsonb_build_object(
      'diasAtendimento', coalesce(to_jsonb(v_cfg.dias_atendimento), '[1,2,3,4,5,6]'::jsonb),
      'abre',  coalesce(to_char(v_cfg.abre,  'HH24:MI'), '09:00'),
      'fecha', coalesce(to_char(v_cfg.fecha, 'HH24:MI'), '19:00'),
      'porTurno', coalesce(v_cfg.por_turno, false),
      'passoMin', coalesce(v_cfg.passo_min, 15),
      'manha', case when v_cfg.por_turno then jsonb_build_object(
                 'abre', to_char(v_cfg.manha_abre, 'HH24:MI'),
                 'fecha', to_char(v_cfg.manha_fecha, 'HH24:MI')
               ) else null end,
      'tarde', case when v_cfg.por_turno then jsonb_build_object(
                 'abre', to_char(v_cfg.tarde_abre, 'HH24:MI'),
                 'fecha', to_char(v_cfg.tarde_fecha, 'HH24:MI')
               ) else null end
    ),

    'servicos', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', s.id,
               'nome', s.nome,
               'cor', s.cor,
               'duracaoMin', s.duracao_min,
               'precoCentavos', s.preco_centavos,
               'ativo', true,
               'ordem', s.ordem
             ) order by s.ordem, s.nome)
      from public.servicos s
      where s.barbearia_id = v_id and s.ativo
    ), '[]'::jsonb),

    'barbeiros', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', b.id,
               'nome', b.nome,
               -- Novo na 0039. `nullif` porque a 0014 só garante que a
               -- coluna não é nula, não que tem número de verdade: uma
               -- linha antiga pode trazer espaço em branco, e aí a tela
               -- precisa saber que não dá para redirecionar.
               'telefone', nullif(btrim(b.telefone), ''),
               -- Novos na 0052. `horario` nulo = segue o da barbearia.
               'foto', b.foto,
               'horario', (
                 select jsonb_build_object(
                   'diasAtendimento', to_jsonb(h.dias_atendimento),
                   'abre',  to_char(h.abre,  'HH24:MI'),
                   'fecha', to_char(h.fecha, 'HH24:MI'),
                   'porTurno', h.por_turno,
                   'manha', case when h.por_turno then jsonb_build_object(
                     'abre', to_char(h.manha_abre, 'HH24:MI'), 'fecha', to_char(h.manha_fecha, 'HH24:MI')) end,
                   'tarde', case when h.por_turno then jsonb_build_object(
                     'abre', to_char(h.tarde_abre, 'HH24:MI'), 'fecha', to_char(h.tarde_fecha, 'HH24:MI')) end)
                 from public.horarios_barbeiro h where h.barbeiro_id = b.id)
             ) order by b.nome)
      from public.barbeiros b
      where b.barbearia_id = v_id and b.ativo
    ), '[]'::jsonb),

    -- 0052: o bloqueio do barbeiro entra como horário ocupado, sem dizer o
    -- motivo. O dia inteiro vira um bloco de 24 horas, e por isso até a
    -- tela antiga, aberta antes do deploy, já respeita a folga.
    'ocupados', coalesce((
      select jsonb_agg(jsonb_build_object(
               'barbeiroId', o.barbeiro_id,
               'horario', to_char(o.horario, 'HH24:MI'),
               'duracaoMin', o.duracao_min
             ) order by o.horario)
      from (
        select a.barbeiro_id, a.horario, a.duracao_min::integer as duracao_min
        from public.agendamentos a
        where a.barbearia_id = v_id
          and a.data = p_data
          and a.estado <> 'cancelado'
          and a.barbeiro_id is not null
        union all
        select q.barbeiro_id,
               coalesce(q.hora_inicio, '00:00'::time),
               case when q.hora_inicio is null then 1440
                    else (extract(epoch from q.hora_fim - q.hora_inicio) / 60)::integer end
        from public.bloqueios_barbeiro q
        where q.barbearia_id = v_id
          and p_data between q.inicio and q.fim
      ) o
    ), '[]'::jsonb)
  );
end $function$
;

CREATE OR REPLACE FUNCTION public.criar_agendamento_publico(p_slug text, p_cliente_nome text, p_barbeiro_id uuid, p_servico_id uuid, p_data date, p_horario time without time zone, p_observacao text DEFAULT NULL::text, p_cliente_telefone text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_id         uuid;
  v_agora      timestamp := now() at time zone 'America/Sao_Paulo';
  v_hoje       date := v_agora::date;
  v_nome       text;
  v_tel        text;
  v_cliente    uuid;
  v_cadastro   text;
  v_atendido   text;
  v_observacao text;
  v_servico    record;
  v_cfg        record;
  v_dias       smallint[];
  v_fim        time;
  v_ok         boolean := false;
  v_rotulo     text;
  v_passo      smallint;
begin
  select b.id into v_id
  from public.barbearias b
  where b.slug = p_slug
  limit 1;

  if v_id is null then
    return jsonb_build_object('ok', false, 'erro', 'Barbearia não encontrada.');
  end if;

  -- ---- telefone: obrigatório desde a 0038 ----
  v_tel := public.normalizar_telefone(p_cliente_telefone);

  -- Uma mensagem só para "não mandou" e "mandou torto": quem está do
  -- outro lado precisa fazer a mesma coisa nos dois casos.
  if v_tel is null or v_tel !~ '^[0-9]{10,11}$' then
    return jsonb_build_object(
      'ok', false,
      'erro', 'Informe seu telefone com DDD (10 ou 11 dígitos).'
    );
  end if;

  -- ---- nome: só obrigatório para quem ainda não é cliente ----
  v_nome := nullif(btrim(coalesce(p_cliente_nome, '')), '');
  if v_nome is not null and (length(v_nome) < 2 or length(v_nome) > 60) then
    return jsonb_build_object('ok', false, 'erro', 'Informe seu nome (2 a 60 letras).');
  end if;

  select c.id, c.nome into v_cliente, v_cadastro
  from public.clientes c
  where c.barbearia_id = v_id and c.telefone = v_tel;

  if v_cliente is null and v_nome is null then
    return jsonb_build_object('ok', false, 'erro', 'Informe seu nome e sobrenome.');
  end if;

  -- Cliente novo escreve nome E sobrenome: duas palavras de pelo menos
  -- duas letras. Cobrado aqui porque a RPC é endereço público — a tela é
  -- conveniência.
  if v_cliente is null and (
    select count(*) from regexp_split_to_table(v_nome, '\s+') w where length(w) >= 2
  ) < 2 then
    return jsonb_build_object('ok', false, 'erro', 'Informe seu nome e sobrenome.');
  end if;

  v_observacao := nullif(btrim(coalesce(p_observacao, '')), '');

  select s.id, s.duracao_min, s.preco_centavos into v_servico
  from public.servicos s
  where s.id = p_servico_id and s.barbearia_id = v_id and s.ativo;

  if v_servico.id is null then
    return jsonb_build_object('ok', false, 'erro', 'Serviço indisponível. Escolha outro.');
  end if;

  if not exists (
    select 1 from public.barbeiros b
    where b.id = p_barbeiro_id and b.barbearia_id = v_id and b.ativo
  ) then
    return jsonb_build_object('ok', false, 'erro', 'Barbeiro indisponível. Escolha outro.');
  end if;

  if p_data < v_hoje then
    return jsonb_build_object('ok', false, 'erro', 'Essa data já passou.');
  end if;
  if p_data > v_hoje + 90 then
    return jsonb_build_object('ok', false, 'erro', 'Só dá para marcar com até 90 dias de antecedência.');
  end if;

  -- Hoje, o relógio também conta (0032).
  if p_data = v_hoje and p_horario < v_agora::time then
    return jsonb_build_object(
      'ok', false,
      'erro', 'Esse horário já passou — agora são ' ||
              to_char(v_agora, 'HH24:MI') ||
              '. Escolha um mais tarde, ou outro dia.'
    );
  end if;

  if exists (
    select 1 from public.folgas f
    where f.barbearia_id = v_id and f.data = p_data
  ) then
    return jsonb_build_object('ok', false, 'erro', 'A barbearia não abre nesse dia. Escolha outra data.');
  end if;

  select c.dias_atendimento, c.abre, c.fecha, c.por_turno,
         c.manha_abre, c.manha_fecha,
         c.tarde_abre, c.tarde_fecha, c.passo_min
  into v_cfg
  from public.configuracao_agenda c
  where c.barbearia_id = v_id;

  v_dias  := coalesce(v_cfg.dias_atendimento, array[1,2,3,4,5,6]::smallint[]);
  v_passo := coalesce(v_cfg.passo_min, 15);

  if not (extract(dow from p_data)::smallint = any (v_dias)) then
    return jsonb_build_object('ok', false, 'erro', 'A barbearia não atende nesse dia.');
  end if;

  v_fim := p_horario + make_interval(mins => v_servico.duracao_min);

  if coalesce(v_cfg.por_turno, false) then
    if p_horario >= v_cfg.manha_abre and v_fim <= v_cfg.manha_fecha then
      v_ok := true;
    elsif p_horario >= v_cfg.tarde_abre and v_fim <= v_cfg.tarde_fecha then
      v_ok := true;
    end if;
    v_rotulo :=
      to_char(v_cfg.manha_abre, 'HH24:MI') || '-' || to_char(v_cfg.manha_fecha, 'HH24:MI') ||
      ', ' ||
      to_char(v_cfg.tarde_abre, 'HH24:MI') || '-' || to_char(v_cfg.tarde_fecha, 'HH24:MI');
  else
    v_ok := p_horario >= coalesce(v_cfg.abre, '09:00'::time)
        and v_fim <= coalesce(v_cfg.fecha, '19:00'::time);
    v_rotulo :=
      to_char(coalesce(v_cfg.abre, '09:00'::time), 'HH24:MI') || ' às ' ||
      to_char(coalesce(v_cfg.fecha, '19:00'::time), 'HH24:MI');
  end if;

  if not v_ok then
    return jsonb_build_object(
      'ok', false,
      'erro', 'Fora do horário de atendimento (' || v_rotulo || ').'
    );
  end if;

  -- 0052: o horário e os bloqueios de QUEM vai atender.
  if not public.cabe_no_horario_do_barbeiro(p_barbeiro_id, p_data, p_horario, v_servico.duracao_min) then
    return jsonb_build_object('ok', false, 'erro', 'Esse barbeiro não atende nesse dia e horário. Escolha outro.');
  end if;
  -- A trava faz a marcação e o bloqueio criado no mesmo segundo andarem em
  -- fila: sem ela, um não veria o outro.
  perform 1 from public.barbeiros where id = p_barbeiro_id for share;
  if public.barbeiro_bloqueado(p_barbeiro_id, p_data, p_horario, v_servico.duracao_min) then
    return jsonb_build_object('ok', false, 'erro', 'Esse barbeiro não está disponível nesse horário. Escolha outro.');
  end if;

  -- A grade segue o relógio: com passo 30, vale 09:00 e 09:30 e mais nada.
  if (extract(hour from p_horario)::int * 60
      + extract(minute from p_horario)::int) % v_passo <> 0 then
    return jsonb_build_object(
      'ok', false,
      'erro', 'Esta barbearia marca de ' ||
              case when v_passo = 60 then 'hora em hora'
                   else v_passo::text || ' em ' || v_passo::text || ' minutos' end ||
              '. Escolha um horário da grade.'
    );
  end if;

  -- O cliente nasce DENTRO do bloco: se o horário estiver ocupado, a
  -- exceção desfaz até o ponto de salvamento do bloco, e um cliente novo
  -- não fica cadastrado por uma marcação que não aconteceu.
  begin
    if v_cliente is null then
      v_cliente := public.cliente_da_barbearia(v_id, v_tel, v_nome, false);
      -- O nome do cadastro pode não ser o digitado: telefone da casa
      -- nasce com o nome da casa.
      select c.nome into v_cadastro from public.clientes c where c.id = v_cliente;
    end if;

    -- Nome diferente do cadastro: é outra pessoa (decisão 3) — o filho,
    -- ou o avulso no número da casa. O cadastro não muda por aqui.
    if v_nome is not null
       and public.normalizar_nome(v_nome) <> public.normalizar_nome(v_cadastro) then
      v_atendido := v_nome;
    end if;

    insert into public.agendamentos (
      barbearia_id, barbeiro_id, cliente_id, nome_atendido, servico_id,
      data, horario, estado, preco_centavos, duracao_min, observacao
    ) values (
      v_id, p_barbeiro_id, v_cliente, v_atendido, v_servico.id,
      p_data, p_horario, 'agendado',
      v_servico.preco_centavos, v_servico.duracao_min,
      v_observacao
    );
  exception
    when exclusion_violation then
      return jsonb_build_object(
        'ok', false,
        'erro', 'Esse horário acabou de ser ocupado. Escolha outro.'
      );
    when check_violation then
      return jsonb_build_object('ok', false, 'erro', 'Dados inválidos para este agendamento.');
  end;

  return jsonb_build_object(
    'ok', true,
    'horario', to_char(p_horario, 'HH24:MI'),
    'data', p_data
  );
end $function$
;

CREATE OR REPLACE FUNCTION public.ao_criar_usuario()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  nome_barbearia text := coalesce(
    nullif(trim(new.raw_user_meta_data->>'barbearia'), ''),
    'Minha barbearia'
  );
  v_pedido text := nullif(trim(new.raw_user_meta_data->>'pedido'), '');
begin
  -- 0052: conta de BARBEIRO. Não ganha barbearia: ganha o vínculo com a que
  -- convidou. Convite que não vale estoura aqui, e a conta não nasce.
  if new.raw_user_meta_data ? 'convite_barbeiro' then
    perform public.vincular_barbeiro(
      new.raw_user_meta_data->>'convite_barbeiro',
      new.id,
      new.email,
      new.raw_user_meta_data->>'nome',
      new.raw_user_meta_data->>'telefone'
    );
    -- O código já foi gasto, e não tem por que ficar guardado na conta.
    update auth.users
       set raw_user_meta_data = raw_user_meta_data - 'convite_barbeiro'
     where id = new.id;
    return new;
  end if;

  begin
    insert into public.barbearias (id, nome, slug)
    values (new.id, nome_barbearia, public.slug_livre(nome_barbearia, new.id))
    on conflict (id) do nothing;
  exception
    when unique_violation then
      insert into public.barbearias (id, nome, slug)
      values (
        new.id,
        nome_barbearia,
        coalesce(public.gerar_slug(nome_barbearia), 'barbearia')
          || '-' || left(replace(new.id::text, '-', ''), 6)
      )
      on conflict (id) do nothing;
  end;

  insert into public.configuracao_agenda (barbearia_id)
  values (new.id)
  on conflict (barbearia_id) do nothing;

  -- O pedido pago vira desta conta. `barbearia_id is null` garante que um
  -- pagamento abre uma conta só, mesmo com dois cadastros no mesmo segundo.
  if v_pedido ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    begin
      update public.pedidos
         set barbearia_id = new.id,
             -- Convite (0048): os meses contam de hoje. Pedido comum: o
             -- prazo é o do pagamento, e não muda aqui.
             acesso_ate = case
               when convite_meses is null then acesso_ate
               else (public.hoje_na_barbearia() + make_interval(months => convite_meses))::date
             end
       where id = v_pedido::uuid
         and barbearia_id is null
         and situacao = 'pago'
         and (
           convite_email is null
           or (convite_email = lower(new.email) and acesso_ate is null)
         );
      perform public.recalcular_pagamento(new.id);
    exception
      when others then
        raise warning '[BARBOS] pedido % não vinculado: %', v_pedido, sqlerrm;
    end;
  end if;

  -- O aceite (0050). Falhar aqui não pode impedir o cadastro de quem já
  -- pagou; a versão continua em raw_user_meta_data.
  begin
    if new.raw_user_meta_data->>'aceite_termos' is not null then
      insert into public.aceites (barbearia_id, termos, privacidade)
      values (
        new.id,
        new.raw_user_meta_data->>'aceite_termos',
        new.raw_user_meta_data->>'aceite_privacidade'
      )
      on conflict do nothing;
    end if;
  exception
    when others then
      raise warning '[BARBOS] aceite de % não gravado: %', new.id, sqlerrm;
  end;

  return new;
end $function$
;

revoke execute on function public.buscar_cliente(text) from public, anon;
grant execute on function public.buscar_cliente(text) to authenticated;

commit;

-- A API precisa reler o esquema para enxergar as funções novas.
notify pgrst, 'reload schema';

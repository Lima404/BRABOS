-- ============================================================
-- BARBOS — migração 0048: convidar barbearia pelo Painel Admin
--
-- Rodar em: Supabase → SQL Editor → New query → colar → Run.
-- Depende de 0041 (pedidos) e 0044 (sou_admin). Pode rodar mais de uma vez.
--
-- Compatível com o código que está no ar: três colunas anuláveis, quatro
-- funções novas e o gatilho de cadastro com um trecho a mais. Migração
-- primeiro, deploy depois.
--
-- ============================================================
-- O QUE ENTRA
-- ============================================================
--
-- O convite É um pedido "manual" já pago — o mesmo que o `gerar_convites`
-- da 0041 cria pelo SQL Editor. O link (`/cadastrar?pedido=<id>`), a tela
-- de cadastro e o bloqueio no fim do prazo já existiam. O que muda:
--
--   - o convite é de UM e-mail. Cadastro com outro e-mail não leva o
--     acesso, mesmo com o link na mão. Quem confere é o gatilho;
--   - o acesso tem prazo em MESES, e o prazo conta do dia em que a conta
--     é criada, não do dia do convite. Quem demora uma semana para abrir
--     o e-mail não perde uma semana;
--   - só a conta admin convida, lista e cancela (`sou_admin()`, 42501).
--
-- Convite PENDENTE = pago, sem barbearia e sem `acesso_ate`. O `acesso_ate`
-- nasce no cadastro, e é ele que diz "já foi usado": `barbearia_id` sozinho
-- não serve, porque apagar a barbearia o devolve a null, e o convite velho
-- voltaria a valer.
-- ============================================================

alter table public.pedidos
  add column if not exists convite_email text,
  add column if not exists convite_nome  text,
  add column if not exists convite_meses integer;

comment on column public.pedidos.convite_email is
  'Só neste e-mail o convite vira conta. Minúsculo. Null = pedido comum — 0048.';
comment on column public.pedidos.convite_meses is
  'Meses de acesso, contados da criação da conta — 0048.';

alter table public.pedidos drop constraint if exists pedidos_convite_valido;
alter table public.pedidos add constraint pedidos_convite_valido check (
  (convite_email is null and convite_nome is null and convite_meses is null)
  or (
    plano = 'manual'
    and convite_email is not null
    and convite_email = lower(btrim(convite_email))
    and char_length(convite_email) between 5 and 254
    and convite_meses is not null
    and convite_meses between 1 and 60
    and (convite_nome is null or char_length(convite_nome) between 1 and 80)
  )
);

-- Um convite pendente por e-mail: dois cliques no mesmo segundo não criam
-- dois links valendo para a mesma pessoa.
create unique index if not exists pedidos_convite_pendente
  on public.pedidos (convite_email)
  where convite_email is not null
    and situacao = 'pago'
    and barbearia_id is null
    and acesso_ate is null;

-- ---------- convidar ----------
create or replace function public.admin_convidar_barbearia(
  p_email text,
  p_meses integer,
  p_nome  text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_id    uuid;
begin
  if not public.sou_admin() then
    raise exception 'só a conta admin' using errcode = '42501';
  end if;

  if exists (select 1 from auth.users u where lower(u.email) = v_email) then
    raise exception 'e-mail já tem conta' using errcode = '23505', hint = 'ja_tem_conta';
  end if;

  if exists (
    select 1 from public.pedidos p
    where p.convite_email = v_email
      and p.situacao = 'pago' and p.barbearia_id is null and p.acesso_ate is null
  ) then
    raise exception 'e-mail já convidado' using errcode = '23505', hint = 'ja_convidado';
  end if;

  insert into public.pedidos
    (plano, situacao, pago_em, observacao, convite_email, convite_nome, convite_meses)
  values
    ('manual', 'pago', now(), 'convite do painel', v_email,
     nullif(btrim(coalesce(p_nome, '')), ''), p_meses)
  returning id into v_id;

  return v_id;
end $$;

-- ---------- os pendentes ----------
create or replace function public.admin_convites()
returns table (
  id         uuid,
  email      text,
  nome       text,
  meses      integer,
  criado_em  timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
  if not public.sou_admin() then
    raise exception 'só a conta admin' using errcode = '42501';
  end if;

  return query
  select p.id, p.convite_email, p.convite_nome, p.convite_meses, p.criado_em
  from public.pedidos p
  where p.convite_email is not null
    and p.situacao = 'pago'
    and p.barbearia_id is null
    and p.acesso_ate is null
  order by p.criado_em desc;
end $$;

-- ---------- cancelar ----------
-- Só o pendente. Devolve false quando não havia o que cancelar (já virou
-- conta, ou já estava cancelado). A linha fica, como registro.
create or replace function public.admin_cancelar_convite(p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.sou_admin() then
    raise exception 'só a conta admin' using errcode = '42501';
  end if;

  update public.pedidos
     set situacao = 'cancelado'
   where id = p_id
     and convite_email is not null
     and situacao = 'pago'
     and barbearia_id is null
     and acesso_ate is null;
  return found;
end $$;

-- ---------- a tela de cadastro ----------
-- Sem sessão, como a `situacao_do_pedido` (0041): o id sorteado é a chave.
-- Quem tem o link vê o e-mail convidado, que é o dele. Pedido comum não
-- devolve linha nenhuma.
create or replace function public.convite_do_cadastro(p_id uuid)
returns table (email text, nome text, meses integer, usado boolean)
language sql
stable
security definer
set search_path = public
as $$
  select p.convite_email, p.convite_nome, p.convite_meses,
         p.barbearia_id is not null or p.acesso_ate is not null
  from public.pedidos p
  where p.id = p_id
    and p.convite_email is not null
$$;

revoke execute on function
  public.admin_convidar_barbearia(text, integer, text),
  public.admin_convites(),
  public.admin_cancelar_convite(uuid)
from public, anon;

grant execute on function
  public.admin_convidar_barbearia(text, integer, text),
  public.admin_convites(),
  public.admin_cancelar_convite(uuid)
to authenticated;

grant execute on function public.convite_do_cadastro(uuid) to anon, authenticated;

-- ============================================================
-- Cadastro: o corpo é o da 0041, igual, menos o `update` do pedido, que
-- agora confere o e-mail do convite e começa a contar os meses.
-- ============================================================

create or replace function public.ao_criar_usuario()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  nome_barbearia text := coalesce(
    nullif(trim(new.raw_user_meta_data->>'barbearia'), ''),
    'Minha barbearia'
  );
  v_pedido text := nullif(trim(new.raw_user_meta_data->>'pedido'), '');
begin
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

  return new;
end $$;

comment on function public.ao_criar_usuario() is
  'Conta nova ganha barbearia (com slug) e configuração de agenda; o pedido pago (ou o convite, só no e-mail convidado) a libera — 0021, 0041, 0048.';

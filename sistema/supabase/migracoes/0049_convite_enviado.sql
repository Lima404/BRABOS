-- ============================================================
-- BARBOS — migração 0049: quando o e-mail do convite saiu
--
-- Rodar em: Supabase → SQL Editor → New query → colar → Run.
-- Depende da 0048. Pode rodar mais de uma vez.
--
-- O e-mail do convite passou a ser mandado pelo sistema (Resend). Aqui
-- fica só o registro de QUANDO ele saiu: sem isso, o painel não teria como
-- dizer qual convite pendente a barbearia nunca recebeu.
--
-- Compatível com o código que está no ar: uma coluna anulável, uma função
-- nova e a `admin_convites` com uma coluna a mais no fim. Migração
-- primeiro, deploy depois.
-- ============================================================

alter table public.pedidos
  add column if not exists convite_enviado_em timestamptz;

comment on column public.pedidos.convite_enviado_em is
  'Último envio do e-mail do convite aceito pelo Resend. Null = nunca saiu pelo sistema — 0049.';

-- O formato da resposta muda, e `create or replace` não muda formato.
drop function if exists public.admin_convites();

create function public.admin_convites()
returns table (
  id          uuid,
  email       text,
  nome        text,
  meses       integer,
  criado_em   timestamptz,
  enviado_em  timestamptz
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
  select p.id, p.convite_email, p.convite_nome, p.convite_meses, p.criado_em,
         p.convite_enviado_em
  from public.pedidos p
  where p.convite_email is not null
    and p.situacao = 'pago'
    and p.barbearia_id is null
    and p.acesso_ate is null
  order by p.criado_em desc;
end $$;

-- Chamada pelo servidor depois que o Resend aceitou o e-mail.
create or replace function public.admin_marcar_convite_enviado(p_id uuid)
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
     set convite_enviado_em = now()
   where id = p_id
     and convite_email is not null;
  return found;
end $$;

-- O `drop` levou as permissões junto: sem isto a função nova nasceria
-- aberta para anon (o padrão do Supabase).
revoke execute on function
  public.admin_convites(),
  public.admin_marcar_convite_enviado(uuid)
from public, anon;

grant execute on function
  public.admin_convites(),
  public.admin_marcar_convite_enviado(uuid)
to authenticated;

-- ============================================================
-- BARBOS — migração 0050: o aceite dos Termos de Uso
--
-- Rodar em: Supabase → SQL Editor → New query → colar → Run.
-- Depende da 0048. Pode rodar mais de uma vez.
--
-- Compatível com o código que está no ar: uma tabela nova e o gatilho de
-- cadastro com um trecho a mais. Migração primeiro, deploy depois.
--
-- ============================================================
-- O QUE ENTRA
-- ============================================================
--
-- Quem aceitou, QUAL versão de cada documento e QUANDO. A versão é a data
-- do texto (`lib/legal/documentos.ts`). A hora é a do banco, nunca a do
-- navegador.
--
-- Só o gatilho escreve: a tabela não tem política de gravação, e a API não
-- tem permissão. A barbearia lê o próprio aceite, e só.
--
-- Não guarda IP nem navegador: a prova é o registro ligado à conta, e o
-- dado que não existe não vaza.
-- ============================================================

create table if not exists public.aceites (
  barbearia_id  uuid not null references public.barbearias(id) on delete cascade,
  termos        text not null check (termos ~ '^\d{4}-\d{2}-\d{2}$'),
  privacidade   text not null check (privacidade ~ '^\d{4}-\d{2}-\d{2}$'),
  aceito_em     timestamptz not null default now(),
  primary key (barbearia_id, termos, privacidade)
);

comment on table public.aceites is
  'Qual versão dos Termos e da Privacidade a barbearia aceitou, e quando. Só o gatilho de cadastro escreve — 0050.';

alter table public.aceites enable row level security;
revoke all on public.aceites from anon, authenticated;
grant select on public.aceites to authenticated;

drop policy if exists "le o proprio aceite" on public.aceites;
create policy "le o proprio aceite" on public.aceites
  for select to authenticated
  using (barbearia_id = auth.uid());

-- Cadastro: o corpo é o da 0048, igual, mais o trecho do aceite no fim.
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
end $$;

comment on function public.ao_criar_usuario() is
  'Conta nova ganha barbearia (com slug) e configuração de agenda; o pedido pago (ou o convite, só no e-mail convidado) a libera e o aceite dos termos é registrado — 0021, 0041, 0048, 0050.';

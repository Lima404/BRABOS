-- ============================================================
-- 0055 — a mensagem chegou?
--
-- Rodar DEPOIS da 0054. Pode rodar mais de uma vez. Só acrescenta.
--
-- "Aceita" é a Meta dizendo que recebeu o pedido. Se chegou no aparelho, ou
-- por que não chegou, ela conta depois, no webhook (/api/whatsapp/webhook).
-- ============================================================

begin;

alter table public.envios_whatsapp drop constraint if exists envios_whatsapp_situacao_check;
alter table public.envios_whatsapp add constraint envios_whatsapp_situacao_check
  check (situacao in ('enviando', 'aceita', 'entregue', 'lida', 'falhou'));

create index if not exists envios_whatsapp_da_mensagem
  on public.envios_whatsapp (mensagem_id) where mensagem_id is not null;

-- Os avisos da Meta chegam fora de ordem e repetidos: a situação só avança.
-- Devolve se a mensagem é nossa.
create or replace function public.whatsapp_status(
  p_segredo text, p_mensagem_id text, p_situacao text, p_erro text
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.whatsapp_segredo_confere(p_segredo) then
    raise exception 'segredo inválido' using errcode = '42501';
  end if;
  if p_situacao not in ('entregue', 'lida', 'falhou') then
    raise exception 'situação inválida' using errcode = '22023';
  end if;

  update public.envios_whatsapp
     set situacao = p_situacao,
         erro = case when p_situacao = 'falhou' then left(p_erro, 300) end
   where mensagem_id = p_mensagem_id
     and case p_situacao
           when 'lida' then situacao <> 'lida'
           else situacao in ('enviando', 'aceita')
         end;
  return exists (select 1 from public.envios_whatsapp where mensagem_id = p_mensagem_id);
end $$;

revoke all on function public.whatsapp_status(text, text, text, text) from public;
grant execute on function public.whatsapp_status(text, text, text, text) to anon, authenticated;

notify pgrst, 'reload schema';

commit;

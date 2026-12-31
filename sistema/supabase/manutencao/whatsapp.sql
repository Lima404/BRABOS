-- ============================================================
-- O SEGREDO DO WHATSAPP — uma vez, depois da migração 0054
--
-- O mesmo valor vai em dois lugares, e os dois têm que bater:
--   1. aqui, na tabela `segredos`;
--   2. na variável WHATSAPP_SEGREDO (Vercel e .env.local).
-- Para criar um: openssl rand -hex 32
-- Nunca commitar o valor. Não é o token da Meta.
-- ============================================================
insert into public.segredos (nome, valor)
values ('whatsapp', 'COLE-AQUI-O-SEGREDO')
on conflict (nome) do update set valor = excluded.valor;

-- Os últimos envios e o que a Meta respondeu.
select e.criado_em, b.nome, e.tipo, e.situacao, e.erro
from public.envios_whatsapp e
join public.barbearias b on b.id = e.barbearia_id
order by e.criado_em desc
limit 30;

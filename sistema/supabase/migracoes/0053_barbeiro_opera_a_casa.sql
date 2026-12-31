-- ============================================================
-- 0053 — o barbeiro opera a barbearia
--
-- Rodar DEPOIS da 0052. Pode rodar mais de uma vez.
--
-- A 0052 dava ao barbeiro só a agenda dele. Agora ele faz tudo o que é
-- operação da casa: agenda da equipe inteira, clientes, estoque, dashboard
-- (com o registro manual do dia) e o link de agendamento.
--
-- Continua SÓ da dona: equipe, convites de barbeiro, serviços e preços,
-- horário e folgas da casa, dados da barbearia, aparelhos de aviso e
-- assinatura. E o painel admin, que é da BARBOS.
--
-- O horário e a folga de um barbeiro: todos veem (é o que explica a agenda
-- do colega), mas só ele e a dona mudam.
--
-- Não toca em nenhuma linha de tabela.
-- ============================================================

begin;

-- ---------- o alcance: agora é a casa ----------
--
-- Comanda, exclusão, horário fixo e conferência de horário perguntam todos
-- por aqui. O segundo argumento fica: a assinatura está em política e função.
create or replace function public.agenda_ao_alcance(p_barbearia uuid, p_barbeiro uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    auth.uid() is not null and p_barbearia = public.barbearia_da_sessao(),
    false
  )
$$;

-- Horário e folga: a dona muda os de todos; o barbeiro, os dele.
create or replace function public.horario_ao_alcance(p_barbearia uuid, p_barbeiro uuid)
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
grant execute on function public.horario_ao_alcance(uuid, uuid) to anon, authenticated;

drop policy if exists "horario ao alcance" on public.horarios_barbeiro;
create policy "horario ao alcance" on public.horarios_barbeiro
  for all to authenticated
  using (public.horario_ao_alcance(barbearia_id, barbeiro_id))
  with check (public.horario_ao_alcance(barbearia_id, barbeiro_id));
drop policy if exists "a casa ve o horario" on public.horarios_barbeiro;
create policy "a casa ve o horario" on public.horarios_barbeiro
  for select to authenticated
  using (barbearia_id = (select public.barbearia_da_sessao()));

drop policy if exists "bloqueio ao alcance" on public.bloqueios_barbeiro;
create policy "bloqueio ao alcance" on public.bloqueios_barbeiro
  for all to authenticated
  using (public.horario_ao_alcance(barbearia_id, barbeiro_id))
  with check (public.horario_ao_alcance(barbearia_id, barbeiro_id));
drop policy if exists "a casa ve o bloqueio" on public.bloqueios_barbeiro;
create policy "a casa ve o bloqueio" on public.bloqueios_barbeiro
  for select to authenticated
  using (barbearia_id = (select public.barbearia_da_sessao()));

-- ---------- políticas do barbeiro ----------
--
-- As da dona não mudam. Estas saem com o alcance antigo e voltam com o novo.

-- Agenda. Excluir continua só pela função, que devolve o estoque.
drop policy if exists "barbeiro le a propria agenda" on public.agendamentos;
drop policy if exists "barbeiro marca na propria agenda" on public.agendamentos;
drop policy if exists "barbeiro edita a propria agenda" on public.agendamentos;
drop policy if exists "barbeiro le a agenda da casa" on public.agendamentos;
create policy "barbeiro le a agenda da casa" on public.agendamentos
  for select to authenticated
  using ((select public.barbeiro_da_sessao()) is not null
    and barbearia_id = (select public.barbearia_da_sessao()));
drop policy if exists "barbeiro marca na agenda da casa" on public.agendamentos;
create policy "barbeiro marca na agenda da casa" on public.agendamentos
  for insert to authenticated
  with check ((select public.barbeiro_da_sessao()) is not null
    and barbearia_id = (select public.barbearia_da_sessao())
    and exists (select 1 from public.servicos s
                where s.id = servico_id and s.barbearia_id = (select public.barbearia_da_sessao()))
    and exists (select 1 from public.barbeiros b
                where b.id = barbeiro_id and b.barbearia_id = (select public.barbearia_da_sessao())));
drop policy if exists "barbeiro edita a agenda da casa" on public.agendamentos;
create policy "barbeiro edita a agenda da casa" on public.agendamentos
  for update to authenticated
  using ((select public.barbeiro_da_sessao()) is not null
    and barbearia_id = (select public.barbearia_da_sessao()))
  with check ((select public.barbeiro_da_sessao()) is not null
    and barbearia_id = (select public.barbearia_da_sessao())
    and exists (select 1 from public.servicos s
                where s.id = servico_id and s.barbearia_id = (select public.barbearia_da_sessao()))
    and exists (select 1 from public.barbeiros b
                where b.id = barbeiro_id and b.barbearia_id = (select public.barbearia_da_sessao())));

-- A equipe: só ver.
drop policy if exists "barbeiro se ve" on public.barbeiros;
drop policy if exists "barbeiro ve a equipe" on public.barbeiros;
create policy "barbeiro ve a equipe" on public.barbeiros
  for select to authenticated
  using ((select public.barbeiro_da_sessao()) is not null
    and barbearia_id = (select public.barbearia_da_sessao()));

drop policy if exists "barbeiro ve quem atende" on public.clientes;
drop policy if exists "barbeiro ve os clientes da casa" on public.clientes;
create policy "barbeiro ve os clientes da casa" on public.clientes
  for select to authenticated
  using ((select public.barbeiro_da_sessao()) is not null
    and barbearia_id = (select public.barbearia_da_sessao()));

-- Estoque inteiro, insumo sem preço também.
drop policy if exists "barbeiro le o que esta a venda" on public.produtos;
drop policy if exists "barbeiro cuida do estoque" on public.produtos;
create policy "barbeiro cuida do estoque" on public.produtos
  for all to authenticated
  using ((select public.barbeiro_da_sessao()) is not null
    and barbearia_id = (select public.barbearia_da_sessao()))
  with check ((select public.barbeiro_da_sessao()) is not null
    and barbearia_id = (select public.barbearia_da_sessao()));

-- Dashboard. Venda só se grava pelas funções, para ele e para a dona.
drop policy if exists "barbeiro le o consumo da propria agenda" on public.vendas;
drop policy if exists "barbeiro le as vendas da casa" on public.vendas;
create policy "barbeiro le as vendas da casa" on public.vendas
  for select to authenticated
  using ((select public.barbeiro_da_sessao()) is not null
    and barbearia_id = (select public.barbearia_da_sessao()));
drop policy if exists "barbeiro le os itens da propria agenda" on public.itens_venda;
drop policy if exists "barbeiro le os itens de venda da casa" on public.itens_venda;
create policy "barbeiro le os itens de venda da casa" on public.itens_venda
  for select to authenticated
  using ((select public.barbeiro_da_sessao()) is not null
    and exists (select 1 from public.vendas v
                where v.id = venda_id and v.barbearia_id = (select public.barbearia_da_sessao())));
drop policy if exists "barbeiro ve o registro manual" on public.registros_servico_manual;
create policy "barbeiro ve o registro manual" on public.registros_servico_manual
  for all to authenticated
  using ((select public.barbeiro_da_sessao()) is not null
    and barbearia_id = (select public.barbearia_da_sessao()))
  with check ((select public.barbeiro_da_sessao()) is not null
    and barbearia_id = (select public.barbearia_da_sessao()));

-- O link de agendamento que se manda para o cliente.
drop policy if exists "barbeiro cuida dos links" on public.convites_agendamento;
create policy "barbeiro cuida dos links" on public.convites_agendamento
  for all to authenticated
  using ((select public.barbeiro_da_sessao()) is not null
    and barbearia_id = (select public.barbearia_da_sessao()))
  with check ((select public.barbeiro_da_sessao()) is not null
    and barbearia_id = (select public.barbearia_da_sessao()));

-- ============================================================
-- Funções que já existiam
-- ============================================================
--
-- O corpo é o que está no ar. Muda só a casa: `barbearia_da_sessao()` no
-- lugar de `auth.uid()`, e qualquer um da casa corrige o nome do cliente.

CREATE OR REPLACE FUNCTION public.registrar_dia_manual(p_data date, p_barbeiro_id uuid, p_servicos jsonb DEFAULT '[]'::jsonb, p_produtos jsonb DEFAULT '[]'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_barbearia uuid := public.barbearia_da_sessao();
  v_hoje      date;
  v_linha     jsonb;
  v_qtd       integer;
  v_servico   record;
  v_produto   record;
  v_venda_id  uuid;
  v_atual     integer;
  v_delta     integer;
  v_cortes    integer := 0;
  v_itens     integer := 0;
begin
  if v_barbearia is null then
    return jsonb_build_object('ok', false, 'erro', 'Entre de novo para registrar.');
  end if;

  v_hoje := (now() at time zone 'America/Sao_Paulo')::date;

  -- Dia que ainda não aconteceu não tem movimento para contar, e quase
  -- sempre é ano digitado errado no seletor de data.
  if p_data is null or p_data > v_hoje then
    return jsonb_build_object('ok', false, 'erro', 'Escolha um dia que já aconteceu.');
  end if;

  if p_data < v_hoje - 366 then
    return jsonb_build_object('ok', false, 'erro', 'Só dá para lançar até um ano atrás.');
  end if;

  if p_barbeiro_id is not null and not exists (
    select 1 from public.barbeiros b
    where b.id = p_barbeiro_id and b.barbearia_id = v_barbearia
  ) then
    return jsonb_build_object('ok', false, 'erro', 'Barbeiro não encontrado nesta barbearia.');
  end if;

  -- Corte sempre tem quem cortou. A venda, não: a geladeira do balcão é
  -- da loja, e entra como avulsa igual à do QR.
  if p_barbeiro_id is null
     and jsonb_array_length(coalesce(p_servicos, '[]'::jsonb)) > 0 then
    return jsonb_build_object(
      'ok', false,
      'erro', 'Escolha o barbeiro para lançar serviços.'
    );
  end if;

  begin
    -- ---------- os serviços ----------
    for v_linha in
      select * from jsonb_array_elements(coalesce(p_servicos, '[]'::jsonb))
    loop
      v_qtd := coalesce((v_linha->>'quantidade')::integer, 0);

      if v_qtd < 0 or v_qtd > 999 then
        raise exception using errcode = 'BR001',
          message = 'Quantidade tem que ser de 0 a 999.';
      end if;

      select s.id, s.nome, s.preco_centavos into v_servico
      from public.servicos s
      where s.id = (v_linha->>'id')::uuid
        and s.barbearia_id = v_barbearia;

      if not found then
        raise exception using errcode = 'BR001',
          message = 'Serviço não encontrado nesta barbearia.';
      end if;

      if v_qtd = 0 then
        -- Zero apaga a linha em vez de guardar um zero: contagem zerada e
        -- contagem inexistente são a mesma coisa, e uma delas suja a view.
        delete from public.registros_servico_manual r
        where r.barbearia_id = v_barbearia
          and r.data = p_data
          and r.barbeiro_id = p_barbeiro_id
          and r.servico_id = v_servico.id;
      else
        insert into public.registros_servico_manual
          (barbearia_id, data, barbeiro_id, servico_id, quantidade, preco_centavos)
        values
          (v_barbearia, p_data, p_barbeiro_id, v_servico.id, v_qtd,
           v_servico.preco_centavos)
        on conflict (barbearia_id, data, barbeiro_id, servico_id) do update
          set quantidade = excluded.quantidade,
              -- Corrigir o dia REPREÇA o dia pela tabela de hoje. É o
              -- preço do serviço agora, e corrigir é relançar.
              preco_centavos = excluded.preco_centavos,
              atualizado_em = now();

        v_cortes := v_cortes + v_qtd;
      end if;
    end loop;

    -- ---------- a loja ----------
    if jsonb_array_length(coalesce(p_produtos, '[]'::jsonb)) > 0 then

      select v.id into v_venda_id
      from public.vendas v
      where v.barbearia_id = v_barbearia
        and v.dia_manual = p_data
        and v.barbeiro_id is not distinct from p_barbeiro_id
      for update;

      if not found then
        insert into public.vendas
          (barbearia_id, total_centavos, dia_manual, barbeiro_id)
        values (v_barbearia, 0, p_data, p_barbeiro_id)
        returning id into v_venda_id;
      end if;

      for v_linha in select * from jsonb_array_elements(p_produtos)
      loop
        v_qtd := coalesce((v_linha->>'quantidade')::integer, 0);

        if v_qtd < 0 or v_qtd > 999 then
          raise exception using errcode = 'BR001',
            message = 'Quantidade tem que ser de 0 a 999.';
        end if;

        -- `for update` segura a linha do estoque até o fim da transação:
        -- sem isso, o QR da loja vendendo o mesmo produto no mesmo
        -- instante faria as duas baixas lerem o mesmo saldo.
        select p.id, p.nome, p.preco_centavos, p.unidades into v_produto
        from public.produtos p
        where p.id = (v_linha->>'id')::uuid
          and p.barbearia_id = v_barbearia
        for update;

        if not found then
          raise exception using errcode = 'BR001',
            message = 'Produto não encontrado nesta barbearia.';
        end if;

        select i.quantidade into v_atual
        from public.itens_venda i
        where i.venda_id = v_venda_id
          and i.produto_id = v_produto.id;

        if not found then
          v_atual := 0;
        end if;

        -- Positivo sai da prateleira; negativo volta para ela.
        v_delta := v_qtd - v_atual;

        if v_delta <> 0 then
          update public.produtos
          set unidades = unidades - v_delta
          where id = v_produto.id
            and barbearia_id = v_barbearia
            and unidades - v_delta >= 0;

          if not found then
            raise exception using errcode = 'BR001',
              message = v_produto.nome || ': você lançou ' || v_qtd
                || ' e só há ' || (v_produto.unidades + v_atual)
                || ' em estoque. Dê entrada no estoque antes.';
          end if;
        end if;

        if v_qtd = 0 then
          delete from public.itens_venda
          where venda_id = v_venda_id and produto_id = v_produto.id;
        elsif v_atual = 0 then
          insert into public.itens_venda
            (venda_id, produto_id, nome, preco_centavos, quantidade)
          values
            (v_venda_id, v_produto.id, v_produto.nome,
             v_produto.preco_centavos, v_qtd);
        else
          update public.itens_venda
          set quantidade = v_qtd,
              nome = v_produto.nome,
              preco_centavos = v_produto.preco_centavos
          where venda_id = v_venda_id and produto_id = v_produto.id;
        end if;

        v_itens := v_itens + v_qtd;
      end loop;

      -- Total derivado dos itens, igual à 0011: somar à mão em dois
      -- lugares é como a diferença aparece no caixa.
      update public.vendas v
      set total_centavos = coalesce(
        (select sum(i.preco_centavos * i.quantidade)
           from public.itens_venda i
          where i.venda_id = v.id),
        0
      )
      where v.id = v_venda_id;

      -- Zerou tudo: a venda sai. R$ 0,00 pendurado vira linha fantasma.
      delete from public.vendas v
      where v.id = v_venda_id
        and not exists (
          select 1 from public.itens_venda i where i.venda_id = v.id
        );
    end if;

  exception
    when sqlstate 'BR001' then
      -- Só erro de regra vira resposta. Falha de verdade sobe e aborta
      -- tudo, que é o que deve acontecer.
      return jsonb_build_object('ok', false, 'erro', sqlerrm);
  end;

  return jsonb_build_object('ok', true, 'cortes', v_cortes, 'itens', v_itens);
end $function$;

CREATE OR REPLACE FUNCTION public.registro_manual_do_dia(p_data date, p_barbeiro_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select jsonb_build_object(
    'servicos', coalesce((
      select jsonb_object_agg(r.servico_id::text, r.quantidade)
      from public.registros_servico_manual r
      where r.barbearia_id = public.barbearia_da_sessao()
        and r.data = p_data
        and r.barbeiro_id = p_barbeiro_id
    ), '{}'::jsonb),
    'produtos', coalesce((
      select jsonb_object_agg(i.produto_id::text, i.quantidade)
      from public.itens_venda i
      join public.vendas v on v.id = i.venda_id
      where v.barbearia_id = public.barbearia_da_sessao()
        and v.dia_manual = p_data
        -- `is not distinct from` e nao `=`: o balcao tem barbeiro nulo, e
        -- `null = null` devolve null, nao verdadeiro.
        and v.barbeiro_id is not distinct from p_barbeiro_id
    ), '{}'::jsonb)
  )
$function$;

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
    coalesce(p_corrigir, false));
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
end $function$;

notify pgrst, 'reload schema';

commit;

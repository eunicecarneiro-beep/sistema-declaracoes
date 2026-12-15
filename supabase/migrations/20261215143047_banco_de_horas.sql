-- Usa os tipos das chaves instaladas no projeto, sem copiar registros.
CREATE TABLE public.banco_horas_movimentos AS
SELECT f.id AS funcionario_id, d.id AS declaracao_id
  FROM public.funcionarios AS f
 CROSS JOIN public.declaracoes AS d
 WITH NO DATA;

ALTER TABLE public.banco_horas_movimentos
  ALTER COLUMN funcionario_id SET NOT NULL,
  ADD COLUMN id uuid PRIMARY KEY,
  ADD COLUMN data date NOT NULL,
  ADD COLUMN hora_inicio time,
  ADD COLUMN hora_fim time,
  ADD COLUMN minutos integer NOT NULL CHECK (minutos BETWEEN 1 AND 1440),
  ADD COLUMN descricao text,
  ADD COLUMN criado_em timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN criado_por uuid NOT NULL DEFAULT auth.uid(),
  ADD CONSTRAINT banco_horas_servidor_fk FOREIGN KEY (funcionario_id)
    REFERENCES public.funcionarios (id) ON DELETE RESTRICT,
  ADD CONSTRAINT banco_horas_declaracao_fk FOREIGN KEY (declaracao_id)
    REFERENCES public.declaracoes (id) ON DELETE RESTRICT,
  ADD CONSTRAINT banco_horas_formato CHECK (
    (declaracao_id IS NULL AND hora_inicio IS NOT NULL AND hora_fim IS NOT NULL
      AND hora_fim > hora_inicio AND descricao IS NOT NULL)
    OR (declaracao_id IS NOT NULL AND hora_inicio IS NULL AND hora_fim IS NULL
      AND descricao IS NULL)
  );

CREATE INDEX banco_horas_extrato_idx
  ON public.banco_horas_movimentos (funcionario_id, data DESC, criado_em DESC, id);
CREATE INDEX banco_horas_declaracao_idx
  ON public.banco_horas_movimentos (declaracao_id) WHERE declaracao_id IS NOT NULL;

ALTER TABLE public.banco_horas_movimentos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.banco_horas_movimentos FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.banco_horas_movimentos TO authenticated, service_role;
GRANT INSERT (id, funcionario_id, declaracao_id, data, hora_inicio, hora_fim, minutos, descricao)
  ON TABLE public.banco_horas_movimentos TO authenticated;

CREATE POLICY banco_horas_leitura ON public.banco_horas_movimentos
  FOR SELECT TO authenticated
  USING ((SELECT private.ec_papel()) IN ('administrador', 'secretaria'));

CREATE POLICY banco_horas_lancamento ON public.banco_horas_movimentos
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.ec_papel()) IN ('administrador', 'secretaria')
    AND criado_por = (SELECT auth.uid()));

CREATE FUNCTION ec_seguranca.validar_movimento_banco_horas()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
DECLARE
  movimento public.banco_horas_movimentos%ROWTYPE;
  total_declaracao numeric;
  saldo bigint;
  compensado bigint;
BEGIN
  IF coalesce(private.ec_papel(), '') NOT IN ('administrador', 'secretaria') THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Sem permissão para lançar horas.';
  END IF;

  IF NEW.declaracao_id IS NULL THEN
    IF NEW.data IS NULL OR NOT isfinite(NEW.data) OR NEW.hora_inicio IS NULL OR NEW.hora_fim IS NULL
      OR NEW.hora_fim <= NEW.hora_inicio OR NEW.hora_fim >= time '24:00'
      OR extract(second FROM NEW.hora_inicio) <> 0 OR extract(second FROM NEW.hora_fim) <> 0 THEN
      RAISE EXCEPTION USING ERRCODE = 'PT422',
        MESSAGE = 'Informe uma data e um horário final posterior ao inicial.';
    END IF;
    NEW.descricao := btrim(NEW.descricao);
    IF NEW.descricao IS NULL OR NEW.descricao !~ '[^[:space:]]'
      OR char_length(NEW.descricao) > 10000 THEN
      RAISE EXCEPTION USING ERRCODE = 'PT422',
        MESSAGE = 'Informe a descrição do trabalho realizado, com até 10.000 caracteres.';
    END IF;
    NEW.minutos := extract(epoch FROM (NEW.hora_fim - NEW.hora_inicio)) / 60;
  ELSE
    -- Bloqueia a edição da declaração enquanto a compensação é registrada.
    SELECT round(d.quantidade_horas::numeric * 60)
      INTO total_declaracao
      FROM public.declaracoes AS d
     WHERE d.id = NEW.declaracao_id AND d.funcionario_id::text = NEW.funcionario_id::text
       AND d.tipo = 'horas'
       FOR SHARE;

    IF total_declaracao IS NULL OR total_declaracao <= 0 OR total_declaracao >= 'Infinity'::numeric THEN
      RAISE EXCEPTION USING ERRCODE = 'PT422',
        MESSAGE = 'Selecione uma declaração de horas válida deste servidor.';
    END IF;
    IF NEW.minutos IS NULL OR NEW.minutos NOT BETWEEN 1 AND 1440 THEN
      RAISE EXCEPTION USING ERRCODE = 'PT422', MESSAGE = 'Confira o tempo a compensar.';
    END IF;
    NEW.data := timezone('America/Sao_Paulo', now())::date;
    NEW.hora_inicio := NULL;
    NEW.hora_fim := NULL;
    NEW.descricao := NULL;
  END IF;

  -- Serializa lançamentos do mesmo servidor, inclusive em declarações diferentes.
  PERFORM pg_advisory_xact_lock(hashtextextended('ec.banco_horas:' || NEW.funcionario_id::text, 0));

  SELECT * INTO movimento FROM public.banco_horas_movimentos WHERE id = NEW.id;
  IF FOUND THEN
    IF (movimento.criado_por, movimento.funcionario_id, movimento.declaracao_id,
        movimento.hora_inicio, movimento.hora_fim, movimento.minutos, movimento.descricao)
      IS DISTINCT FROM
       (NEW.criado_por, NEW.funcionario_id, NEW.declaracao_id,
        NEW.hora_inicio, NEW.hora_fim, NEW.minutos, NEW.descricao)
      OR (NEW.declaracao_id IS NULL AND movimento.data IS DISTINCT FROM NEW.data) THEN
      RAISE EXCEPTION USING ERRCODE = '23505', MESSAGE = 'Identificador já usado em outro lançamento.';
    END IF;
    RETURN NULL;
  END IF;

  IF NEW.declaracao_id IS NOT NULL THEN
    SELECT coalesce(sum(CASE WHEN declaracao_id IS NULL THEN minutos ELSE -minutos END), 0),
           coalesce(sum(minutos) FILTER (WHERE declaracao_id = NEW.declaracao_id), 0)
      INTO saldo, compensado
      FROM public.banco_horas_movimentos
     WHERE funcionario_id = NEW.funcionario_id;

    IF NEW.minutos > saldo THEN
      RAISE EXCEPTION USING ERRCODE = 'PT422',
        MESSAGE = 'Saldo insuficiente. Confira o saldo atualizado do servidor.';
    END IF;
    IF NEW.minutos > total_declaracao - compensado THEN
      RAISE EXCEPTION USING ERRCODE = 'PT422',
        MESSAGE = 'O tempo informado excede as horas em aberto desta declaração.';
    END IF;
  END IF;

  RETURN NEW;
END
$function$;

CREATE TRIGGER banco_horas_validar_lancamento
  BEFORE INSERT ON public.banco_horas_movimentos
  FOR EACH ROW EXECUTE FUNCTION ec_seguranca.validar_movimento_banco_horas();

CREATE FUNCTION ec_seguranca.validar_declaracao_compensada()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
DECLARE
  compensado bigint;
  total_declaracao numeric;
BEGIN
  SELECT coalesce(sum(minutos), 0) INTO compensado
    FROM public.banco_horas_movimentos
   WHERE declaracao_id = OLD.id;

  IF compensado > 0 THEN
    total_declaracao := coalesce(round(NEW.quantidade_horas::numeric * 60), 0);
    IF NEW.funcionario_id IS DISTINCT FROM OLD.funcionario_id OR NEW.tipo IS DISTINCT FROM 'horas'
      OR total_declaracao < compensado OR total_declaracao >= 'Infinity'::numeric THEN
      RAISE EXCEPTION USING ERRCODE = 'PT422',
        MESSAGE = 'A declaração já tem horas compensadas. Mantenha o servidor, o tipo Horas e uma duração que cubra a compensação.';
    END IF;
  END IF;
  RETURN NEW;
END
$function$;

CREATE TRIGGER banco_horas_validar_edicao_declaracao
  BEFORE UPDATE OF funcionario_id, tipo, quantidade_horas ON public.declaracoes
  FOR EACH ROW EXECUTE FUNCTION ec_seguranca.validar_declaracao_compensada();

REVOKE ALL ON FUNCTION ec_seguranca.validar_movimento_banco_horas() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION ec_seguranca.validar_declaracao_compensada() FROM PUBLIC, anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';

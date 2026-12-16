GRANT DELETE ON TABLE public.banco_horas_movimentos TO authenticated;

CREATE POLICY banco_horas_exclusao ON public.banco_horas_movimentos
  FOR DELETE TO authenticated
  USING (declaracao_id IS NULL AND (SELECT private.ec_papel()) = 'administrador');

CREATE FUNCTION ec_seguranca.validar_exclusao_banco_horas()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
DECLARE
  saldo bigint;
BEGIN
  -- Usa o mesmo bloqueio dos lançamentos e preserva as compensações registradas.
  PERFORM pg_advisory_xact_lock(hashtextextended('ec.banco_horas:' || OLD.funcionario_id::text, 0));

  SELECT coalesce(sum(CASE WHEN declaracao_id IS NULL THEN minutos ELSE -minutos END), 0)
    INTO saldo
    FROM public.banco_horas_movimentos
   WHERE funcionario_id = OLD.funcionario_id;

  IF saldo < OLD.minutos THEN
    RAISE EXCEPTION USING ERRCODE = 'PT422',
      MESSAGE = 'A exclusão deixaria o saldo abaixo das horas já compensadas para este funcionário.';
  END IF;

  RETURN OLD;
END
$function$;

CREATE TRIGGER banco_horas_validar_exclusao
  BEFORE DELETE ON public.banco_horas_movimentos
  FOR EACH ROW WHEN (OLD.declaracao_id IS NULL)
  EXECUTE FUNCTION ec_seguranca.validar_exclusao_banco_horas();

REVOKE ALL ON FUNCTION ec_seguranca.validar_exclusao_banco_horas() FROM PUBLIC, anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';

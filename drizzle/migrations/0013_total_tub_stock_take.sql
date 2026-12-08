CREATE OR REPLACE FUNCTION public.total_tub_stock_take(_counts jsonb)
 RETURNS jsonb LANGUAGE plpgsql SET search_path TO 'public'
AS $function$
DECLARE _c jsonb; _f record; _qty int; _expected int; _home uuid; _session uuid := gen_random_uuid(); _variance jsonb := '[]'::jsonb;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('charlies-overall-stock-take'));
  IF jsonb_typeof(_counts) IS DISTINCT FROM 'array' OR jsonb_array_length(_counts)=0 THEN RAISE EXCEPTION 'Nothing counted.'; END IF;
  FOR _c IN SELECT * FROM jsonb_array_elements(_counts) LOOP
    _qty := (_c->>'qty')::int; _expected := (_c->>'expected')::int;
    IF _qty IS NULL OR _qty < 0 THEN RAISE EXCEPTION 'Counts must be zero or more.'; END IF;
    SELECT id,name,tub_qty INTO _f FROM public.flavours WHERE id=(_c->>'flavour_id')::uuid FOR UPDATE;
    IF _f.id IS NULL THEN RAISE EXCEPTION 'Unknown flavour.'; END IF;
    IF _expected IS NOT NULL AND _expected <> _f.tub_qty THEN RAISE EXCEPTION 'Tub stock for % changed while you were counting. Your counts are kept — check the review and save again.', _f.name; END IF;
    -- Keep freezer rows consistent with the total: all tubs sit in the freezer that held the most.
    SELECT fs.freezer_id INTO _home FROM public.freezer_stock fs JOIN public.freezers fr ON fr.id=fs.freezer_id WHERE fs.flavour_id=_f.id ORDER BY fs.tub_qty DESC, fr.position LIMIT 1;
    IF _home IS NULL THEN SELECT id INTO _home FROM public.freezers ORDER BY position LIMIT 1; END IF;
    UPDATE public.freezer_stock SET tub_qty=0, updated_at=now() WHERE flavour_id=_f.id AND freezer_id<>_home;
    INSERT INTO public.freezer_stock(flavour_id,freezer_id,stock_qty,tub_qty,counted_at) VALUES(_f.id,_home,0,_qty,now())
      ON CONFLICT(flavour_id,freezer_id) DO UPDATE SET tub_qty=_qty, counted_at=now(), updated_at=now();
    UPDATE public.flavours SET tub_qty=_qty WHERE id=_f.id;
    IF _qty <> _f.tub_qty THEN
      INSERT INTO public.stock_movements(flavour_id,flavour_name,qty,kind,note,session_id,unit) VALUES(_f.id,_f.name,_qty-_f.tub_qty,'adjustment','Tub stock take',_session,'tub');
    END IF;
    _variance := _variance || jsonb_build_array(jsonb_build_object('name',_f.name,'unit','tub','before',_f.tub_qty,'after',_qty,'diff',_qty-_f.tub_qty,'counted',_qty));
  END LOOP;
  RETURN jsonb_build_object('session_id',_session,'variances',_variance);
END; $function$;
GRANT EXECUTE ON FUNCTION public.total_tub_stock_take(jsonb) TO anon, authenticated, service_role;
CREATE OR REPLACE FUNCTION public.single_freezer_stock_take(_freezer_id uuid, _counts jsonb)
 RETURNS jsonb LANGUAGE plpgsql SET search_path TO 'public'
AS $function$
DECLARE _c jsonb; _f record; _qty int; _old_total int; _other int; _new_total int; _unit text; _session uuid := gen_random_uuid(); _variance jsonb := '[]'::jsonb; _fname text;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('charlies-overall-stock-take'));
  SELECT name INTO _fname FROM public.freezers WHERE id=_freezer_id;
  IF _fname IS NULL THEN RAISE EXCEPTION 'Freezer not found.'; END IF;
  IF jsonb_typeof(_counts) IS DISTINCT FROM 'array' OR jsonb_array_length(_counts)=0 THEN RAISE EXCEPTION 'Nothing counted.'; END IF;
  FOR _c IN SELECT * FROM jsonb_array_elements(_counts) LOOP
    _unit := _c->>'unit'; _qty := (_c->>'qty')::int;
    IF _unit NOT IN ('tray','tub') OR _qty IS NULL OR _qty < 0 THEN RAISE EXCEPTION 'Counts must be zero or more.'; END IF;
    SELECT id,name,stock_qty,tub_qty INTO _f FROM public.flavours WHERE id=(_c->>'flavour_id')::uuid FOR UPDATE;
    IF _f.id IS NULL THEN RAISE EXCEPTION 'Unknown flavour.'; END IF;
    INSERT INTO public.freezer_stock(flavour_id,freezer_id,stock_qty,tub_qty) VALUES(_f.id,_freezer_id,0,0) ON CONFLICT(flavour_id,freezer_id) DO NOTHING;
    SELECT coalesce(sum(CASE WHEN _unit='tray' THEN stock_qty ELSE tub_qty END),0) INTO _other FROM public.freezer_stock WHERE flavour_id=_f.id AND freezer_id<>_freezer_id;
    _new_total := _qty + _other;
    IF _unit='tray' THEN
      _old_total := _f.stock_qty;
      UPDATE public.freezer_stock SET stock_qty=_qty,counted_at=now(),updated_at=now() WHERE flavour_id=_f.id AND freezer_id=_freezer_id;
      UPDATE public.flavours SET stock_qty=_new_total WHERE id=_f.id;
    ELSE
      _old_total := _f.tub_qty;
      UPDATE public.freezer_stock SET tub_qty=_qty,counted_at=now(),updated_at=now() WHERE flavour_id=_f.id AND freezer_id=_freezer_id;
      UPDATE public.flavours SET tub_qty=_new_total WHERE id=_f.id;
    END IF;
    IF _new_total <> _old_total THEN
      INSERT INTO public.stock_movements(flavour_id,flavour_name,qty,kind,note,session_id,unit) VALUES(_f.id,_f.name,_new_total-_old_total,'adjustment','Stock take — '||_fname||' only',_session,_unit);
    END IF;
    _variance := _variance || jsonb_build_array(jsonb_build_object('name',_f.name,'unit',_unit,'before',_old_total,'after',_new_total,'diff',_new_total-_old_total,'counted',_qty,'other',_other));
  END LOOP;
  RETURN jsonb_build_object('session_id',_session,'variances',_variance);
END; $function$;
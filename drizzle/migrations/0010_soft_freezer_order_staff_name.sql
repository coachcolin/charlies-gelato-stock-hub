ALTER TABLE public.soft_freezer_orders ADD COLUMN IF NOT EXISTS staff_name text;
DROP FUNCTION IF EXISTS public.start_soft_freezer_order(uuid, jsonb, text);
CREATE OR REPLACE FUNCTION public.start_soft_freezer_order(
  _request_id uuid, _items jsonb, _kind text, _staff_name text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE _id uuid; _item jsonb; _position integer := 0; _name text := btrim(coalesce(_staff_name,''));
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('charlies-soft-freezer-order'));
  IF _kind IS NULL OR _kind NOT IN ('soft','tub') THEN RAISE EXCEPTION 'Unknown freezer order type.'; END IF;
  SELECT id INTO _id FROM public.soft_freezer_orders WHERE request_id=_request_id;
  IF _id IS NOT NULL THEN RETURN _id; END IF;
  IF _name = '' OR length(_name) > 60 THEN RAISE EXCEPTION 'Enter your name before starting.'; END IF;
  IF _request_id IS NULL OR _items IS NULL OR jsonb_typeof(_items) <> 'array' THEN RAISE EXCEPTION 'Select at least one flavour.'; END IF;
  IF jsonb_array_length(_items)=0 THEN RAISE EXCEPTION 'Select at least one flavour.'; END IF;
  IF EXISTS(SELECT 1 FROM public.soft_freezer_orders WHERE status='active' AND kind=_kind) THEN
    RAISE EXCEPTION 'A collection is already in progress. Reopen it to continue.';
  END IF;
  INSERT INTO public.soft_freezer_orders(request_id, kind, staff_name) VALUES(_request_id, _kind, _name) RETURNING id INTO _id;
  FOR _item IN SELECT * FROM jsonb_array_elements(_items) LOOP
    IF (_item->>'qty') IS NULL OR (_item->>'qty')::integer <= 0
       OR (_item->>'unit') IS NULL OR (_item->>'unit') NOT IN ('tray','tub') THEN
      RAISE EXCEPTION 'Invalid collection quantity or unit.';
    END IF;
    IF _kind = 'tub' AND (_item->>'unit') <> 'tub' THEN RAISE EXCEPTION 'Tub freezer orders only take tubs.'; END IF;
    INSERT INTO public.soft_freezer_order_items(order_id,flavour_id,flavour_name,qty,unit,position)
    SELECT _id,id,name,(_item->>'qty')::integer,_item->>'unit',_position FROM public.flavours WHERE id=(_item->>'flavour_id')::uuid;
    IF NOT FOUND THEN RAISE EXCEPTION 'A selected flavour no longer exists.'; END IF;
    _position := _position + 1;
  END LOOP;
  RETURN _id;
END;
$function$;
REVOKE ALL ON FUNCTION public.start_soft_freezer_order(uuid, jsonb, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.start_soft_freezer_order(uuid, jsonb, text, text) TO anon, authenticated, service_role;
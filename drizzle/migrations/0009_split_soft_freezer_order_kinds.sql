-- Split soft freezer orders into two kinds: 'soft' (the existing tray+tub order)
-- and 'tub' (a new tubs-only order). Both can be active at the same time.

ALTER TABLE public.soft_freezer_orders
  ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'soft';

ALTER TABLE public.soft_freezer_orders
  DROP CONSTRAINT IF EXISTS soft_freezer_orders_kind_check;
ALTER TABLE public.soft_freezer_orders
  ADD CONSTRAINT soft_freezer_orders_kind_check CHECK (kind IN ('soft','tub'));

-- One active order per kind instead of one overall.
DROP INDEX IF EXISTS public.one_active_soft_freezer_order;
CREATE UNIQUE INDEX one_active_soft_freezer_order_per_kind
  ON public.soft_freezer_orders (kind)
  WHERE status = 'active';

DROP FUNCTION IF EXISTS public.start_soft_freezer_order(uuid, jsonb);
CREATE OR REPLACE FUNCTION public.start_soft_freezer_order(
  _request_id uuid, _items jsonb, _kind text DEFAULT 'soft')
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE _id uuid; _item jsonb; _position integer := 0;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('charlies-soft-freezer-order'));
  IF _kind IS NULL OR _kind NOT IN ('soft','tub') THEN RAISE EXCEPTION 'Unknown freezer order type.'; END IF;
  SELECT id INTO _id FROM public.soft_freezer_orders WHERE request_id=_request_id;
  IF _id IS NOT NULL THEN RETURN _id; END IF;
  IF _request_id IS NULL OR _items IS NULL OR jsonb_typeof(_items) <> 'array' THEN RAISE EXCEPTION 'Select at least one flavour.'; END IF;
  IF jsonb_array_length(_items)=0 THEN RAISE EXCEPTION 'Select at least one flavour.'; END IF;
  IF EXISTS(SELECT 1 FROM public.soft_freezer_orders WHERE status='active' AND kind=_kind) THEN
    RAISE EXCEPTION 'A collection is already in progress. Reopen it to continue.';
  END IF;
  INSERT INTO public.soft_freezer_orders(request_id, kind) VALUES(_request_id, _kind) RETURNING id INTO _id;
  FOR _item IN SELECT * FROM jsonb_array_elements(_items) LOOP
    IF (_item->>'qty') IS NULL OR (_item->>'qty')::integer <= 0
       OR (_item->>'unit') IS NULL OR (_item->>'unit') NOT IN ('tray','tub') THEN
      RAISE EXCEPTION 'Invalid collection quantity or unit.';
    END IF;
    IF _kind = 'tub' AND (_item->>'unit') <> 'tub' THEN
      RAISE EXCEPTION 'Tub freezer orders only take tubs.';
    END IF;
    INSERT INTO public.soft_freezer_order_items(order_id,flavour_id,flavour_name,qty,unit,position)
    SELECT _id,id,name,(_item->>'qty')::integer,_item->>'unit',_position
    FROM public.flavours WHERE id=(_item->>'flavour_id')::uuid;
    IF NOT FOUND THEN RAISE EXCEPTION 'A selected flavour no longer exists.'; END IF;
    _position := _position + 1;
  END LOOP;
  RETURN _id;
END;
$function$;

-- Ticking a line deducts stock, labelled by order kind.
CREATE OR REPLACE FUNCTION public.collect_soft_freezer_item(_item_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE _order uuid; _status text; _kind text; _item public.soft_freezer_order_items%ROWTYPE; _session uuid;
BEGIN
  SELECT order_id INTO _order FROM public.soft_freezer_order_items WHERE id=_item_id;
  SELECT status, kind INTO _status, _kind FROM public.soft_freezer_orders WHERE id=_order FOR UPDATE;
  SELECT * INTO _item FROM public.soft_freezer_order_items WHERE id=_item_id FOR UPDATE;
  IF _item.id IS NULL THEN RAISE EXCEPTION 'This collection line could not be found.'; END IF;
  IF _item.collected_at IS NOT NULL THEN RETURN false; END IF;
  IF _status IS DISTINCT FROM 'active' THEN RAISE EXCEPTION 'This collection is already complete.'; END IF;
  _session := public.apply_stock_movements(
    jsonb_build_array(jsonb_build_object('flavour_id',_item.flavour_id,'qty',-_item.qty,'unit',_item.unit)),
    'removal',
    CASE WHEN _kind = 'tub' THEN 'Tub freezer order' ELSE 'Soft freezer order' END,
    NULL::uuid, 'Charlie''s Shop');
  UPDATE public.soft_freezer_order_items SET collected_at=now(),movement_session_id=_session WHERE id=_item_id;
  IF NOT EXISTS(SELECT 1 FROM public.soft_freezer_order_items WHERE order_id=_order AND collected_at IS NULL) THEN
    UPDATE public.soft_freezer_orders SET status='completed',completed_at=now() WHERE id=_order;
  END IF;
  RETURN true;
END;
$function$;

-- Unticking restores stock; the "another collection started" guard is per kind.
CREATE OR REPLACE FUNCTION public.uncollect_soft_freezer_item(_item_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _order uuid;
  _status text;
  _kind text;
  _item public.soft_freezer_order_items%ROWTYPE;
  _session uuid;
  _other_active boolean;
BEGIN
  SELECT order_id INTO _order FROM public.soft_freezer_order_items WHERE id=_item_id;
  IF _order IS NULL THEN RAISE EXCEPTION 'This collection line could not be found.'; END IF;
  SELECT status, kind INTO _status, _kind FROM public.soft_freezer_orders WHERE id=_order FOR UPDATE;
  SELECT * INTO _item FROM public.soft_freezer_order_items WHERE id=_item_id FOR UPDATE;
  IF _item.id IS NULL THEN RAISE EXCEPTION 'This collection line could not be found.'; END IF;
  IF _item.collected_at IS NULL THEN RETURN false; END IF;
  IF _status = 'completed' THEN
    SELECT EXISTS(SELECT 1 FROM public.soft_freezer_orders
                  WHERE status='active' AND id <> _order AND kind = _kind) INTO _other_active;
    IF _other_active THEN RAISE EXCEPTION 'A new collection has already started, so this one can no longer be changed.'; END IF;
  END IF;
  _session := public.apply_stock_movements(
    jsonb_build_array(jsonb_build_object('flavour_id', _item.flavour_id, 'qty', _item.qty, 'unit', _item.unit)),
    'addition',
    CASE WHEN _kind = 'tub' THEN 'Tub freezer order (unticked)' ELSE 'Soft freezer order (unticked)' END,
    NULL::uuid, 'Charlie''s Shop');
  UPDATE public.soft_freezer_order_items SET collected_at=NULL, movement_session_id=NULL WHERE id=_item_id;
  IF _status = 'completed' THEN
    UPDATE public.soft_freezer_orders SET status='active', completed_at=NULL WHERE id=_order;
  END IF;
  RETURN true;
END;
$function$;

-- Editing a line on the collection screen; tub orders only accept tubs.
CREATE OR REPLACE FUNCTION public.set_soft_freezer_item(_order_id uuid, _flavour_id uuid, _unit text, _qty integer)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE _status text; _kind text; _item public.soft_freezer_order_items%ROWTYPE;
BEGIN
  IF _unit IS NULL OR _unit NOT IN ('tray','tub') OR _qty IS NULL OR _qty < 0 THEN RAISE EXCEPTION 'Invalid quantity or unit.'; END IF;
  SELECT status, kind INTO _status, _kind FROM public.soft_freezer_orders WHERE id=_order_id FOR UPDATE;
  IF _status IS DISTINCT FROM 'active' THEN RAISE EXCEPTION 'This collection is already complete.'; END IF;
  IF _kind = 'tub' AND _unit <> 'tub' THEN RAISE EXCEPTION 'Tub freezer orders only take tubs.'; END IF;
  SELECT * INTO _item FROM public.soft_freezer_order_items WHERE order_id=_order_id AND flavour_id=_flavour_id AND unit=_unit FOR UPDATE;
  IF _item.id IS NOT NULL AND _item.collected_at IS NOT NULL THEN RAISE EXCEPTION 'That line is already collected.'; END IF;
  IF _qty = 0 THEN
    IF _item.id IS NOT NULL THEN DELETE FROM public.soft_freezer_order_items WHERE id=_item.id; END IF;
  ELSIF _item.id IS NOT NULL THEN
    UPDATE public.soft_freezer_order_items SET qty=_qty WHERE id=_item.id;
  ELSE
    INSERT INTO public.soft_freezer_order_items(order_id,flavour_id,flavour_name,qty,unit,position)
    SELECT _order_id,id,name,_qty,_unit,COALESCE((SELECT max(position)+1 FROM public.soft_freezer_order_items WHERE order_id=_order_id),0)
    FROM public.flavours WHERE id=_flavour_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'That flavour no longer exists.'; END IF;
  END IF;
  IF EXISTS(SELECT 1 FROM public.soft_freezer_order_items WHERE order_id=_order_id)
   AND NOT EXISTS(SELECT 1 FROM public.soft_freezer_order_items WHERE order_id=_order_id AND collected_at IS NULL) THEN
    UPDATE public.soft_freezer_orders SET status='completed',completed_at=now() WHERE id=_order_id;
  END IF;
  RETURN true;
END;
$function$;

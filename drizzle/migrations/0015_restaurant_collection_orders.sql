ALTER TABLE public.soft_freezer_orders ADD COLUMN restaurant_name text;
ALTER TABLE public.soft_freezer_orders DROP CONSTRAINT soft_freezer_orders_kind_check;
ALTER TABLE public.soft_freezer_orders ADD CONSTRAINT soft_freezer_orders_kind_check CHECK (kind IN ('soft','tub','restaurant'));
ALTER TABLE public.soft_freezer_orders ADD CONSTRAINT restaurant_order_name_check CHECK (kind <> 'restaurant' OR (restaurant_name IS NOT NULL AND length(btrim(restaurant_name)) BETWEEN 1 AND 120));

CREATE FUNCTION public.start_restaurant_order(_request_id uuid, _items jsonb, _staff_name text, _restaurant_name text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _id uuid; _item jsonb; _position integer := 0; _name text := btrim(coalesce(_staff_name,'')); _restaurant text := btrim(coalesce(_restaurant_name,''));
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('charlies-soft-freezer-order'));
  SELECT id INTO _id FROM public.soft_freezer_orders WHERE request_id=_request_id AND kind='restaurant';
  IF _id IS NOT NULL THEN RETURN _id; END IF;
  IF _name = '' OR length(_name)>60 THEN RAISE EXCEPTION 'Enter your name before starting.'; END IF;
  IF _restaurant = '' OR length(_restaurant)>120 THEN RAISE EXCEPTION 'Enter the restaurant name.'; END IF;
  IF _request_id IS NULL OR jsonb_typeof(_items) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Select at least one flavour.'; END IF;
  IF jsonb_array_length(_items)=0 THEN RAISE EXCEPTION 'Select at least one flavour.'; END IF;
  IF EXISTS(SELECT 1 FROM public.soft_freezer_orders WHERE status='active' AND kind='restaurant') THEN RAISE EXCEPTION 'A restaurant collection is already in progress. Reopen it to continue.'; END IF;
  INSERT INTO public.soft_freezer_orders(request_id,kind,staff_name,restaurant_name) VALUES(_request_id,'restaurant',_name,_restaurant) RETURNING id INTO _id;
  FOR _item IN SELECT * FROM jsonb_array_elements(_items) LOOP
    IF (_item->>'qty') IS NULL OR (_item->>'qty')::integer<=0 OR (_item->>'unit') IS NULL OR (_item->>'unit') NOT IN ('tray','tub') THEN RAISE EXCEPTION 'Invalid collection quantity or unit.'; END IF;
    INSERT INTO public.soft_freezer_order_items(order_id,flavour_id,flavour_name,qty,unit,position)
    SELECT _id,id,name,(_item->>'qty')::integer,_item->>'unit',_position FROM public.flavours WHERE id=(_item->>'flavour_id')::uuid;
    IF NOT FOUND THEN RAISE EXCEPTION 'A selected flavour no longer exists.'; END IF;
    _position := _position+1;
  END LOOP;
  RETURN _id;
END; $$;
REVOKE ALL ON FUNCTION public.start_restaurant_order(uuid,jsonb,text,text) FROM public;
GRANT EXECUTE ON FUNCTION public.start_restaurant_order(uuid,jsonb,text,text) TO anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.collect_soft_freezer_item(_item_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _order uuid; _status text; _kind text; _restaurant text; _item public.soft_freezer_order_items%ROWTYPE; _session uuid;
BEGIN
  SELECT order_id INTO _order FROM public.soft_freezer_order_items WHERE id=_item_id;
  SELECT status,kind,restaurant_name INTO _status,_kind,_restaurant FROM public.soft_freezer_orders WHERE id=_order FOR UPDATE;
  SELECT * INTO _item FROM public.soft_freezer_order_items WHERE id=_item_id FOR UPDATE;
  IF _item.id IS NULL THEN RAISE EXCEPTION 'This collection line could not be found.'; END IF;
  IF _item.collected_at IS NOT NULL THEN RETURN false; END IF;
  IF _status IS DISTINCT FROM 'active' THEN RAISE EXCEPTION 'This collection is already complete.'; END IF;
  _session := public.apply_stock_movements(jsonb_build_array(jsonb_build_object('flavour_id',_item.flavour_id,'qty',-_item.qty,'unit',_item.unit)),
    CASE WHEN _kind='restaurant' THEN 'wholesale' ELSE 'removal' END,
    CASE WHEN _kind='restaurant' THEN 'Restaurant order — '||_restaurant WHEN _kind='tub' THEN 'Tub freezer order' ELSE 'Soft freezer order' END,
    NULL::uuid,CASE WHEN _kind='restaurant' THEN _restaurant ELSE 'Charlie''s Shop' END);
  UPDATE public.soft_freezer_order_items SET collected_at=now(),movement_session_id=_session WHERE id=_item_id;
  IF NOT EXISTS(SELECT 1 FROM public.soft_freezer_order_items WHERE order_id=_order AND collected_at IS NULL) THEN
    UPDATE public.soft_freezer_orders SET status='completed',completed_at=now() WHERE id=_order;
  END IF;
  RETURN true;
END; $$;

CREATE OR REPLACE FUNCTION public.uncollect_soft_freezer_item(_item_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _order uuid; _status text; _kind text; _restaurant text; _item public.soft_freezer_order_items%ROWTYPE; _session uuid; _other_active boolean;
BEGIN
  SELECT order_id INTO _order FROM public.soft_freezer_order_items WHERE id=_item_id;
  IF _order IS NULL THEN RAISE EXCEPTION 'This collection line could not be found.'; END IF;
  SELECT status,kind,restaurant_name INTO _status,_kind,_restaurant FROM public.soft_freezer_orders WHERE id=_order FOR UPDATE;
  SELECT * INTO _item FROM public.soft_freezer_order_items WHERE id=_item_id FOR UPDATE;
  IF _item.id IS NULL THEN RAISE EXCEPTION 'This collection line could not be found.'; END IF;
  IF _item.collected_at IS NULL THEN RETURN false; END IF;
  IF _status='completed' THEN
    SELECT EXISTS(SELECT 1 FROM public.soft_freezer_orders WHERE status='active' AND id<>_order AND kind=_kind) INTO _other_active;
    IF _other_active THEN RAISE EXCEPTION 'A new collection has already started, so this one can no longer be changed.'; END IF;
  END IF;
  _session := public.apply_stock_movements(jsonb_build_array(jsonb_build_object('flavour_id',_item.flavour_id,'qty',_item.qty,'unit',_item.unit)), 'addition',
    CASE WHEN _kind='restaurant' THEN 'Restaurant order (unticked) — '||_restaurant WHEN _kind='tub' THEN 'Tub freezer order (unticked)' ELSE 'Soft freezer order (unticked)' END,
    NULL::uuid,CASE WHEN _kind='restaurant' THEN _restaurant ELSE 'Charlie''s Shop' END);
  IF _kind='restaurant' THEN
    UPDATE public.stock_movements SET kind='adjustment',note='Restaurant collection reversed — '||_restaurant WHERE session_id=_item.movement_session_id AND kind='wholesale';
  END IF;
  UPDATE public.soft_freezer_order_items SET collected_at=NULL,movement_session_id=NULL WHERE id=_item_id;
  IF _status='completed' THEN UPDATE public.soft_freezer_orders SET status='active',completed_at=NULL WHERE id=_order; END IF;
  RETURN true;
END; $$;
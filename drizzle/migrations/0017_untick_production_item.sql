CREATE OR REPLACE FUNCTION public.uncomplete_production_item(_item_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE _report uuid; _status text; _item public.production_report_items%ROWTYPE;
BEGIN
  SELECT report_id INTO _report FROM public.production_report_items WHERE id = _item_id;
  SELECT status INTO _status FROM public.production_reports WHERE id = _report FOR UPDATE;
  SELECT * INTO _item FROM public.production_report_items WHERE id = _item_id FOR UPDATE;
  IF _item.id IS NULL THEN RAISE EXCEPTION 'This flavour could not be found.'; END IF;
  IF _status IS DISTINCT FROM 'active' THEN RAISE EXCEPTION 'This report is closed.'; END IF;
  IF NOT _item.done THEN RETURN false; END IF;
  IF _item.flavour_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.production_report_items
    WHERE report_id = _report AND flavour_id = _item.flavour_id AND NOT done AND id <> _item_id
  ) THEN
    RAISE EXCEPTION '% is already waiting to be made elsewhere on this plan, so this tick cannot be undone.', _item.flavour_name;
  END IF;
  IF _item.flavour_id IS NOT NULL THEN
    PERFORM public.apply_stock_movements(
      jsonb_build_array(
        jsonb_build_object('flavour_id', _item.flavour_id, 'qty', -COALESCE(_item.produced_qty, 0), 'unit', 'tray'),
        jsonb_build_object('flavour_id', _item.flavour_id, 'qty', -COALESCE(_item.produced_tubs, 0), 'unit', 'tub')
      ),
      'adjustment', 'Unticked production: ' || _item.flavour_name, NULL, NULL);
  END IF;
  UPDATE public.production_report_items SET done = false, produced_qty = NULL, produced_tubs = NULL WHERE id = _item_id;
  RETURN true;
END; $$;
GRANT EXECUTE ON FUNCTION public.uncomplete_production_item(uuid) TO anon, authenticated, service_role;
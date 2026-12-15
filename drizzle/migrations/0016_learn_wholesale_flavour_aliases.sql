ALTER TABLE public.wholesale_order_items
  ADD COLUMN source_name text;

CREATE TABLE public.flavour_aliases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  alias text NOT NULL CHECK (btrim(alias) <> ''),
  normalized_alias text NOT NULL UNIQUE CHECK (btrim(normalized_alias) <> ''),
  flavour_id uuid NOT NULL REFERENCES public.flavours(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX flavour_aliases_flavour_id_idx ON public.flavour_aliases(flavour_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.flavour_aliases TO anon, authenticated;
GRANT ALL ON public.flavour_aliases TO service_role;
ALTER TABLE public.flavour_aliases ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Shared access to flavour aliases" ON public.flavour_aliases
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

CREATE OR REPLACE FUNCTION public.set_wholesale_item_flavour(
  _item_id uuid,
  _flavour_id uuid,
  _normalised_alias text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _source_name text;
  _flavour_name text;
BEGIN
  SELECT name INTO _flavour_name
  FROM public.flavours
  WHERE id = _flavour_id AND active = true;

  IF _flavour_name IS NULL THEN
    RAISE EXCEPTION 'Choose an active flavour';
  END IF;

  UPDATE public.wholesale_order_items
  SET flavour_id = _flavour_id, flavour_name = _flavour_name
  WHERE id = _item_id
    AND order_id IN (SELECT id FROM public.wholesale_orders WHERE status = 'active')
  RETURNING source_name INTO _source_name;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'This order line is missing or the order is already closed';
  END IF;

  IF NULLIF(btrim(_source_name), '') IS NOT NULL
    AND NULLIF(btrim(_normalised_alias), '') IS NOT NULL THEN
    INSERT INTO public.flavour_aliases (alias, normalized_alias, flavour_id)
    VALUES (btrim(_source_name), btrim(_normalised_alias), _flavour_id)
    ON CONFLICT (normalized_alias) DO UPDATE
    SET alias = EXCLUDED.alias,
        flavour_id = EXCLUDED.flavour_id,
        updated_at = now();
  END IF;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.set_wholesale_item_flavour(uuid, uuid, text)
  TO anon, authenticated, service_role;

INSERT INTO public.flavour_aliases (alias, normalized_alias, flavour_id)
SELECT 'Pineapple Lumps', 'pineapple lumps', id
FROM public.flavours
WHERE name = 'Pineapple Lump'
ON CONFLICT (normalized_alias) DO NOTHING;
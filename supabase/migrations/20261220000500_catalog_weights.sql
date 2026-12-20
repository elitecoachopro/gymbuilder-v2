-- Only write if the listing is still editorial and its commercial data has not changed.
CREATE OR REPLACE FUNCTION public.apply_catalog_check(snapshot jsonb, observation jsonb)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  UPDATE public.products p SET
    specs = CASE WHEN observation ? 'weightPrices'
      AND observation->>'state' = 'verified'
      AND p.source_url = 'https://www.roguefitness.com/rogue-kettlebells'
      THEN p.specs || (observation->'weightPrices') ELSE p.specs END,
    source_checked_at = now(),
    source_state = observation->>'state',
    source_stock = observation->>'stock',
    source_url = coalesce(observation->>'link', p.source_url),
    listed_price_amount = coalesce((observation->>'amount')::numeric, p.listed_price_amount),
    listed_price_currency = coalesce(observation->>'currency', p.listed_price_currency),
    price_eur = CASE WHEN observation->>'currency' = 'EUR' THEN (observation->>'amount')::numeric ELSE p.price_eur END
  FROM public.supplier_profiles s
  WHERE p.id = (snapshot->>'id')::uuid AND s.id = p.supplier_id
    AND s.user_id IS NULL AND s.status = 'approved' AND p.status IN ('active','featured')
    AND (NOT (snapshot ? 'specs') OR p.specs IS NOT DISTINCT FROM nullif(snapshot->'specs','null'::jsonb))
    AND p.source_url = snapshot->>'source_url'
    AND p.source_checked_at IS NOT DISTINCT FROM (snapshot->>'source_checked_at')::timestamptz
    AND p.listed_price_amount IS NOT DISTINCT FROM (snapshot->>'listed_price_amount')::numeric
    AND p.listed_price_currency IS NOT DISTINCT FROM (snapshot->>'listed_price_currency')
    AND p.price_eur IS NOT DISTINCT FROM (snapshot->>'price_eur')::numeric;
  RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION public.apply_catalog_check(jsonb,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_catalog_check(jsonb,jsonb) TO service_role;

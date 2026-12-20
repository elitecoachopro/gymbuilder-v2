ALTER TABLE public.products
  ADD COLUMN source_stock text CHECK (source_stock IN ('available','unavailable','preorder')),
  ADD COLUMN source_checked_at timestamptz,
  ADD COLUMN source_state text CHECK (source_state IN ('verified','review','missing','unreachable','unsupported'));

-- Only write if the listing is still editorial and its commercial data has not changed.
CREATE FUNCTION public.apply_catalog_check(snapshot jsonb, observation jsonb)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  UPDATE public.products p SET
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
    AND p.source_url = snapshot->>'source_url'
    AND p.source_checked_at IS NOT DISTINCT FROM (snapshot->>'source_checked_at')::timestamptz
    AND p.listed_price_amount IS NOT DISTINCT FROM (snapshot->>'listed_price_amount')::numeric
    AND p.listed_price_currency IS NOT DISTINCT FROM (snapshot->>'listed_price_currency')
    AND p.price_eur IS NOT DISTINCT FROM (snapshot->>'price_eur')::numeric;
  RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION public.apply_catalog_check(jsonb,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_catalog_check(jsonb,jsonb) TO service_role;

CREATE OR REPLACE VIEW public.public_catalog_products WITH (security_invoker = true) AS
SELECT product.id, product.supplier_id, product.name, product.description, product.category,
       product.brand_id, product.condition, product.price_eur, product.images, product.specs,
       product.status, product.created_at, product.updated_at, product.images_360,
       brand.name AS brand_name, supplier.country AS supplier_country,
       public.catalog_market(supplier.country) AS market, brand.country AS brand_country,
       product.source_url, product.listed_price_amount, product.listed_price_currency, product.source_stock, product.source_checked_at, product.source_state
FROM public.products product
JOIN public.supplier_profiles supplier ON supplier.id = product.supplier_id AND supplier.status = 'approved'
LEFT JOIN public.brands brand ON brand.id = product.brand_id
WHERE product.status IN ('active', 'featured');

NOTIFY pgrst, 'reload schema';

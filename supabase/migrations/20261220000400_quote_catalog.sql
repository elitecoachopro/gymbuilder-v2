ALTER TABLE public.products
  DROP CONSTRAINT products_source_state_check,
  ADD CONSTRAINT products_source_state_check CHECK (
    source_state IN ('verified','review','missing','unreachable','unsupported','quote')
  );

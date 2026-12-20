ALTER TABLE public.gym_traffic_events DROP CONSTRAINT gym_traffic_events_kind_check,
  ADD CONSTRAINT gym_traffic_events_kind_check CHECK (kind IN ('view','phone','whatsapp','email','website','enquiry'));
CREATE INDEX gym_traffic_journey ON public.gym_traffic_events(environment,session_hash,supplier_id,occurred_at);

CREATE OR REPLACE FUNCTION public.record_gymbuilder_event(p_event_id UUID, p_path TEXT, p_session_hash TEXT, p_kind TEXT, p_source TEXT, p_actor_id UUID DEFAULT NULL, p_environment TEXT DEFAULT 'development', p_session_id UUID DEFAULT NULL)
RETURNS BOOLEAN LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE
  v_scope TEXT := 'page'; v_supplier UUID; v_product UUID; v_inserted UUID;
BEGIN
  IF p_event_id IS NULL OR p_session_hash IS NULL OR p_session_hash !~ '^[0-9a-f]{64}$' OR p_kind IS NULL OR p_kind NOT IN ('view','phone','whatsapp','email','website','enquiry')
    OR p_source IS NULL OR p_source NOT IN ('direct','facebook','instagram','google','bing','email','tiktok','linkedin','campaign','referral','unknown') THEN RETURN false; END IF;
  IF p_path ~ '^/(products|suppliers)/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    IF p_path LIKE '/products/%' THEN
      v_scope := 'product';
      SELECT p.id, p.supplier_id INTO v_product, v_supplier
      FROM public.products p JOIN public.supplier_profiles s ON s.id = p.supplier_id
      WHERE p.id = split_part(p_path, '/', 3)::uuid AND p.status IN ('active', 'featured') AND s.status = 'approved';
      IF v_product IS NULL THEN RETURN false; END IF;
    ELSE
      v_scope := 'supplier';
      SELECT id INTO v_supplier FROM public.supplier_profiles
      WHERE id = split_part(p_path, '/', 3)::uuid AND status = 'approved';
      IF v_supplier IS NULL THEN RETURN false; END IF;
    END IF;
  ELSIF p_path IS NULL OR p_path NOT IN (
    '/', '/products', '/suppliers', '/pricing', '/about', '/faq', '/contact',
    '/consultation', '/cum-functioneaza', '/construieste-sala', '/configurator', '/configurator/studio', '/blog', '/estimator-buget', '/compare'
  ) AND p_path !~ '^/construieste-sala/[a-z0-9-]{1,60}$' THEN RETURN false;
  END IF;

  IF EXISTS (SELECT 1 FROM public.users WHERE id = p_actor_id AND role = 'admin')
    OR EXISTS (SELECT 1 FROM public.supplier_profiles WHERE id = v_supplier AND user_id = p_actor_id)
  THEN RETURN false; END IF;


  IF p_environment NOT IN ('production','preview','development') OR p_environment IS NULL OR p_session_id IS NULL THEN RETURN false; END IF;
  IF p_kind='view' THEN
    IF NOT public.record_traffic_view(p_event_id,p_session_id,p_path,p_environment,p_actor_id) THEN RETURN false; END IF;
  END IF;

  INSERT INTO public.gym_traffic_events(environment,event_id,path,kind,source,session_hash,scope,supplier_id,product_id)
  VALUES (p_environment,p_event_id,p_path,p_kind,p_source,p_session_hash,v_scope,v_supplier,v_product)
  ON CONFLICT (environment,event_id) DO NOTHING RETURNING event_id INTO v_inserted;
  IF v_inserted IS NULL THEN RETURN false; END IF;
  IF p_kind='view' AND p_environment='production' THEN
    INSERT INTO public.page_views(path,session_hash,scope,supplier_id,product_id)
    VALUES(p_path,p_session_hash,v_scope,v_supplier,v_product)
    ON CONFLICT(path,session_hash,viewed_on) DO NOTHING;
  END IF;
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.gymbuilder_detailed_report(p_user_id UUID, p_days INTEGER DEFAULT 30, p_day DATE DEFAULT NULL, p_environment TEXT DEFAULT 'development')
RETURNS JSONB LANGUAGE plpgsql STABLE SET search_path = public, pg_temp AS $$
DECLARE
  v_role TEXT; v_supplier UUID;
  v_today DATE := (now() AT TIME ZONE 'Europe/Bucharest')::date;
  v_day DATE;
  v_start TIMESTAMPTZ; v_end TIMESTAMPTZ; v_day_start TIMESTAMPTZ; v_day_end TIMESTAMPTZ;
  v_result JSONB;
  v_projects_created BIGINT; v_projects_completed BIGINT;
BEGIN
  IF p_environment IS NULL OR p_environment NOT IN ('production','preview','development') THEN RAISE EXCEPTION 'Invalid environment' USING ERRCODE='22023'; END IF;
  IF p_days IS NULL OR p_days NOT IN (1,7,30,90) THEN RAISE EXCEPTION 'Invalid period' USING ERRCODE='22023'; END IF;
  SELECT role::text INTO v_role FROM public.users WHERE id = p_user_id AND email_verified;
  IF v_role = 'supplier' THEN
    SELECT id INTO v_supplier FROM public.supplier_profiles WHERE user_id=p_user_id;
    IF v_supplier IS NULL THEN RAISE EXCEPTION 'Supplier profile required' USING ERRCODE='42501'; END IF;
  ELSIF v_role IS DISTINCT FROM 'admin' THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE='42501'; END IF;
  v_day := coalesce(p_day, v_today);
  IF v_day < v_today - (p_days-1) OR v_day > v_today THEN RAISE EXCEPTION 'Day outside selected period' USING ERRCODE='22023'; END IF;
  v_start := (v_today-(p_days-1))::timestamp AT TIME ZONE 'Europe/Bucharest';
  v_end := (v_today+1)::timestamp AT TIME ZONE 'Europe/Bucharest';
  v_day_start := v_day::timestamp AT TIME ZONE 'Europe/Bucharest';
  v_day_end := (v_day+1)::timestamp AT TIME ZONE 'Europe/Bucharest';

  IF v_role='admin' AND p_environment='production' THEN
    SELECT count(*),count(*) FILTER (WHERE status='completed') INTO v_projects_created,v_projects_completed
    FROM public.gym_projects WHERE created_at>=v_start AND created_at<v_end;
  END IF;

  WITH all_events AS (
    SELECT t.event_id,t.path,'view'::text kind,coalesce(g.source,'unknown') source,
      t.session_id::text session_hash,g.session_hash journey_key,CASE WHEN t.product_id IS NOT NULL THEN 'product' WHEN t.supplier_id IS NOT NULL THEN 'supplier' ELSE 'page' END scope,
      t.supplier_id,t.product_id,t.viewed_at occurred_at,t.environment
    FROM public.traffic_views t LEFT JOIN public.gym_traffic_events g ON g.environment=t.environment AND g.event_id=t.event_id AND g.kind='view'
    UNION ALL
    SELECT event_id,path,kind,source,session_hash,session_hash AS journey_key,scope,supplier_id,product_id,occurred_at,environment FROM public.gym_traffic_events WHERE kind<>'view'
  ), filtered AS MATERIALIZED (
    SELECT * FROM all_events WHERE environment=p_environment AND occurred_at >= v_start AND occurred_at < v_end
      AND (v_role='admin' OR supplier_id=v_supplier)
  ), visits AS MATERIALIZED (SELECT * FROM filtered WHERE kind='view'),
  -- Keep unlinked historical page views in totals. Only match events with a common session hash.
  product_steps AS (
    SELECT journey_key,supplier_id,product_id,min(occurred_at) first_seen
    FROM visits WHERE product_id IS NOT NULL AND journey_key IS NOT NULL
    GROUP BY journey_key,supplier_id,product_id
  ), matched AS (
    SELECT c.journey_key,c.event_id,c.kind FROM filtered c
    WHERE c.kind <> 'view' AND c.supplier_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM product_steps p WHERE p.journey_key=c.journey_key
        AND p.supplier_id=c.supplier_id AND (c.product_id IS NULL OR p.product_id=c.product_id)
        AND p.first_seen <= c.occurred_at
    )
  ), journey_sessions AS (
    SELECT session_hash,(array_agg(journey_key ORDER BY occurred_at DESC) FILTER (WHERE journey_key IS NOT NULL))[1] journey_key,
      (array_agg(source ORDER BY occurred_at,event_id))[1] AS entry_source,
      bool_or(product_id IS NOT NULL) AS saw_product,
      bool_or(path='/products') AS saw_catalog,
      bool_or(scope='supplier') AS saw_supplier
    FROM visits GROUP BY session_hash
  ), outcomes AS (
    SELECT journey_key,bool_or(kind <> 'enquiry') AS clicked,
      count(*) FILTER (WHERE kind='enquiry') AS enquiries
    FROM matched GROUP BY journey_key
  ), journey AS (
    SELECT entry_source, count(*) AS sessions, count(*) FILTER (WHERE saw_catalog) AS catalog,
      count(*) FILTER (WHERE saw_supplier) AS profiles, count(*) FILTER (WHERE saw_product) AS products,
      count(*) FILTER (WHERE saw_product AND (clicked OR enquiries>0)) AS contacts,
      count(*) FILTER (WHERE saw_product AND clicked) AS clicks,
      count(*) FILTER (WHERE saw_product AND enquiries>0) AS requests,
      coalesce(sum(enquiries) FILTER (WHERE saw_product),0) AS saved
    FROM journey_sessions LEFT JOIN outcomes USING(journey_key)
    GROUP BY GROUPING SETS ((entry_source),())
  ),
  daily AS (
    SELECT (occurred_at AT TIME ZONE 'Europe/Bucharest')::date AS day, count(*) views, count(DISTINCT session_hash) sessions
    FROM visits GROUP BY 1
  ), calendar AS (SELECT v_today-n AS day FROM generate_series(0,p_days-1) n),
  hourly AS (
    SELECT extract(hour FROM occurred_at AT TIME ZONE 'Europe/Bucharest')::int AS hour, count(*) views
    FROM visits WHERE occurred_at>=v_day_start AND occurred_at<v_day_end GROUP BY 1
  ), sources AS (
    SELECT source, count(*) FILTER (WHERE kind='view') views,
      count(DISTINCT session_hash) FILTER (WHERE kind='view') sessions,
      count(*) FILTER (WHERE kind='phone') phone, count(*) FILTER (WHERE kind='whatsapp') whatsapp
    FROM filtered GROUP BY source
  ),
  pages AS (SELECT path,count(*) views FROM visits GROUP BY path ORDER BY views DESC,path LIMIT 10),
  recent AS (SELECT path,kind,source,occurred_at FROM filtered ORDER BY occurred_at DESC,event_id DESC LIMIT 20)
  SELECT jsonb_build_object(
    'journey',(SELECT to_jsonb(j)-'entry_source' FROM journey j WHERE entry_source IS NULL),
    'journey_sources',coalesce((SELECT jsonb_agg(to_jsonb(j) ORDER BY contacts DESC,sessions DESC,entry_source)
      FROM journey j WHERE entry_source IS NOT NULL),'[]'::jsonb),
    'environment',p_environment,'days',p_days,'day',v_day,'timezone','Europe/Bucharest',
    'since', CASE WHEN v_role='admin' THEN (SELECT min(viewed_at) FROM public.traffic_views WHERE environment=p_environment)
      ELSE (SELECT min(viewed_at) FROM public.traffic_views WHERE environment=p_environment AND supplier_id=v_supplier) END,
    'totals',(SELECT jsonb_build_object('views',count(*),'sessions',count(DISTINCT session_hash),
      'profile_views',count(*) FILTER (WHERE scope='supplier'),'product_views',count(*) FILTER (WHERE scope='product')) FROM visits),
    'actions',(SELECT jsonb_build_object('phone',count(*) FILTER (WHERE kind='phone'),'whatsapp',count(*) FILTER (WHERE kind='whatsapp')) FROM filtered),
    'business',jsonb_build_object(
      'projects_created',v_projects_created,
      'projects_completed',v_projects_completed,
      'requests',CASE WHEN p_environment='production' THEN (SELECT count(*) FROM public.contact_requests WHERE created_at>=v_start AND created_at<v_end AND (v_role='admin' OR supplier_id=v_supplier)) ELSE NULL END,
      'messages',CASE WHEN v_role='admin' AND p_environment='production' THEN (SELECT count(*) FROM public.contact_messages WHERE created_at>=v_start AND created_at<v_end) ELSE NULL END),
    'daily',(SELECT jsonb_agg(jsonb_build_object('day',c.day,'views',coalesce(d.views,0),'sessions',coalesce(d.sessions,0)) ORDER BY c.day) FROM calendar c LEFT JOIN daily d USING(day)),
    'hourly',(SELECT jsonb_agg(jsonb_build_object('hour',h,'views',coalesce(v.views,0)) ORDER BY h) FROM generate_series(0,23) h LEFT JOIN hourly v ON v.hour=h),
    'sources',coalesce((SELECT jsonb_agg(to_jsonb(sources) ORDER BY views DESC,source) FROM sources),'[]'::jsonb),
    'pages',coalesce((SELECT jsonb_agg(to_jsonb(pages) ORDER BY views DESC,path) FROM pages),'[]'::jsonb),
    'recent',coalesce((SELECT jsonb_agg(to_jsonb(recent) ORDER BY occurred_at DESC) FROM recent),'[]'::jsonb)
  ) INTO v_result;
  RETURN v_result;
END;
$$;

NOTIFY pgrst, 'reload schema';

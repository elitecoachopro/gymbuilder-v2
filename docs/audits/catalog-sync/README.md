# Sincronizarea catalogului

Verificarea fără scriere se rulează cu `node --experimental-strip-types scripts/check-catalog.mjs`. Folosește cele cinci fișiere din data. Raportul rezultate.csv consemnează proba din 20 decembrie 2026.

Pentru producție aplică migrarea 20261220000100_catalog_sync.sql înainte de publicarea codului, apoi configurează CRON_SECRET ca secret de server în Vercel. Ruta GET /api/cron/catalog acceptă doar Bearer CRON_SECRET. Programarea din vercel.json este zilnică la 04:00 UTC. Fără secret ruta refuză accesul. Pentru oprire dezactivează programarea.

Se verifică până la 200 de produse editoriale pe rulare, începând cu cele neverificate și apoi cele mai vechi. Produsele verificate în ultimele 20 de ore sunt sărite. Urmărește în loguri Catalog sync, în special pending și failed. După 48 de ore fără confirmare, interfața solicită reconfirmarea stocului. Pentru lista de verificat manual rulează în baza de date cu acces administrativ

```sql
select p.name, p.source_url, p.source_state, p.source_checked_at
from public.products p join public.supplier_profiles s on s.id=p.supplier_id
where s.user_id is null and s.status='approved' and p.source_url is not null
and p.status in ('active','featured')
and (p.source_state is distinct from 'verified' or p.source_stock is null
or p.source_checked_at < now() - interval '48 hours')
order by p.source_checked_at nulls first;
```

Ofertele fără un preț sigur, cu diferențe de peste 30% sau monedă schimbată necesită verificare. Se păstrează ultimul preț cunoscut. Pentru adresele mutate se acceptă doar redirecționări permanente pe aceeași origine HTTPS, cu produs recunoscut. Paginile 404 și 410 nu dezactivează produsul. Pentru furnizorii cu cont propriu, sursa rămâne administrarea directă a produselor.

'use client';

import { useId } from 'react';
import { useClientLocale } from '@/i18n/client';
import type { TrafficSource } from '@/lib/traffic-attribution';
import type { DetailedTrafficReport } from '@/lib/analytics';

export default function TrafficReportDetails({ report, audience }: { report: DetailedTrafficReport; audience: 'admin' | 'supplier' }) {
  const locale = useClientLocale() === 'en' ? 'en-GB' : 'ro-RO';
  const en = locale === 'en-GB';
  const copy = (ro: string, english: string) => en ? english : ro;
  const number = (n: number) => n.toLocaleString(locale);
  const date = (s: string) => new Date(s).toLocaleDateString(locale, { timeZone: 'Europe/Bucharest', day: '2-digit', month: '2-digit' });
  const sourceNames: Record<TrafficSource, string> = { direct: copy('Direct / sursă indisponibilă', 'Direct / unavailable source'), facebook: 'Facebook', instagram: 'Instagram', google: 'Google', bing: 'Bing', email: 'Email', tiktok: 'TikTok', linkedin: 'LinkedIn', campaign: copy('Alte campanii', 'Other campaigns'), referral: copy('Alte site-uri', 'Other websites'), unknown: copy('Necunoscută', 'Unknown') };
  const sources = [...report.sources];
  for (const source of ['facebook', 'instagram', 'tiktok', 'google'] as const) {
    if (!sources.some(row => row.source === source)) sources.push({ source, views: 0, sessions: 0, phone: 0, whatsapp: 0 });
  }
  const kindNames = { view: copy('Accesare', 'Page access'), phone: copy('Telefon', 'Phone'), whatsapp: 'WhatsApp',
    email: 'Email', website: copy('Site furnizor', 'Supplier website'), enquiry: copy('Cerere salvată', 'Saved enquiry') };
  const journey = report.journey;
  const rate = (a: number, b: number) => b ? (a/b).toLocaleString(locale, { style:'percent', maximumFractionDigits:1 }) : '—';
  const metrics: [string, number | null][] = [
    [copy('Apăsări telefon', 'Phone clicks'), report.actions.phone], ['WhatsApp', report.actions.whatsapp],
    [copy('Total cereri primite', 'All enquiries received'), report.business.requests],
    ...(audience === 'admin' ? [
      [copy('Proiecte create', 'Projects created'), report.business.projects_created],
      [copy('Finalizate dintre acestea', 'Completed among these'), report.business.projects_completed],
      [copy('Mesaje generale', 'General messages'), report.business.messages],
    ] as [string, number | null][] : []),
  ];
  return <div className="space-y-5 mb-5">
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
      {metrics.map(([label, value]) => <div key={label} className="min-w-0 rounded-xl border border-anthracite-700 p-3"><p className="text-xs leading-relaxed text-anthracite-300">{label}</p><p className="mt-2 text-xl font-bold tabular-nums">{value === null ? '—' : number(value)}</p></div>)}
    </div>
    <p className="text-xs leading-relaxed text-anthracite-300">{copy('Cererile și proiectele sunt înregistrări confirmate în aplicație, independente de acordul pentru analiza traficului. O apăsare nu confirmă efectuarea unui apel sau trimiterea unui mesaj WhatsApp.', 'Enquiries and projects are confirmed application records, independent of traffic analytics consent. A click does not confirm a completed call or WhatsApp message.')}</p>
    {journey && <section className="space-y-4 rounded-xl border border-anthracite-700 p-4">
      <h3 className="font-semibold">{copy('Traseul clientului', 'Customer journey')}</h3>
      {journey.sessions === 0 ? (
        <p className="text-sm text-anthracite-300">{copy(
          'Nu s-au înregistrat sesiuni în această perioadă. Alege o perioadă mai lungă.',
          'No sessions recorded for this period. Select a longer period.'
        )}</p>
      ) : <>
      <ol className="space-y-3">
        {([
          [audience === 'admin' ? copy('Sesiuni pe site', 'Site sessions') : copy('Sesiuni pe profil sau produse', 'Profile or product sessions'), journey.sessions],
          [copy('Au vizualizat un aparat', 'Viewed equipment'), journey.products],
          [copy('Au apăsat un link de contact sau au trimis o cerere', 'Clicked a contact link or sent an enquiry'), journey.contacts],
        ] as [string,number][]).map(([label,count],index) => <li key={label}>
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-sm">
            <span className="min-w-0 flex-1 basis-32">{index+1}. {label}</span>
            <strong className="shrink-0">{number(count)} · {rate(count,journey.sessions)}</strong>
          </div>
          <div aria-hidden="true" className="mt-1 h-2 overflow-hidden rounded-full bg-anthracite-700">
            <div className="h-full bg-gold-400" style={{width: journey.sessions ? count/journey.sessions*100+'%' : '0%'}} />
          </div>
        </li>)}
      </ol>
      <div className="grid gap-3 text-sm sm:grid-cols-2">
        <p>{copy('De la aparat la contact', 'Product to contact')} · <strong>{rate(journey.contacts,journey.products)}</strong></p>
        <p>{copy('Fără contact ulterior înregistrat', 'No subsequent contact recorded')} · {number(journey.products-journey.contacts)}</p>
        <p>{copy('Sesiuni cu apăsări', 'Sessions with clicks')} · {number(journey.clicks)}</p>
        <p>{copy('Sesiuni cu cerere atribuită', 'Sessions with an attributed enquiry')} · {number(journey.requests)}</p>
        {audience === 'admin' && <p>{copy('Sesiuni în catalog','Catalog sessions')} · {number(journey.catalog)}</p>}
        <p>{copy('Sesiuni pe profiluri','Profile sessions')} · {number(journey.profiles)}</p>
      </div>
      </>}
      <div className="rounded-lg bg-anthracite-800 p-3 text-sm">
        <p className="font-semibold">{copy('Cereri atribuite traseului', 'Enquiries attributed to the journey')} · {number(journey.saved)}
          {report.business.requests !== null && <> {copy('din', 'of')} {number(report.business.requests)}</>}
        </p>
        <p className="mt-1 text-xs leading-relaxed text-anthracite-300">{copy(
          'Totalul include toate cererile primite. Atribuim o cerere doar dacă am înregistrat mai întâi vizualizarea aparatului în aceeași sesiune. Cererile mai vechi sau fără acord pentru analiză pot rămâne neatribuite.',
          'The total includes all enquiries. Attribution requires an earlier product view in the same session. Older enquiries and those without analytics consent may remain unattributed.'
        )}</p>
      </div>
      {journey.sessions > 0 && <p className="text-xs leading-relaxed text-anthracite-300">{copy(
        'Procentele etapelor se raportează la toate sesiunile. Contactul include telefonul, WhatsApp, emailul, site-ul sau o cerere pentru același aparat ori furnizor. O apăsare nu confirmă o conversație.',
        'Stage percentages use all sessions. Contact includes phone, WhatsApp, email, website or an enquiry for the same item or supplier. Clicks do not confirm a conversation.'
      )}</p>}
    </section>}
    {report.daily.length > 1 && <TrafficLine title={copy('Evoluția accesărilor', 'Page access trend')} values={report.daily.map(d => ({ label: date(d.day), value: d.views }))} />}
    <div className="rounded-xl border border-anthracite-700 p-3 sm:p-4">
      <h3 className="mb-3 text-sm font-semibold">{copy('Activitate pe ore · București', 'Hourly activity · Bucharest')} · {date(report.day)}</h3>
      <TrafficLine title={copy('Accesări pe oră', 'Accesses per hour')} values={report.hourly.map(h => ({ label: `${String(h.hour).padStart(2, '0')}:00`, value: h.views }))} />
      <details><summary className="cursor-pointer py-3 text-sm text-gold-400">{copy('Vezi toate orele', 'View every hour')}</summary><ul className="grid grid-cols-2 gap-x-5 gap-y-2 text-sm sm:grid-cols-4">{report.hourly.map(h => <li key={h.hour} className="flex justify-between gap-2"><span className="text-anthracite-300">{String(h.hour).padStart(2, '0')}:00</span><strong>{number(h.views)}</strong></li>)}</ul></details>
    </div>
    <div className="grid min-w-0 gap-5 lg:grid-cols-2">
      <section className="min-w-0 rounded-xl border border-anthracite-700 p-3 sm:p-4">
        <h3 className="mb-3 text-sm font-semibold">{copy('De unde vin accesările', 'Traffic sources')}</h3>
        <p className="mb-4 text-xs text-anthracite-300">{copy(
          'Sursa se păstrează la navigare. Accesările fără sursă identificabilă apar la Direct. Telefon și WhatsApp indică apăsări.',
          'The source is retained during navigation. Unattributed visits appear under Direct. Phone and WhatsApp count clicks.'
        )}</p>
        <ul className="space-y-4">{sources.map(s => (
          <li key={s.source}>
            <div className="flex flex-wrap justify-between gap-1 text-sm">
              <strong>{sourceNames[s.source] || sourceNames.unknown}</strong>
              <span>{copy('Accesări', 'Views')} · {number(s.views)}</span>
            </div>
            <div aria-hidden="true" className="my-1.5 h-1.5 overflow-hidden rounded-full bg-anthracite-700">
              <div className="h-full bg-gold-400" style={{ width: `${report.totals.views ? s.views / report.totals.views * 100 : 0}%` }} />
            </div>
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-anthracite-300">
              <span>{copy('Sesiuni', 'Sessions')} · {number(s.sessions)}</span>
              <span>{kindNames.phone} · {number(s.phone ?? 0)}</span>
              <span>WhatsApp · {number(s.whatsapp ?? 0)}</span>
            </div>
            {report.journey_sources?.filter(j => j.entry_source === s.source).map(j =>
              <p key={j.entry_source} className="mt-1 text-xs text-anthracite-200">
                {copy('Sesiuni cu aparat vizualizat', 'Product sessions')} · {number(j.products)} → {copy('cu contact', 'with contact')} · {number(j.contacts)} · {copy('Cereri atribuite','Attributed enquiries')} · {number(j.saved)}
              </p>)}
          </li>
        ))}</ul>
      </section>
      <section className="min-w-0 rounded-xl border border-anthracite-700 p-3 sm:p-4">
        <h3 className="mb-3 text-sm font-semibold">{copy('Ultimele 20 de evenimente din perioadă', 'Latest 20 events in the period')}</h3>
        {report.recent.length === 0 && <p className="text-sm text-anthracite-300">{copy('Încă nu există evenimente.', 'No events yet.')}</p>}
        <ol className="max-h-80 space-y-3 overflow-y-auto">{report.recent.map((r, i) => <li key={`${r.occurred_at}-${i}`} className="border-b border-anthracite-800 pb-2 text-xs leading-relaxed"><div className="flex flex-wrap justify-between gap-2"><strong>{kindNames[r.kind]}</strong><time dateTime={r.occurred_at} className="text-anthracite-300">{new Date(r.occurred_at).toLocaleString(locale, { timeZone: 'Europe/Bucharest', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZoneName: 'shortOffset' })}</time></div><p className="break-all text-anthracite-300">{r.path}</p><p className="text-anthracite-400">{sourceNames[r.source] || sourceNames.unknown}</p></li>)}</ol>
      </section>
    </div>
  </div>;
}

function TrafficLine({ title, values }: { title: string; values: { label: string; value: number }[] }) {
  const id = useId();
  const maximum = Math.max(1, ...values.map(v => v.value));
  const points = values.map((v, i) => ({ x: 30 + (values.length > 1 ? i / (values.length - 1) * 540 : 270), y: 130 - v.value / maximum * 105 }));
  return <figure className="min-w-0">
    <figcaption id={id} className="mb-2 flex items-center justify-between gap-3 text-sm font-semibold"><span>{title}</span><span aria-hidden="true" className="text-xs font-normal text-anthracite-300">0–{maximum}</span></figcaption>
    <svg role="img" aria-labelledby={id} viewBox="0 0 600 145" className="block w-full text-gold-400">
      <title>{title}</title><desc>{values.map(v => `${v.label}: ${v.value}`).join('; ')}</desc>
      <path d="M30 25V130H570" fill="none" stroke="currentColor" opacity="0.3" />
      <polyline points={points.map(p => `${p.x},${p.y}`).join(' ')} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      {values.map((v, i) => <circle key={v.label} cx={points[i].x} cy={points[i].y} r="3" fill="currentColor"><title>{`${v.label}: ${v.value}`}</title></circle>)}
    </svg>
    <div aria-hidden="true" className="flex justify-between gap-2 text-xs text-anthracite-300">{[0, Math.floor((values.length - 1) / 2), values.length - 1].filter((n,i,a) => a.indexOf(n) === i).map(n => <span key={n}>{values[n].label}</span>)}</div>
  </figure>;
}

// src/components/sell/ListingWizard.tsx
// The seller's form in four short steps: Watch, Photos, Price and place, Agree. Made for a phone. It saves a draft at every step,
// remembers what you typed on this device, and tells you exactly what is missing. For a LIVE listing only the first three steps show
// and the end button sends the changes for approval.

'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { createBrowserSupabaseClient } from '@/lib/supabase'
import { uploadSellerPhoto } from '@/lib/seller-photo-upload'
import {
  CONDITIONS, GOVERNORATES, OWNER_OPTIONS, SCRATCH_OPTIONS, BATTERY_OPTIONS, PROBLEM_OPTIONS, NEGOTIABLE_OPTIONS, INCLUDED_OPTIONS, MIN_PHOTOS, PHOTO_GUIDE, TERMS_AR, TERMS_EN, TERMS_VERSION, cleanListingInput, missingPhotos, payoutRange, suggestListPrice, MAX_PHOTOS,
  type RawListingInput,
} from '@/lib/seller-listings'
import { removePhotoAction, saveDraftAction, submitEditAction, submitListingAction } from '@/app/sell/actions'

export type PhotoView = { id: string; kind: string; url: string | null; pending: boolean; removing?: boolean }
type Props = {
  listingId: string | null
  initial: RawListingInput
  photos: PhotoView[]
  live: boolean
  /** under review: changes are simply saved, nothing is sent again */
  submitted?: boolean
  reviewNote: string | null
  defaults: { name: string; phone: string }
}

const STEPS = ['Watch', 'History', 'Photos', 'Price', 'Agree'] as const
const input = 'w-full bg-zinc-800 border border-zinc-700 rounded-xl px-4 py-3 text-white text-base focus:outline-none focus:border-red-500'
const label = 'block text-sm font-semibold text-zinc-200 mb-1'
const hint = 'text-xs text-zinc-500 mt-1'
const egp = (n: number) => `${n.toLocaleString('en-US')} EGP`

const OPTIONS_OWNER = OWNER_OPTIONS as readonly (readonly [string, string])[]
const OPTIONS_SCRATCH = SCRATCH_OPTIONS as readonly (readonly [string, string])[]
const OPTIONS_BATTERY = BATTERY_OPTIONS as readonly (readonly [string, string])[]
const OPTIONS_PROBLEM = PROBLEM_OPTIONS as readonly (readonly [string, string])[]
const OPTIONS_NEGOTIABLE = NEGOTIABLE_OPTIONS as readonly (readonly [string, string])[]

/** One question with big tap-friendly radio choices. */
function Choice({ title, name, options, value, onChange, error }: { title: string; name: string; options: readonly (readonly [string, string])[]; value: string; onChange: (v: string) => void; error: React.ReactNode }) {
  return (
    <fieldset>
      <legend className={label}>{title}</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {options.map(([k, t]) => (
          <label key={k} className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2.5 text-sm ${value === k ? 'border-red-500 bg-red-950/30 text-white' : 'border-zinc-800 bg-zinc-950/50 text-zinc-300'}`}>
            <input type="radio" name={name} checked={value === k} onChange={() => onChange(k)} /> {t}
          </label>
        ))}
      </div>
      {error}
    </fieldset>
  )
}

export default function ListingWizard({ listingId, initial, photos: initialPhotos, live, submitted = false, reviewNote, defaults }: Props) {
  const [id, setId] = useState<string | null>(listingId)
  const [step, setStep] = useState(0)
  const [form, setForm] = useState<RawListingInput>({ ...initial, contactName: initial.contactName || defaults.name, contactPhone: initial.contactPhone || defaults.phone })
  const [photos, setPhotos] = useState<PhotoView[]>(initialPhotos)
  const [busy, setBusy] = useState<string | null>(null)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [showErrors, setShowErrors] = useState(false)
  const [terms, setTerms] = useState(false)
  const [privacy, setPrivacy] = useState(false)
  const [hp, setHp] = useState('') // hidden bot trap
  const [finished, setFinished] = useState(false)
  const storageKey = `pg_sell_${listingId ?? 'new'}`
  const restored = useRef(false)

  // remember the text on this device (a phone can lose the page while you take photos)
  useEffect(() => {
    if (restored.current) return
    restored.current = true
    try {
      const saved = localStorage.getItem(storageKey)
      if (saved && !initial.brand && !initial.model) setForm((f) => ({ ...f, ...JSON.parse(saved) }))
    } catch { /* ignore */ }
  }, [storageKey, initial.brand, initial.model])
  useEffect(() => { try { localStorage.setItem(storageKey, JSON.stringify(form)) } catch { /* ignore */ } }, [form, storageKey])

  const { value, errors } = useMemo(() => cleanListingInput(form), [form])
  const missing = useMemo(() => missingPhotos(photos.filter((p) => !p.removing).map((p) => ({ kind: p.kind })), value.details), [photos, value.details])
  const set = (k: keyof RawListingInput, v: unknown) => setForm((f) => ({ ...f, [k]: v }))
  const d = (form.details && typeof form.details === 'object' ? form.details : {}) as Record<string, unknown>
  const setD = (k: string, v: unknown) => setForm((f) => ({ ...f, details: { ...((f.details && typeof f.details === 'object' ? f.details : {}) as object), [k]: v } }))
  const included = Array.isArray(d.included) ? (d.included as string[]) : []
  const toggleIncluded = (k: string) => setD('included', included.includes(k) ? included.filter((x) => x !== k) : [...included, k])
  const err = (k: string) => (showErrors && errors[k] ? <p className="text-xs text-red-400 mt-1">{errors[k]}</p> : null)
  const price = value.askingNetEgp ? suggestListPrice(value.askingNetEgp) : 0
  const range = price ? payoutRange(price) : null

  const stepFields: Record<number, string[]> = {
    0: ['brand', 'model', 'serialNumber', 'condition', 'details.includedOther'],
    1: ['details.owner', 'details.boughtOn', 'details.usedMonths', 'details.receipt', 'details.warranty', 'details.warrantyUntil', 'details.scratches', 'details.scratchNotes', 'details.batteryHealth', 'details.problems', 'details.problemsText', 'description'],
    3: ['city', 'region', 'askingNetEgp', 'details.negotiable', 'contactName', 'contactPhone'],
  }
  const stepOk = (n: number) => !(stepFields[n] ?? []).some((k) => errors[k])

  async function save(): Promise<string | null> {
    const r = await saveDraftAction(id, form, hp)
    if (!r.ok) { setMessage({ ok: false, text: r.message }); return null }
    if (r.id && r.id !== id) { setId(r.id); try { window.history.replaceState(null, '', `/sell/${r.id}`) } catch { /* ignore */ } }
    return r.id ?? id
  }

  async function next() {
    setMessage(null)
    if (!stepOk(step)) { setShowErrors(true); setMessage({ ok: false, text: 'Please fix the points in red first.' }); return }
    if (step === 2 && missing.length) { setMessage({ ok: false, text: `Photos still needed: ${missing.join('; ')}.` }); return }
    setBusy('save')
    if (live) { setBusy(null); setStep((s) => s + 1); return }
    const saved = await save()
    setBusy(null)
    if (saved) setStep((s) => Math.min(s + 1, STEPS.length - 1))
  }

  async function addPhotos(kind: string, files: FileList | null) {
    if (!files?.length) return
    setMessage(null)
    let listing = id
    if (!listing) { setBusy('save'); listing = await save(); setBusy(null); if (!listing) return }
    const storage = createBrowserSupabaseClient().storage as unknown as Parameters<typeof uploadSellerPhoto>[0]
    for (const file of Array.from(files)) {
      if (photos.length >= MAX_PHOTOS) { setMessage({ ok: false, text: `At most ${MAX_PHOTOS} photos.` }); break }
      setBusy(`photo-${kind}`)
      const r = await uploadSellerPhoto(storage, listing, kind, file)
      if (r.ok) setPhotos((p) => [...p, { id: r.id, kind, url: r.preview, pending: live }])
      else setMessage({ ok: false, text: r.error })
    }
    setBusy(null)
  }

  async function removePhoto(p: PhotoView) {
    setBusy(`rm-${p.id}`)
    const r = await removePhotoAction(p.id)
    setBusy(null)
    if (!r.ok) { setMessage({ ok: false, text: r.message }); return }
    if (live && !p.pending) setPhotos((all) => all.map((x) => (x.id === p.id ? { ...x, removing: true } : x)))
    else setPhotos((all) => all.filter((x) => x.id !== p.id))
  }

  async function finish() {
    setMessage(null)
    if (Object.keys(errors).length) { setShowErrors(true); setMessage({ ok: false, text: 'Please fix the points in red first.' }); return }
    if (missing.length) { setMessage({ ok: false, text: `Photos still needed: ${missing.join('; ')}.` }); return }
    if (!live && !submitted && (!terms || !privacy)) { setMessage({ ok: false, text: 'Please accept the terms and the privacy notice.' }); return }
    setBusy('finish')
    let r
    if (live) r = await submitEditAction(id!, form)
    else if (submitted) { const saved = await save(); r = saved ? { ok: true, message: 'Saved. We will review the latest version.' } : { ok: false, message: 'Could not save your changes.' } }
    else { const saved = await save(); r = saved ? await submitListingAction(saved, { terms, privacy }) : { ok: false, message: 'Could not save your listing.' } }
    setBusy(null)
    setMessage({ ok: r.ok, text: r.message })
    if (r.ok) { setFinished(true); try { localStorage.removeItem(storageKey) } catch { /* ignore */ } }
  }

  if (finished) {
    return (
      <div className="rounded-2xl border border-green-700/40 bg-green-950/30 p-8 text-center">
        <p className="text-4xl">✅</p>
        <h2 className="mt-3 text-2xl font-black text-white">{live ? 'Changes sent for approval' : submitted ? 'Changes saved' : 'Your listing is with us'}</h2>
        <p className="mt-2 text-zinc-300">{message?.text}</p>
        <Link href="/account/watches" className="mt-6 inline-block rounded-xl bg-red-600 px-6 py-3 font-bold text-white hover:bg-red-700">See my watches</Link>
      </div>
    )
  }

  const lastStep = live || submitted ? 3 : 4
  return (
    <div className="space-y-6">
      {/* progress */}
      <ol className="flex gap-2" aria-label="Steps">
        {STEPS.slice(0, lastStep + 1).map((s, i) => (
          <li key={s} className="flex-1">
            <button type="button" onClick={() => i < step && setStep(i)} className={`w-full rounded-full px-2 py-2 text-xs font-bold ${i === step ? 'bg-red-600 text-white' : i < step ? 'bg-zinc-700 text-white' : 'bg-zinc-900 text-zinc-500'}`}>
              {i + 1}. {s}
            </button>
          </li>
        ))}
      </ol>

      {reviewNote && !live && (
        <div className="rounded-xl border border-amber-600/40 bg-amber-950/30 p-4 text-sm text-amber-200">
          <p className="font-bold">Changes we asked for:</p>
          <p className="mt-1 whitespace-pre-line">{reviewNote}</p>
        </div>
      )}
      {live && <div className="rounded-xl border border-sky-700/40 bg-sky-950/30 p-4 text-sm text-sky-200">Your watch is live. Changes you make here are sent to us first, and the website keeps showing the current version until we approve them.</div>}

      {/* 1. Watch */}
      {step === 0 && (
        <section className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900 p-5">
          <h2 className="text-xl font-black text-white">Tell us about the watch</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div><label className={label} htmlFor="brand">Brand</label><input id="brand" className={input} value={String(form.brand ?? '')} onChange={(e) => set('brand', e.target.value)} placeholder="Garmin, Polar, Coros…" />{err('brand')}</div>
            <div><label className={label} htmlFor="model">Model</label><input id="model" className={input} value={String(form.model ?? '')} onChange={(e) => set('model', e.target.value)} placeholder="Forerunner 965" />{err('model')}</div>
            <div><label className={label} htmlFor="ref">Reference / part number <span className="text-zinc-500">(optional)</span></label><input id="ref" className={input} value={String(form.referenceNo ?? '')} onChange={(e) => set('referenceNo', e.target.value)} /></div>
            <div><label className={label} htmlFor="serial">Serial number</label><input id="serial" className={input} value={String(form.serialNumber ?? '')} onChange={(e) => set('serialNumber', e.target.value)} />{err('serialNumber')}<p className={hint}>Used only to check the watch. It is never shown on the website.</p></div>
            <div><label className={label} htmlFor="cond">Condition</label>
              <select id="cond" className={input} value={String(form.condition ?? '')} onChange={(e) => set('condition', e.target.value)}><option value="">Choose…</option>{CONDITIONS.map((c) => <option key={c}>{c}</option>)}</select>{err('condition')}</div>
          </div>
          <fieldset>
            <legend className={label}>What is included in the sale? <span className="text-zinc-500">(the watch itself is always included)</span></legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {INCLUDED_OPTIONS.map(([k, t]) => (
                <label key={k} className="flex items-center gap-2 rounded-lg bg-zinc-950/50 px-3 py-2 text-sm text-zinc-200"><input type="checkbox" checked={included.includes(k)} onChange={() => toggleIncluded(k)} /> {t}</label>
              ))}
            </div>
            {included.includes('other') && <input className={`${input} mt-2`} value={String(d.includedOther ?? '')} onChange={(e) => setD('includedOther', e.target.value)} placeholder="Which other accessories?" />}
            {err('details.includedOther')}
          </fieldset>
        </section>
      )}

      {/* 2. History and condition */}
      {step === 1 && (
        <section className="space-y-6 rounded-2xl border border-zinc-800 bg-zinc-900 p-5">
          <h2 className="text-xl font-black text-white">History and condition</h2>
          <p className="text-sm text-zinc-400">Short honest answers help buyers trust your watch and help us approve it quickly.</p>

          <Choice title="Are you the first owner?" name="owner" options={OPTIONS_OWNER} value={String(d.owner ?? '')} onChange={(v) => setD('owner', v)} error={err('details.owner')} />
          <div className="grid gap-4 sm:grid-cols-2">
            <div><label className={label} htmlFor="bought">When did you buy it?</label><input id="bought" type="month" className={input} value={String(d.boughtOn ?? '')} onChange={(e) => setD('boughtOn', e.target.value)} />{err('details.boughtOn')}</div>
            <div><label className={label} htmlFor="used">How many months have you used it?</label><input id="used" inputMode="numeric" className={input} value={String(d.usedMonths ?? '')} onChange={(e) => setD('usedMonths', e.target.value)} placeholder="12" />{err('details.usedMonths')}</div>
          </div>
          <Choice title="Do you have the purchase receipt?" name="receipt" options={[['yes', 'Yes'], ['no', 'No']]} value={String(d.receipt ?? '')} onChange={(v) => setD('receipt', v)} error={err('details.receipt')} />
          <div>
            <Choice title="Is it still under warranty?" name="warranty" options={[['yes', 'Yes'], ['no', 'No'], ['unknown', 'Not sure']]} value={String(d.warranty ?? '')} onChange={(v) => setD('warranty', v)} error={err('details.warranty')} />
            {d.warranty === 'yes' && <div className="mt-2"><label className={label} htmlFor="wuntil">Warranty lasts until</label><input id="wuntil" type="month" className={input} value={String(d.warrantyUntil ?? '')} onChange={(e) => setD('warrantyUntil', e.target.value)} />{err('details.warrantyUntil')}</div>}
          </div>

          <div>
            <Choice title="Scratches and marks" name="scratches" options={OPTIONS_SCRATCH} value={String(d.scratches ?? '')} onChange={(v) => setD('scratches', v)} error={err('details.scratches')} />
            {(d.scratches === 'light' || d.scratches === 'visible' || d.scratches === 'deep') && (
              <div className="mt-2"><input className={input} value={String(d.scratchNotes ?? '')} onChange={(e) => setD('scratchNotes', e.target.value)} placeholder="Where? (screen, bezel, back, strap)" />{err('details.scratchNotes')}<p className={hint}>You will add a close-up photo of them in the next step.</p></div>
            )}
          </div>

          <div className="space-y-3">
            <p className={label}>Battery</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <div><label className={label} htmlFor="bgps">Hours with GPS on <span className="text-zinc-500">(optional)</span></label><input id="bgps" inputMode="decimal" className={input} value={String(d.batteryGpsHours ?? '')} onChange={(e) => setD('batteryGpsHours', e.target.value)} placeholder="25" /></div>
              <div><label className={label} htmlFor="bdays">Days in normal use, no GPS <span className="text-zinc-500">(optional)</span></label><input id="bdays" inputMode="decimal" className={input} value={String(d.batteryDays ?? '')} onChange={(e) => setD('batteryDays', e.target.value)} placeholder="8" /></div>
            </div>
            <Choice title="Battery health" name="battery" options={OPTIONS_BATTERY} value={String(d.batteryHealth ?? '')} onChange={(v) => setD('batteryHealth', v)} error={err('details.batteryHealth')} />
          </div>

          <div>
            <Choice title="Any problems?" name="problems" options={OPTIONS_PROBLEM} value={String(d.problems ?? '')} onChange={(v) => setD('problems', v)} error={err('details.problems')} />
            {(d.problems === 'minor' || d.problems === 'major') && <div className="mt-2"><input className={input} value={String(d.problemsText ?? '')} onChange={(e) => setD('problemsText', e.target.value)} placeholder="What exactly?" />{err('details.problemsText')}</div>}
          </div>

          <div>
            <label className={label} htmlFor="desc">Anything else buyers should know? <span className="text-zinc-500">(optional)</span></label>
            <textarea id="desc" rows={3} className={input} value={String(form.description ?? '')} onChange={(e) => set('description', e.target.value)} placeholder="Why you sell, how you used it…" />
            {err('description')}
            <p className={hint}>Please do not write phone numbers, emails, links or social accounts. We connect you with serious buyers ourselves.</p>
          </div>
        </section>
      )}

      {/* 3. Photos */}
      {step === 2 && (
        <section className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900 p-5">
          <h2 className="text-xl font-black text-white">Add photos</h2>
          <p className="text-sm text-zinc-400">Good photos sell watches. You need the three marked <b className="text-red-300">required</b>, and at least {MIN_PHOTOS} photos in total (up to {MAX_PHOTOS}). Show the watch from different angles, the full set you include, and every scratch up close. Honest photos sell faster and avoid arguments.</p>
          <div className="space-y-4">
            {PHOTO_GUIDE.map((g) => {
              const mine = photos.filter((p) => p.kind === g.kind)
              return (
                <div key={g.kind} className={`rounded-xl border p-4 ${g.kind === 'wear' ? 'border-red-600/50 bg-red-950/20' : 'border-zinc-800 bg-zinc-950/40'}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-bold text-white">{g.title}</h3>
                    {g.required ? <span className="rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold uppercase text-white">required</span> : <span className="text-[10px] uppercase text-zinc-500">optional</span>}
                  </div>
                  <p className="mt-1 text-sm text-zinc-400">{g.hint}</p>
                  <div className="mt-3 flex flex-wrap gap-3">
                    {mine.map((p) => (
                      <div key={p.id} className={`w-24 ${p.removing ? 'opacity-40' : ''}`}>
                        <div className="relative h-24 w-24 overflow-hidden rounded-lg bg-zinc-800">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          {p.url ? <img src={p.url} alt={g.title} className="h-full w-full object-cover pointer-events-none select-none" draggable={false} /> : <div className="grid h-full place-items-center text-xs text-zinc-500">photo</div>}
                          {p.pending && <span className="absolute left-1 top-1 rounded bg-amber-500 px-1 text-[9px] font-bold text-black">new</span>}
                        </div>
                        {/* a separate, labelled button under the photo (a corner "x" on the photo was hit by accident when swiping on a phone) */}
                        {!p.removing && <button type="button" onClick={() => { if (window.confirm('Remove this photo?')) void removePhoto(p) }} disabled={busy === `rm-${p.id}`} className="mt-1 w-full rounded-md border border-zinc-700 py-1 text-[11px] text-zinc-400 hover:text-white">Remove</button>}
                        {p.removing && <p className="mt-1 text-center text-[10px] text-amber-300">Removal waits for approval</p>}
                      </div>
                    ))}
                    <label className={`grid h-24 w-24 cursor-pointer place-items-center rounded-lg border-2 border-dashed text-center text-xs font-semibold ${busy === `photo-${g.kind}` ? 'border-zinc-600 text-zinc-500' : 'border-zinc-600 text-zinc-300 hover:border-red-500'}`}>
                      {busy === `photo-${g.kind}` ? 'Uploading…' : '+ Add photo'}
                      <input type="file" accept="image/*" multiple={g.kind !== 'wear'} className="sr-only" disabled={busy !== null} onChange={(e) => { void addPhotos(g.kind, e.target.files); e.target.value = '' }} />
                    </label>
                  </div>
                </div>
              )
            })}
          </div>
          {missing.length > 0 ? <p className="text-sm text-amber-300">Still needed: {missing.join('; ')}.</p> : <p className="text-sm text-green-400">All required photos are in. ✓</p>}
        </section>
      )}

      {/* 4. Price and place */}
      {step === 3 && (
        <section className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900 p-5">
          <h2 className="text-xl font-black text-white">Price and place</h2>
          <div>
            <label className={label} htmlFor="net">How much do you want to receive? (EGP)</label>
            <input id="net" inputMode="numeric" className={input} value={String(form.askingNetEgp ?? '')} onChange={(e) => set('askingNetEgp', e.target.value)} placeholder="30000" />
            {err('askingNetEgp')}
            {range && value.askingNetEgp ? (
              <div className="mt-2 rounded-xl bg-zinc-950 p-3 text-sm text-zinc-300">
                <p>We will suggest a public price around <b className="text-white">{egp(price)}</b>. Our commission is 5% to 15% of the final selling price, agreed with you after your listing is live, and only if the watch sells.</p>
                <p className="mt-1 text-zinc-400">At that price you would receive between <b className="text-white">{egp(range.min)}</b> and <b className="text-white">{egp(range.max)}</b>. The exact price is set by us when we publish.</p>
              </div>
            ) : null}
          </div>
          <Choice title="Is the price firm?" name="negotiable" options={OPTIONS_NEGOTIABLE} value={String(d.negotiable ?? '')} onChange={(v) => setD('negotiable', v)} error={err('details.negotiable')} />
          <div className="grid gap-4 sm:grid-cols-2">
            <div><label className={label} htmlFor="city">City / area</label><input id="city" className={input} value={String(form.city ?? '')} onChange={(e) => set('city', e.target.value)} placeholder="Maadi" />{err('city')}</div>
            <div><label className={label} htmlFor="gov">Governorate</label><select id="gov" className={input} value={String(form.region ?? '')} onChange={(e) => set('region', e.target.value)}><option value="">Choose…</option>{GOVERNORATES.map((g) => <option key={g}>{g}</option>)}</select>{err('region')}<p className={hint}>Only the city and governorate are shown to buyers.</p></div>
            <div><label className={label} htmlFor="cname">Your name</label><input id="cname" className={input} value={String(form.contactName ?? '')} onChange={(e) => set('contactName', e.target.value)} />{err('contactName')}</div>
            <div><label className={label} htmlFor="phone">Phone number</label><input id="phone" inputMode="tel" className={input} value={String(form.contactPhone ?? '')} onChange={(e) => set('contactPhone', e.target.value)} placeholder="+20 100 123 4567" />{err('contactPhone')}<p className={hint}>Private. We share it only with a buyer whose interest we confirmed.</p></div>
          </div>
        </section>
      )}

      {/* 4. Agree */}
      {step === 4 && !live && (
        <section className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900 p-5">
          <h2 className="text-xl font-black text-white">Almost done</h2>
          <div className="rounded-xl bg-zinc-950 p-4 text-sm text-zinc-300">
            <p className="font-bold text-white">{[value.brand, value.model].filter(Boolean).join(' ')} · {value.condition}</p>
            <p className="mt-1">{value.city}, {value.region} · you want to receive {value.askingNetEgp ? egp(value.askingNetEgp) : '—'} · {photos.length} photos</p>
          </div>
          <div className="rounded-xl border border-zinc-800 p-4">
            <p className="text-sm font-bold text-white">Terms ({TERMS_VERSION})</p>
            <ol className="mt-2 list-decimal space-y-2 pl-5 text-sm text-zinc-300">{TERMS_EN.map((t) => <li key={t}>{t}</li>)}</ol>
            <details className="mt-3 text-sm text-zinc-400"><summary className="cursor-pointer">النص بالعربية</summary><ol dir="rtl" className="mt-2 list-decimal space-y-2 pr-5">{TERMS_AR.map((t) => <li key={t}>{t}</li>)}</ol></details>
          </div>
          <label className="flex items-start gap-3 text-sm text-zinc-200"><input type="checkbox" className="mt-1" checked={terms} onChange={(e) => setTerms(e.target.checked)} /> I have read and agree to the terms above, including a commission of 5% to 15% of the final selling price.</label>
          <label className="flex items-start gap-3 text-sm text-zinc-200"><input type="checkbox" className="mt-1" checked={privacy} onChange={(e) => setPrivacy(e.target.checked)} /> I agree that Pulse Gear stores my name, phone, email, serial number and photos to review my listing, and shares my phone number only with a buyer it confirmed. I can ask to delete my data at any time.</label>
          {/* bot trap: people never see or fill this */}
          <div className="absolute -left-[9999px]" aria-hidden="true"><label>Website<input tabIndex={-1} autoComplete="off" value={hp} onChange={(e) => setHp(e.target.value)} /></label></div>
        </section>
      )}

      {message && <p role="status" className={`rounded-xl p-3 text-sm ${message.ok ? 'bg-green-950/40 text-green-300' : 'bg-red-950/40 text-red-300'}`}>{message.text}</p>}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <button type="button" disabled={step === 0 || busy !== null} onClick={() => { setMessage(null); setStep((s) => s - 1) }} className="rounded-xl border border-zinc-700 px-5 py-3 text-sm font-bold text-zinc-200 disabled:opacity-30">Back</button>
        {step < lastStep ? (
          <button type="button" disabled={busy !== null} onClick={next} className="rounded-xl bg-red-600 px-6 py-3 font-bold text-white hover:bg-red-700 disabled:opacity-50">{busy === 'save' ? 'Saving…' : 'Next'}</button>
        ) : (
          <button type="button" disabled={busy !== null} onClick={finish} className="rounded-xl bg-green-600 px-6 py-3 font-bold text-white hover:bg-green-700 disabled:opacity-50">{busy === 'finish' ? 'Sending…' : live ? 'Send changes for approval' : submitted ? 'Save changes' : 'Send my listing'}</button>
        )}
      </div>
      {!live && !submitted && step < 4 && id && <p className="text-center text-xs text-zinc-500">Your draft is saved. You can come back to it from My watches.</p>}
    </div>
  )
}

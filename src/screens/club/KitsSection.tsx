// The Kits section of a club's record: eras as cards, each with from and to and its home, away and third kits, every kit drawn
// live by the game's ClubShirt without the sponsor's print, with shorts and socks beside it.
import {
  defaultPatternColour, kitDrawingOf, newKitDoc,
} from '../../app/club-edit.ts'
import { KIT_PATTERNS } from '../../app/schema-values.ts'
import type { Doc } from '../../core/types.ts'
import { docs, int, isDoc, text, type Path } from '../../core/values.ts'
import { ClubShirt } from '../../components/ClubShirt.tsx'
import { ColourField } from '../../components/ColourField.tsx'
import { NumberField } from '../../components/NumberField.tsx'
import { SelectField } from '../../components/SelectField.tsx'
import { TextField } from '../../components/TextField.tsx'
import type { Key } from '../../i18n/en.ts'
import { t } from '../../i18n/t.ts'

type KitWhich = 'home' | 'away' | 'third'

const KIT_WHICH: readonly KitWhich[] = ['home', 'away', 'third']

const kitLabel = (which: KitWhich): string => t(`club.kits.${which}` as Key)

export function KitsSection({ doc, change, clubName }: {
  doc: Doc
  change: (path: Path, value: unknown) => void
  clubName: string
}) {
  const eras = docs(doc.kits)
  const colours = isDoc(doc.colours) ? doc.colours : null
  const primary = text(colours?.primary) ?? '#efe6d4'
  const secondary = text(colours?.secondary) ?? '#1b1712'
  const setEra = (index: number, next: Doc) => {
    const list = eras.slice()
    list[index] = next
    change(['kits'], list)
  }
  const setKit = (eraIndex: number, which: KitWhich, updater: (kit: Doc) => Doc) => {
    const era = eras[eraIndex]
    if (!era) return
    const current = isDoc(era[which]) ? era[which] as Doc : {}
    setEra(eraIndex, { ...era, [which]: updater({ ...current }) })
  }
  const setKitField = (eraIndex: number, which: KitWhich, key: string, value: unknown) => {
    setKit(eraIndex, which, (kit) => {
      const next = { ...kit }
      if (value === undefined || value === '') delete next[key]
      else next[key] = value
      return next
    })
  }
  const setPattern = (eraIndex: number, which: KitWhich, value: string) => {
    setKit(eraIndex, which, (kit) => {
      const next = { ...kit }
      if (value === 'plain') {
        delete next.pattern
        delete next.patternColour
        return next
      }
      next.pattern = value
      if (text(next.patternColour) === null || text(next.patternColour) === '') next.patternColour = defaultPatternColour(doc)
      return next
    })
  }
  const addEra = () => change(['kits'], [...eras, { home: newKitDoc(primary, secondary) }])
  const removeEra = (index: number) => {
    const next = eras.filter((_, i) => i !== index)
    change(['kits'], next.length === 0 ? undefined : next)
  }
  const addKit = (eraIndex: number, which: KitWhich) => {
    const era = eras[eraIndex]
    if (!era) return
    setEra(eraIndex, { ...era, [which]: newKitDoc(primary, secondary) })
  }
  const removeKit = (eraIndex: number, which: KitWhich) => {
    const era = eras[eraIndex]
    if (!era) return
    const next = { ...era }
    delete next[which]
    setEra(eraIndex, next)
  }
  const kitFields = (eraIndex: number, which: KitWhich, kit: Doc) => {
    const patternValue = text(kit.pattern) ?? 'plain'
    const pattern = KIT_PATTERNS.includes(patternValue) ? patternValue : 'plain'
    const patternColour = text(kit.patternColour) ?? (pattern === 'plain' ? '' : defaultPatternColour(doc))
    const label = kitLabel(which)
    const pointer = `/kits/${eraIndex}/${which}`
    return (
      <div className="kit-card" data-testid={`kit-${eraIndex}-${which}`}>
        <div className="flex items-center justify-between gap-2">
          <h4 className="t-label m-0 text-muted">{label}</h4>
          {which !== 'home' && (
            <button
              type="button" className="btn btn-back" data-testid={`btn-remove-kit-${eraIndex}-${which}`}
              aria-label={t('club.kits.remove-kit', { kit: label })}
              onClick={() => removeKit(eraIndex, which)}
            >{t('rows.remove')}</button>
          )}
        </div>
        <div className="kit-drawing">
          <ClubShirt
            kit={kitDrawingOf(kit)} label={t('club.kits.preview', { kit: label, club: clubName })}
            home={which === 'home'}
          />
        </div>
        <div className="kit-grid fields-grid">
          <ColourField
            label={t('club.kits.shirt')} value={text(kit.shirt) ?? ''} pointer={`${pointer}/shirt`}
            onChange={(value) => setKitField(eraIndex, which, 'shirt', value)}
          />
          <SelectField
            label={t('club.kits.pattern')} value={pattern} pointer={`${pointer}/pattern`}
            options={KIT_PATTERNS.map((p) => ({ value: p, label: t(`kit.pattern.${p}` as Key) }))}
            onChange={(value) => setPattern(eraIndex, which, value)}
          />
          {pattern !== 'plain' && (
            <ColourField
              label={t('club.kits.pattern-colour')} value={patternColour} pointer={`${pointer}/patternColour`}
              onChange={(value) => setKitField(eraIndex, which, 'patternColour', value)}
            />
          )}
          <ColourField
            label={t('club.kits.trim')} value={text(kit.trim) ?? ''} pointer={`${pointer}/trim`}
            onChange={(value) => setKitField(eraIndex, which, 'trim', value)}
          />
          <ColourField
            label={t('club.kits.shorts')} value={text(kit.shorts) ?? ''} pointer={`${pointer}/shorts`}
            onChange={(value) => setKitField(eraIndex, which, 'shorts', value)}
          />
          <ColourField
            label={t('club.kits.socks')} value={text(kit.socks) ?? ''} pointer={`${pointer}/socks`}
            onChange={(value) => setKitField(eraIndex, which, 'socks', value)}
          />
          <TextField
            label={t('club.kits.description')} value={text(kit.description) ?? ''} pointer={`${pointer}/description`}
            maxLength={120}
            onChange={(value) => setKitField(eraIndex, which, 'description', value)}
          />
        </div>
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-4" data-testid="club-kits">
      {eras.length === 0 && <p className="t-note m-0 text-muted">{t('club.kits.empty')}</p>}
      {eras.map((era, index) => (
        <section key={index} className="panel kit-card" data-testid={`kit-era-${index}`} aria-labelledby={`kit-era-${index}-title`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 id={`kit-era-${index}-title`} className="t-label m-0 text-muted">
              {t('club.kits.era', { n: index + 1 })}
            </h3>
            <button
              type="button" className="btn btn-back" data-testid={`btn-remove-era-${index}`}
              onClick={() => removeEra(index)}
            >{t('club.kits.remove-era')}</button>
          </div>
          {index === 0 && <p className="t-note m-0 text-muted">{t('club.kits.era-hint')}</p>}
          <div className="kit-grid fields-grid">
            <div className="fields-pair">
              <NumberField
                label={t('club.kits.from')} value={int(era.from) ?? undefined} pointer={`/kits/${index}/from`}
                onChange={(value) => change(['kits', index, 'from'], value)}
              />
              <NumberField
                label={t('club.kits.to')} value={int(era.to) ?? undefined} pointer={`/kits/${index}/to`}
                onChange={(value) => change(['kits', index, 'to'], value)}
              />
            </div>
          </div>
          {KIT_WHICH.map((which) => {
            const kit = isDoc(era[which]) ? era[which] as Doc : null
            if (kit) return <div key={which}>{kitFields(index, which, kit)}</div>
            if (which === 'home') return <div key={which}>{kitFields(index, which, {})}</div>
            return (
              <div key={which}>
                <button
                  type="button" className="btn" data-testid={`btn-add-kit-${index}-${which}`}
                  onClick={() => addKit(index, which)}
                >{t(`club.kits.add-${which}` as Key)}</button>
              </div>
            )
          })}
        </section>
      ))}
      <div>
        <button type="button" className="btn" data-testid="btn-add-era" onClick={addEra}>{eras.length === 0 ? t('club.kits.add-first') : t('club.kits.add-era')}</button>
      </div>
    </div>
  )
}

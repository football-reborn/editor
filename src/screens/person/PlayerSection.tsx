// The Player section of a person's record: role and positions on the pitch, foot, stature, prime year, main club and the two
// texts. Every control carries its JSON Pointer in data-pointer.
import { changePlayerRole, otherPositionChoices, otherPositionsOf, setOtherPosition } from '../../app/person-edit.ts'
import { FEET, MAIN_POSITIONS, OTHER_POSITIONS, OUTFIELD_POSITIONS, ROLES } from '../../app/schema-values.ts'
import type { ClubHead, Doc } from '../../core/types.ts'
import { int, isDoc, text } from '../../core/values.ts'
import { ClubField } from '../../components/ClubField.tsx'
import { NumberField } from '../../components/NumberField.tsx'
import { Pitch } from '../../components/Pitch.tsx'
import { RatingField } from '../../components/RatingField.tsx'
import { roleLabel } from '../../components/RoleShirt.tsx'
import { SelectField } from '../../components/SelectField.tsx'
import { TextArea } from '../../components/TextArea.tsx'
import type { Key } from '../../i18n/en.ts'
import { positionCode, t } from '../../i18n/t.ts'
import { Panel } from '../almanac-parts.tsx'

const MAX_TEXT = 2000

const pitchPositions = (main: string): readonly string[] => {
  const list = OTHER_POSITIONS.slice()
  if (main !== '' && !list.includes(main)) list.push(main)
  return list
}

export function PlayerSection({ doc, change, clubs }: {
  doc: Doc
  change: (path: readonly (string | number)[], value: unknown) => void
  clubs: readonly ClubHead[]
}) {
  const player = isDoc(doc.player) ? doc.player : null
  if (!player) return null
  const role = text(player.role) ?? ''
  const mainPosition = text(player.mainPosition) ?? ''
  const others = otherPositionsOf(player)
  const mainPositions = role === 'goalkeeper' ? MAIN_POSITIONS.filter((p) => !OUTFIELD_POSITIONS.includes(p)) : OUTFIELD_POSITIONS
  const positions = pitchPositions(mainPosition)
  const choices = otherPositionChoices(positions, others)
  const levels = new Map(others.map((o) => [o.position, o.level]))
  const setMain = (position: string) => {
    if (position === '' || position === mainPosition) return
    change(['player'], { ...setOtherPosition({ ...player, mainPosition: '' }, position, 0), mainPosition: position })
  }
  const setText = (key: string, value: string) => change(['player', key], value === '' ? undefined : value)
  const charHint = (value: string): string => t('person.chars', { n: value.length, max: MAX_TEXT })
  return (
    <div className="flex flex-col gap-4">
      <Panel title={t('person.panel.positions')} id="player-positions">
        <SelectField
          label={t('new-person.role')} value={role} pointer="/player/role"
          options={ROLES.map((r) => ({ value: r, label: t(`role.${r}` as Key) }))}
          onChange={(value) => change(['player'], changePlayerRole(player, value))}
        />
        <SelectField
          label={t('pitch.main-position')} value={mainPosition} pointer="/player/mainPosition"
          options={[
            { value: '', label: t('pitch.none') },
            ...mainPositions.map((p) => ({ value: p, label: positionCode(p) })),
          ]}
          onChange={(value) => setMain(value)}
        />
        <div className="fields-span">
          <Pitch
            mode="other" positions={positions} main={mainPosition || null} others={others}
            label={t('person.panel.positions')} pointer="/player/otherPositions"
            onOther={(position, level) => change(['player'], setOtherPosition(player, position, level))}
          />
        </div>
        <p className="t-note m-0 text-muted fields-span">{t('pitch.tap-hint')}</p>
        {choices.withLevel.map((position) => {
          const level = levels.get(position) ?? 0
          return (
            <div key={position} className="fields-span">
              <SelectField
                label={t('pitch.other-position', { position: positionCode(position) })}
                value={level > 0 ? String(level) : ''}
                pointer="/player/otherPositions"
                options={[
                  { value: '', label: t('pitch.none') },
                  ...[1, 2, 3, 4].map((l) => ({ value: String(l), label: roleLabel(l, null) })),
                ]}
                onChange={(value) => change(['player'], setOtherPosition(player, position, value === '' ? 0 : Number(value)))}
              />
            </div>
          )
        })}
        <SelectField
          label={t('person.foot')} value={text(player.foot) ?? ''} pointer="/player/foot"
          options={FEET.map((f) => ({ value: f, label: t(`foot.${f}` as Key) }))}
          onChange={(value) => change(['player', 'foot'], value)}
        />
      </Panel>
      <Panel title={t('person.panel.playing')} id="player-playing">
        <RatingField
          label={t('person.stature')} value={int(player.stature) ?? 0} pointer="/player/stature"
          hint={t('person.stature-hint')}
          onChange={(value) => change(['player', 'stature'], value)}
        />
        <NumberField
          label={t('person.prime-year')} value={int(player.primeYear) ?? undefined} pointer="/player/primeYear"
          hint={t('person.prime-year-hint')}
          onChange={(value) => change(['player', 'primeYear'], value)}
        />
        <ClubField
          label={t('new-person.club')} value={text(player.mainClub) ?? ''} clubs={clubs} pointer="/player/mainClub"
          onChange={(value) => change(['player', 'mainClub'], value === '' ? undefined : value)}
        />
      </Panel>
      <Panel title={t('person.panel.text')} id="player-text">
        <TextArea
          label={t('person.playing-style')} value={text(player.playingStyle) ?? ''} maxLength={MAX_TEXT} rows={4}
          pointer="/player/playingStyle" hint={charHint(text(player.playingStyle) ?? '')}
          onChange={(value) => setText('playingStyle', value)}
        />
        <TextArea
          label={t('person.career-summary')} value={text(player.careerSummary) ?? ''} maxLength={MAX_TEXT} rows={4}
          pointer="/player/careerSummary" hint={charHint(text(player.careerSummary) ?? '')}
          onChange={(value) => setText('careerSummary', value)}
        />
      </Panel>
    </div>
  )
}

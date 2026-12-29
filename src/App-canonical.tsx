import React, { useState, useRef, useEffect } from 'react'
import { NAV_TREE, TAX_NAV_TABS } from './app/data/navigation'

/**
 * Canonical version of the Direct Return Filing Settings app.
 * Complete workflow replication from deployed v1.0 with:
 * - Avalara connection modal
 * - FPOA signing wizard (2-step: Sign FPOA → Tax Return)
 * - Tax return configuration page (in-page) with nexus regions
 * - All states, transitions, and interactions
 */

type AppPage = 'overview' | 'active'
type DirectTaxSegment = 'fpoa' | 'forms'
type FpoaStatus = 'idle' | 'signing' | 'processing'

interface FilingSetup {
  id: string
  savedAt: Date
  rows: NexusRow[]
  questionnaire: QuestionnaireAnswers | null
}

interface NexusRow {
  id: string
  state: string
  stateCode: string
  forms: string[]
  registeredOn?: string
}

interface TaxRegistration {
  id: string
  code: string
  name: string
  registeredOn: string // YYYY-MM-DD
  jurisdictions: { name: string; registeredOn: string }[]
}

const DIRECT_TAX_CARD_BENEFITS = [
  'Select regions for which direct tax needs to be filed',
  'Select necessary forms listed for each region',
  'Effortlessly file direct taxes',
  'Stay compliant as you expand your sales to more states',
  "Get accurate calculations based on what you sell, where you sell, and where you're registered",
]

// Regions already set up in the Tax Registration tab.
type Region = { code: string; name: string }

const US_STATES: Region[] = [
  ['AL', 'Alabama'], ['AK', 'Alaska'], ['AZ', 'Arizona'], ['AR', 'Arkansas'], ['CA', 'California'],
  ['CO', 'Colorado'], ['CT', 'Connecticut'], ['DE', 'Delaware'], ['DC', 'District of Columbia'], ['FL', 'Florida'],
  ['GA', 'Georgia'], ['HI', 'Hawaii'], ['ID', 'Idaho'], ['IL', 'Illinois'], ['IN', 'Indiana'],
  ['IA', 'Iowa'], ['KS', 'Kansas'], ['KY', 'Kentucky'], ['LA', 'Louisiana'], ['ME', 'Maine'],
  ['MD', 'Maryland'], ['MA', 'Massachusetts'], ['MI', 'Michigan'], ['MN', 'Minnesota'], ['MS', 'Mississippi'],
  ['MO', 'Missouri'], ['MT', 'Montana'], ['NE', 'Nebraska'], ['NV', 'Nevada'], ['NH', 'New Hampshire'],
  ['NJ', 'New Jersey'], ['NM', 'New Mexico'], ['NY', 'New York'], ['NC', 'North Carolina'], ['ND', 'North Dakota'],
  ['OH', 'Ohio'], ['OK', 'Oklahoma'], ['OR', 'Oregon'], ['PA', 'Pennsylvania'], ['RI', 'Rhode Island'],
  ['SC', 'South Carolina'], ['SD', 'South Dakota'], ['TN', 'Tennessee'], ['TX', 'Texas'], ['UT', 'Utah'],
  ['VT', 'Vermont'], ['VA', 'Virginia'], ['WA', 'Washington'], ['WV', 'West Virginia'], ['WI', 'Wisconsin'],
  ['WY', 'Wyoming'],
].map(([code, name]) => ({ code, name }))

// Sample local jurisdictions for the prototype.
const LOCAL_JURISDICTIONS: Record<string, string[]> = {
  AL: ['ABBEVILLE PJ (AL - Special)', 'BIRMINGHAM (AL - City)', 'JEFFERSON COUNTY (AL - County)', 'MONTGOMERY (AL - City)'],
  AZ: ['PHOENIX (AZ - City)', 'TUCSON (AZ - City)', 'MARICOPA COUNTY (AZ - County)'],
  CA: ['LOS ANGELES COUNTY (CA - County)', 'SAN FRANCISCO (CA - City)', 'SAN DIEGO COUNTY (CA - County)'],
  CO: ['DENVER (CO - City)', 'BOULDER (CO - City)', 'EL PASO COUNTY (CO - County)'],
  NY: ['NEW YORK CITY (NY - City)', 'NASSAU COUNTY (NY - County)', 'ALBANY COUNTY (NY - County)'],
}
const jurisdictionsFor = (code: string) =>
  LOCAL_JURISDICTIONS[code] ?? [`${code} CITY DISTRICT (${code} - City)`, `${code} COUNTY DISTRICT (${code} - County)`]

// "2026-09-01" → "01 Sep 2026"
const formatIsoDate = (iso: string) =>
  iso
    ? new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
    : ''
const todayIso = () => new Date().toISOString().slice(0, 10)

type EntityType = 'corporation' | 'llc' | 'partnership' | 'sole-proprietorship'

interface QuestionnaireAnswers {
  nexus: string[]
  entity: EntityType | ''
  presence: string[]
  receipts: '' | 'under-100k' | '100k-1m' | 'over-1m'
  fiscalYearEnd: string
}

const EMPTY_ANSWERS: QuestionnaireAnswers = {
  nexus: [],
  entity: '',
  presence: [],
  receipts: '',
  fiscalYearEnd: '',
}

// Autofill: nexus in every registered state, a physical presence in the first two.
const sampleAnswers = (regions: Region[]): QuestionnaireAnswers => ({
  nexus: regions.map((r) => r.code),
  entity: 'corporation',
  presence: regions.slice(0, 2).map((r) => r.code),
  receipts: 'over-1m',
  fiscalYearEnd: 'December',
})

const ENTITY_OPTIONS: { value: EntityType; label: string; hint: string }[] = [
  { value: 'corporation', label: 'Corporation', hint: 'C corp or S corp' },
  { value: 'llc', label: 'LLC', hint: 'Limited liability company' },
  { value: 'partnership', label: 'Partnership', hint: 'General or limited' },
  { value: 'sole-proprietorship', label: 'Sole proprietorship', hint: 'Single owner, unincorporated' },
]

const RECEIPTS_OPTIONS: { value: QuestionnaireAnswers['receipts']; label: string }[] = [
  { value: 'under-100k', label: 'Under $100K' },
  { value: '100k-1m', label: '$100K – $1M' },
  { value: 'over-1m', label: 'Over $1M' },
]

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

// Illustrative form mapping for the prototype — not a filing reference.
const ENTITY_FORMS: Record<EntityType, Record<string, string[]>> = {
  corporation: { AL: ['AL Form 20C', 'AL BPT-IN'], AZ: ['AZ Form 120'], CA: ['CA Form 100'], NY: ['NY CT-3'] },
  llc: { AL: ['AL Form 65', 'AL BPT-IN'], AZ: ['AZ Form 165'], CA: ['CA Form 568'], NY: ['NY IT-204'] },
  partnership: { AL: ['AL Form 65'], AZ: ['AZ Form 165'], CA: ['CA Form 565'], NY: ['NY IT-204'] },
  'sole-proprietorship': { AL: ['AL Form 40'], AZ: ['AZ Form 140'], CA: ['CA Form 540'], NY: ['NY IT-201'] },
}
const WITHHOLDING_FORMS: Record<string, string> = { AL: 'AL A-1', AZ: 'AZ A1-QRT', CA: 'CA DE 9', NY: 'NY-45' }
const ESTIMATED_FORMS: Record<string, string> = { AL: 'AL Form 2220AL', AZ: 'AZ Form 120ES', CA: 'CA Form 100-ES', NY: 'NY CT-400' }
ENTITY_FORMS.corporation.CO = ['CO Form 112']
ENTITY_FORMS.llc.CO = ['CO Form 106']
ENTITY_FORMS.partnership.CO = ['CO Form 106']
ENTITY_FORMS['sole-proprietorship'].CO = ['CO Form 104']
WITHHOLDING_FORMS.CO = 'CO DR 1094'
ESTIMATED_FORMS.CO = 'CO Form 112EP'

// States without a hand-written mapping get placeholder form names.
const GENERIC_ENTITY_FORM: Record<EntityType, string> = {
  corporation: 'Form CIT',
  llc: 'Form LLC',
  partnership: 'Form PTE',
  'sole-proprietorship': 'Form IIT',
}
const entityFormsFor = (entity: EntityType, code: string) =>
  ENTITY_FORMS[entity][code] ?? [`${code} ${GENERIC_ENTITY_FORM[entity]}`]
const withholdingFormFor = (code: string) => WITHHOLDING_FORMS[code] ?? `${code} Form WH`
const estimatedFormFor = (code: string) => ESTIMATED_FORMS[code] ?? `${code} Form EST`

// Every form the prototype knows for a region — what "Add form" offers.
interface TaxForm {
  name: string
  description: string
}

const ENTITY_FORM_LABEL: Record<EntityType, string> = {
  corporation: 'Corporate income tax return',
  llc: 'LLC income tax return',
  partnership: 'Partnership return',
  'sole-proprietorship': 'Individual income tax return',
}

function formsForRegion(code: string): TaxForm[] {
  const forms: TaxForm[] = []
  const add = (name: string, description: string) => {
    if (!forms.some((f) => f.name === name)) forms.push({ name, description })
  }
  for (const entity of Object.keys(ENTITY_FORMS) as EntityType[]) {
    for (const name of entityFormsFor(entity, code)) {
      add(name, name.includes('BPT') ? 'Business privilege tax return' : ENTITY_FORM_LABEL[entity])
    }
  }
  add(withholdingFormFor(code), 'Employer withholding return')
  add(estimatedFormFor(code), 'Estimated tax payment')
  return forms
}

// Forms the questionnaire suggests for one state.
function suggestFormsFor(answers: QuestionnaireAnswers, code: string): string[] {
  return [
    ...(answers.entity ? entityFormsFor(answers.entity, code) : []),
    ...(answers.presence.includes(code) ? [withholdingFormFor(code)] : []),
    ...(answers.receipts === 'over-1m' ? [estimatedFormFor(code)] : []),
  ]
}

// ─── Design assets (exported from the US Direct Return Tax Figma file) ─
const FIG = (name: string) => `${import.meta.env.BASE_URL}figma/${name}`

// ─── Shared control styles ────────────────────────────
// Generic controls, still used by the Tax Registration screens.
const BTN_BASE =
  'inline-flex h-8 flex-shrink-0 items-center justify-center gap-1.5 rounded-md text-sm font-medium transition-colors disabled:cursor-not-allowed'
const BTN_PRIMARY = `${BTN_BASE} px-4 bg-[#2762D9] text-white hover:bg-[#1f55c2] disabled:bg-[#2762D9]/40`
const BTN_GHOST = `${BTN_BASE} px-3 text-gray-700 hover:bg-gray-100`
const BTN_ICON =
  'flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-md text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600'
const LINK =
  'inline-flex flex-shrink-0 items-center gap-1.5 text-sm font-medium text-[#3874eb] hover:underline'

// Controls as drawn in the design file.
const D_SAVE =
  'inline-flex h-[34px] flex-shrink-0 items-center justify-center rounded-[6px] bg-[#2762D9] px-[10px] text-[13px] font-medium text-white transition-colors hover:bg-[#1f55c2] disabled:cursor-not-allowed disabled:opacity-50'
const D_CANCEL =
  'inline-flex h-[34px] flex-shrink-0 items-center justify-center rounded-[6px] border border-[#D7D5E2] bg-white px-[10px] text-[13px] text-[#21263c] transition-colors hover:bg-[#f7f7fb]'
const STEP_PRIMARY =
  'inline-flex h-[30px] flex-shrink-0 items-center justify-center rounded-[6px] bg-[#2762D9] px-[10px] text-[13px] font-medium text-white transition-colors hover:bg-[#1f55c2]'
const STEP_SECONDARY =
  'inline-flex h-[30px] flex-shrink-0 items-center justify-center rounded-[6px] border border-[#d1d1db] bg-white px-[10px] text-[12.857px] font-medium text-[#282b3d] shadow-[0_1px_1px_rgba(18,18,23,0.05)] transition-colors hover:bg-[#f7f7fb]'
const LINK_BLUE = 'text-[13px] font-medium text-[#3874eb] hover:underline'
const FIELD =
  'h-[34px] w-full rounded-[6px] border border-[#D1D1DB] bg-white px-[11px] text-[14px] text-[#202432] hover:border-[#b9bccb]'

function StatusPill({ tone, children }: { tone: 'success' | 'warning' | 'neutral'; children: React.ReactNode }) {
  const styles = {
    success: 'border-green-200 bg-green-50 text-green-700',
    warning: 'border-amber-200 bg-amber-50 text-amber-700',
    neutral: 'border-gray-200 bg-gray-50 text-gray-600',
  }[tone]
  const dot = { success: 'bg-green-500', warning: 'bg-amber-500', neutral: 'bg-gray-400' }[tone]
  return (
    <span className={`inline-flex flex-shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${styles}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} aria-hidden="true" />
      {children}
    </span>
  )
}

// ─── Settings shell: top banner and settings navigation ─
function SettingsBanner({ headerSlot, onClose }: { headerSlot?: React.ReactNode; onClose: () => void }) {
  return (
    <header className="grid h-[72px] flex-shrink-0 grid-cols-[minmax(0,1fr)_300px_minmax(0,1fr)] items-center rounded-b-[12px] bg-white px-[22px]">
      <div className="flex items-center gap-[10px] justify-self-start">
        <img src={FIG('logo.svg')} alt="Zoho Books" className="h-6 w-6" />
        <span className="h-4 w-px bg-[#e9eaf5]" aria-hidden="true" />
        <button className="flex h-8 items-center gap-2 rounded-[6px] bg-[#f5f6fc] px-2 text-[18px] font-medium leading-6 text-[#222536]">
          <img src={FIG('back.svg')} alt="" className="h-4 w-4" />
          Taxes
        </button>
      </div>
      <label className="flex h-9 w-[300px] items-center gap-2 rounded-[6px] border border-[#e9eaf5] bg-[#f0f1fa] px-3">
        <img src={FIG('search.svg')} alt="" className="h-4 w-4" />
        <input
          aria-label="Search Settings"
          placeholder="Search Settings"
          className="min-w-0 flex-1 border-0 bg-transparent text-[13px] text-[#222536] outline-none placeholder:text-[#565a70] focus-visible:outline-none"
        />
      </label>
      <div className="flex items-center gap-2 justify-self-end">
        {headerSlot}
        <button
          onClick={onClose}
          className="flex h-8 items-center gap-2 rounded-[6px] border border-[#e9eaf5] bg-[#f0f1fa] px-3 text-[13px] leading-5 text-[#222536] hover:bg-[#e9eaf5]"
        >
          Close Settings
          <img src={FIG('close-red.svg')} alt="" className="h-4 w-4" />
        </button>
      </div>
    </header>
  )
}

const SETTINGS_NAV: { heading: string; items: { label: string; children?: string[] }[] }[] = [
  {
    heading: 'Organization Settings',
    items: [
      { label: 'Organization' },
      { label: 'Users & Roles' },
      { label: 'Taxes & Compliance', children: ['Taxes', 'Direct Taxes', 'e-Way Bills', 'e-Invoicing', 'MSME Settings'] },
      { label: 'Setup & Configurations' },
      { label: 'Customization' },
      { label: 'Automation' },
    ],
  },
  {
    heading: 'Module Settings',
    items: ['General', 'Inventory', 'Online Payments', 'Sales', 'Purchases', 'Custom Modules'].map((label) => ({ label })),
  },
  {
    heading: 'Extension and Developer Data',
    items: ['Integrations & Marketplace', 'Developer Data'].map((label) => ({ label })),
  },
]

function SettingsNav() {
  return (
    <nav aria-label="Settings" className="flex flex-col gap-10 px-1 py-6">
      {SETTINGS_NAV.map((section) => (
        <div key={section.heading} className="flex flex-col gap-3">
          <h2 className="px-4 text-[11px] font-semibold uppercase leading-[17.6px] tracking-[0.6px] text-[#71758f]">
            {section.heading}
          </h2>
          <ul className="flex flex-col gap-1">
            {section.items.map((item) => (
              <li key={item.label} className="flex flex-col gap-1">
                <button
                  aria-expanded={item.children ? true : undefined}
                  className={`flex h-10 w-full items-center rounded-[8px] px-4 text-left text-[13px] leading-5 text-[#222536] ${
                    item.children ? 'bg-[#f0f1fa] font-medium' : 'hover:bg-[#f5f6fc]'
                  }`}
                >
                  <span className="flex w-[14px] flex-shrink-0 items-center">
                    <img src={FIG('nav-chevron.svg')} alt="" className={`h-3 w-3 ${item.children ? 'rotate-90' : ''}`} />
                  </span>
                  {item.label}
                </button>
                {item.children && (
                  <ul className="flex flex-col gap-1">
                    {item.children.map((child) => {
                      const active = child === 'Taxes'
                      return (
                        <li key={child}>
                          <button
                            aria-current={active ? 'page' : undefined}
                            className={`flex h-10 w-full items-center rounded-[8px] pl-[30px] pr-4 text-left text-[13px] leading-5 ${
                              active ? 'bg-[#2762d9] font-medium text-white' : 'text-[#222536] hover:bg-[#f5f6fc]'
                            }`}
                          >
                            {child}
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  )
}

// Page title bar inside the content column.
function PageHeader({ children, actions }: { children: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <header className="sticky top-0 z-10 flex h-[45px] items-center justify-between gap-4 border-b border-[#e9eaf5] bg-white px-5">
      <div className="flex min-w-0 items-center">{children}</div>
      {actions}
    </header>
  )
}

// ─── Dialog shell: tinted header, red close icon, Save/Cancel footer ─
function Dialog({
  title,
  titleId,
  icon,
  onClose,
  footer,
  children,
  align = 'top',
  width = 'w-[550px]',
  radius = 'rounded-[10px]',
}: {
  title: React.ReactNode
  titleId: string
  icon?: React.ReactNode
  onClose: () => void
  footer?: React.ReactNode
  children: React.ReactNode
  align?: 'top' | 'center'
  width?: string
  radius?: string
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div
      className={`fixed inset-0 z-50 flex justify-center overflow-y-auto bg-[#1c233e]/40 px-4 ${
        align === 'center' ? 'items-center py-6' : 'items-start pb-6 pt-12'
      }`}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`${width} ${radius} max-w-full border border-white/80 bg-white shadow-[0_32px_80px_rgba(15,23,42,0.3)]`}
      >
        <div className="flex h-[52px] items-center gap-2 rounded-t-[inherit] border-b border-[#EBEAF2] bg-[#F7F7FE] pl-5 pr-3">
          {icon}
          <h2 id={titleId} className="min-w-0 flex-1 text-[16px] font-semibold leading-6 text-[#101828]">
            {title}
          </h2>
          <button
            onClick={onClose}
            aria-label="Close"
            className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-[4px] hover:bg-[#ececf7]"
          >
            <img src={FIG('dialog-close.svg')} alt="" className="h-[9.2px] w-[9.2px]" />
          </button>
        </div>
        {children}
        {footer && (
          <div className="flex h-[74px] items-center gap-[10px] rounded-b-[inherit] border-t border-[#EBEAF2] px-5">{footer}</div>
        )}
      </div>
    </div>
  )
}

// Radio look from the design (blue ring when on, grey outline when off).
function RadioDot({ checked }: { checked: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`h-3 w-3 flex-shrink-0 rounded-full bg-white ${checked ? 'border-[3px] border-[#1b6de0]' : 'border border-[#e4e4f0]'}`}
    />
  )
}

function OptionTile({
  type,
  name,
  checked,
  onChange,
  children,
}: {
  type: 'radio' | 'checkbox'
  name: string
  checked: boolean
  onChange: () => void
  children: React.ReactNode
}) {
  return (
    <label className="flex h-[35px] min-w-0 cursor-pointer items-center gap-[10px] rounded-[6px] border border-[#e9eaf5] bg-white px-3 text-[14px] leading-5 text-[#1e2939] transition-colors hover:border-[#d7d9e8] has-focus-visible:ring-2 has-focus-visible:ring-[#2762D9]/30">
      <input type={type} name={name} checked={checked} onChange={onChange} className="sr-only" />
      <RadioDot checked={checked} />
      <span className="truncate">{children}</span>
    </label>
  )
}

// Multi-select field: chosen values show as chips; the list opens below.
function MultiSelect({
  id,
  options,
  value,
  onChange,
  placeholder = 'Select',
  emptyText = 'No options',
  variant,
  invalid = false,
}: {
  id: string
  options: { value: string; label: string; hint?: string }[]
  value: string[]
  onChange: (value: string[]) => void
  placeholder?: string
  emptyText?: string
  variant: 'field' | 'question'
  invalid?: boolean
}) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onPointer = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    // Capture phase, so Escape closes the list and not the dialog around it.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      setOpen(false)
    }
    document.addEventListener('mousedown', onPointer)
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('mousedown', onPointer)
      document.removeEventListener('keydown', onKey, true)
    }
  }, [open])

  const selected = options.filter((o) => value.includes(o.value))
  const toggle = (v: string) => onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v])
  const border = invalid ? 'border-[#d6141d]' : open ? 'border-[#2762D9]' : variant === 'field' ? 'border-[#D1D1DB]' : 'border-[#e9eaf5]'

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        id={id}
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`flex min-h-[34px] w-full items-center gap-2 rounded-[6px] border bg-white py-[3px] pl-[5px] pr-[13px] text-left ${border}`}
      >
        <span className="flex min-w-0 flex-1 flex-wrap gap-1">
          {selected.length === 0 ? (
            <span className="px-[7px] py-[3px] text-[14px] leading-5 text-[#aeb1c2]">{placeholder}</span>
          ) : (
            selected.map((o) => (
              <span
                key={o.value}
                className="rounded-[4px] border border-[#e9eaf5] bg-[#f0f1fa] px-1 py-[2px] text-[14px] leading-[18px] text-[#202432]"
              >
                {o.label}
              </span>
            ))
          )}
        </span>
        {variant === 'field' && <img src={FIG('select-chevron.svg')} alt="" className="h-[5.5px] w-[9.5px] flex-shrink-0" />}
      </button>
      {open && (
        <ul
          role="listbox"
          aria-multiselectable="true"
          className="absolute left-0 right-0 top-full z-20 mt-1 max-h-56 overflow-y-auto rounded-[6px] border border-[#e9eaf5] bg-white py-1 shadow-[0_8px_24px_rgba(28,35,62,0.12)]"
        >
          {options.length === 0 ? (
            <li className="px-3 py-2 text-[13px] text-[#6a6e85]">{emptyText}</li>
          ) : (
            options.map((o) => {
              const on = value.includes(o.value)
              return (
                <li key={o.value} role="option" aria-selected={on}>
                  <button
                    type="button"
                    onClick={() => toggle(o.value)}
                    className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13px] text-[#202432] hover:bg-[#f5f6fc]"
                  >
                    <span
                      className={`flex h-3.5 w-3.5 flex-shrink-0 items-center justify-center rounded-[3px] border ${
                        on ? 'border-[#3874eb] bg-[#3874eb]' : 'border-[#d1d1db] bg-white'
                      }`}
                      aria-hidden="true"
                    >
                      {on && (
                        <svg viewBox="0 0 24 24" className="h-2.5 w-2.5 fill-white">
                          <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41L9 16.17z" />
                        </svg>
                      )}
                    </span>
                    <span className="min-w-0 flex-1 truncate">{o.label}</span>
                    {o.hint && <span className="flex-shrink-0 text-[12px] text-[#6a6e85]">{o.hint}</span>}
                  </button>
                </li>
              )
            })
          )}
        </ul>
      )}
    </div>
  )
}

// ─── Avalara Modal ────────────────────────────────────
const AVALARA_POINTS = [
  'Zoho Books supports direct return filing through its integration with Avalara, our certified service provider.',
  'Avalara handles tax compliance and filing on your behalf so you can focus on your business.',
]

function AvalaraModal({ onConnect, onCancel }: { onConnect: () => void; onCancel: () => void }) {
  const [agreed, setAgreed] = useState(false)
  return (
    <Dialog
      align="center"
      radius="rounded-[16px]"
      titleId="avalara-title"
      onClose={onCancel}
      title={
        <span className="flex items-center gap-[6px]">
          <span className="tracking-[-0.82px] text-[#172033]">Connect to</span>
          <img src={FIG('avalara-logo.svg')} alt="Avalara" className="h-[13px] w-[59.84px]" />
          <span className="inline-flex items-center gap-[3px] rounded-full border-[0.75px] border-[#b6f6dc] bg-[#f0fcf7] px-[5px] py-px text-[10.43px] font-medium leading-[15.65px] tracking-[0.11px] text-[#068754]">
            <img src={FIG('certified.svg')} alt="" className="h-[10.5px] w-[10.5px]" />
            Certified partner
          </span>
        </span>
      }
      footer={
        <>
          <button onClick={onConnect} disabled={!agreed} className={D_SAVE}>
            Proceed
          </button>
          <button onClick={onCancel} className={`${D_CANCEL} border-[#cdd4de] font-medium text-[#344055]`}>
            Cancel
          </button>
          <span className="ml-auto flex items-center gap-1 text-[12px] leading-3 text-[#6a6e85]">
            <img src={FIG('shield.svg')} alt="" className="h-[10.94px] w-[9.81px]" />
            Secure connection
          </span>
        </>
      }
    >
      <div className="px-5 pb-6 pt-[15px]">
        <p className="text-[12px] leading-[20.8px] text-[#4a4d63]">
          Avalara automates tax filing so you can stay compliant without the manual overhead.
        </p>
        <div className="mt-3 rounded-[8px] border border-[#fcdcc0] bg-[#fcf6f0] p-4">
          <p className="flex items-center gap-[7px] text-[14px] font-medium leading-5 text-[#973c00]">
            <img src={FIG('warning.svg')} alt="" className="h-[14.33px] w-[16.14px]" />
            Before you proceed
          </p>
          <ul className="mt-3 space-y-2 pl-[23px]">
            {AVALARA_POINTS.map((point) => (
              <li key={point} className="relative text-[13px] leading-5 text-[#3a3e53]">
                <img src={FIG('bullet-orange.svg')} alt="" className="absolute -left-[15px] top-2 h-1 w-1" />
                {point}
              </li>
            ))}
          </ul>
        </div>
        <label className="mt-6 flex cursor-pointer items-start gap-2">
          <input
            type="checkbox"
            checked={agreed}
            onChange={(e) => setAgreed(e.target.checked)}
            className="mt-[4px] h-3 w-3 flex-shrink-0 cursor-pointer accent-[#3874eb]"
          />
          <span className="text-[12px] leading-[19.2px] text-[#344055]">
            I agree to the terms of Zoho Books and Avalara and wish to proceed with the connection.
          </span>
        </label>
      </div>
    </Dialog>
  )
}

// Shown before the tax form picker: the filing rules the user agrees to before adding a form.
const FILING_CONFIRM_POINTS = [
  'Sign the Filing Power of Attorney (FPOA) by the 20th of the current month to file the previous month’s returns.',
  'Once configured, a tax form must be approved by the end of the current month to file the previous month’s returns.',
  'An approved tax form can’t be cancelled.',
  'The previous month’s transactions are pushed between the 1st and 7th of each month.',
  'Returns are generated on the 10th of every month.',
]

function FilingConfirmModal({ onProceed, onCancel }: { onProceed: () => void; onCancel: () => void }) {
  const [agreed, setAgreed] = useState(false)
  return (
    <Dialog
      align="center"
      radius="rounded-[16px]"
      titleId="filing-confirm-title"
      onClose={onCancel}
      title="Before you add a tax form"
      footer={
        <>
          <button onClick={onProceed} disabled={!agreed} className={D_SAVE}>
            Proceed
          </button>
          <button onClick={onCancel} className={`${D_CANCEL} border-[#cdd4de] font-medium text-[#344055]`}>
            Cancel
          </button>
        </>
      }
    >
      <div className="px-5 pb-6 pt-[15px]">
        <p className="text-[12px] leading-[20.8px] text-[#4a4d63]">
          Avalara files the returns for the tax forms you add. Read how filing works before you continue.
        </p>
        <div className="mt-3 rounded-[8px] border border-[#fcdcc0] bg-[#fcf6f0] p-4">
          <p className="flex items-center gap-[7px] text-[14px] font-medium leading-5 text-[#973c00]">
            <img src={FIG('warning.svg')} alt="" className="h-[14.33px] w-[16.14px]" />
            How direct return filing works
          </p>
          <ul className="mt-3 space-y-2 pl-[23px]">
            {FILING_CONFIRM_POINTS.map((point) => (
              <li key={point} className="relative text-[13px] leading-5 text-[#3a3e53]">
                <img src={FIG('bullet-orange.svg')} alt="" className="absolute -left-[15px] top-2 h-1 w-1" />
                {point}
              </li>
            ))}
          </ul>
        </div>
        <label className="mt-6 flex cursor-pointer items-start gap-2">
          <input
            type="checkbox"
            checked={agreed}
            onChange={(e) => setAgreed(e.target.checked)}
            className="mt-[4px] h-3 w-3 flex-shrink-0 cursor-pointer accent-[#3874eb]"
          />
          <span className="text-[12px] leading-[19.2px] text-[#344055]">
            I have read all the details and I am going to file my direct returns through Avalara.
          </span>
        </label>
      </div>
    </Dialog>
  )
}

// ─── Bank account (pays the tax due on each return) ───
type BankAccount = {
  id: string
  bank: string
  name: string
  last4: string
  type: 'Checking' | 'Savings'
}

// Accounts already in Zoho Books that can be associated.
const EXISTING_BANK_ACCOUNTS: BankAccount[] = [
  { id: 'chase-4821', bank: 'Chase', name: 'Business Checking', last4: '4821', type: 'Checking' },
  { id: 'boa-4822', bank: 'Bank Of America', name: 'Operating Account', last4: '4822', type: 'Checking' },
  { id: 'wf-4824', bank: 'Wells Fargo', name: 'Tax Reserve', last4: '4824', type: 'Checking' },
]

// Bank logos, cropped as in the design file.
function BankLogo({ id }: { id: string }) {
  if (id.startsWith('chase'))
    return (
      <span className="relative block h-[31px] w-[31px] flex-shrink-0 overflow-hidden rounded-[5.47px]">
        <img src={FIG('bank-chase.png')} alt="" className="absolute left-[-58.82%] top-[-58.82%] h-[217.65%] w-[217.65%] max-w-none" />
      </span>
    )
  if (id.startsWith('boa'))
    return (
      <span className="block h-8 w-8 flex-shrink-0 overflow-hidden rounded-[4px] border border-[#f0f1fa]">
        <img src={FIG('bank-boa.png')} alt="" className="h-full w-full object-cover" />
      </span>
    )
  return (
    <span className="relative block h-[31px] w-[31px] flex-shrink-0 overflow-hidden rounded-[4px]">
      <img src={FIG('bank-wf.png')} alt="" className="absolute left-[-83.67%] top-[-45.31%] h-[191.02%] w-[267.35%] max-w-none" />
    </span>
  )
}

function BankAccountModal({
  current,
  onSave,
  onClose,
}: {
  current: BankAccount | null
  onSave: (account: BankAccount) => void
  onClose: () => void
}) {
  const [choice, setChoice] = useState<string>(current?.id ?? EXISTING_BANK_ACCOUNTS[0].id)
  const save = () => {
    const account = EXISTING_BANK_ACCOUNTS.find((a) => a.id === choice)
    if (account) onSave(account)
  }

  return (
    <Dialog
      titleId="bank-title"
      title="Connect a bank account"
      radius="rounded-[16px]"
      icon={<img src={FIG('bank-icon.svg')} alt="" className="h-4 w-[16.32px] flex-shrink-0" />}
      onClose={onClose}
      footer={
        <>
          <button onClick={save} className={D_SAVE}>
            Save
          </button>
          <button onClick={onClose} className={D_CANCEL}>
            Cancel
          </button>
        </>
      }
    >
      <div className="px-5 pb-[21px] pt-[19px]">
        <p className="text-[13px] leading-5 text-[#2d3145]">
          Choose the account you named on the FPOA. Avalara debits it to pay the tax due on each return; nothing is debited
          until a return is filed.
        </p>
        <p id="bank-list-label" className="mt-5 text-[14px] font-medium leading-4 text-[#282b3d]">
          Bank accounts in Zoho Books
        </p>
        <div role="radiogroup" aria-labelledby="bank-list-label" className="mt-[15px] space-y-[10px]">
          {EXISTING_BANK_ACCOUNTS.map((a) => {
            const on = choice === a.id
            return (
              <label
                key={a.id}
                className={`flex h-[55px] cursor-pointer items-center rounded-[8px] border pl-[13px] pr-4 transition-colors has-focus-visible:ring-2 has-focus-visible:ring-[#2762D9]/30 ${
                  on ? 'border-[#2762d9] bg-[#ebf2fc]' : 'border-[#e9eaf5] bg-white hover:border-[#d7d9e8]'
                }`}
              >
                <input type="radio" name="bank-account" checked={on} onChange={() => setChoice(a.id)} className="sr-only" />
                <RadioDot checked={on} />
                <span className="ml-[14px] flex-shrink-0">
                  <BankLogo id={a.id} />
                </span>
                <span className="ml-3 block min-w-0">
                  <span className="block truncate text-[13px] font-medium leading-5 text-[#282b3d]">
                    {a.bank} - {a.name}
                  </span>
                  <span className="mt-px block text-[12px] leading-[14px] text-[#6a6e85]">
                    {a.type} ending in {a.last4}
                  </span>
                </span>
              </label>
            )
          })}
        </div>
        {/* Prototype: shown for completeness, not wired up */}
        <button type="button" className="mt-[15px] flex items-center gap-1 text-[13px] font-medium leading-5 text-[#3874eb] hover:underline">
          <img src={FIG('add-circle.svg')} alt="" className="h-4 w-4" />
          Add New Bank
        </button>
      </div>
    </Dialog>
  )
}

// ─── FPOA Document ────────────────────────────────────
// The real FPOA, served and signed through an Adobe Acrobat Sign web form.
const FPOA_ESIGN_URL =
  'https://secure.na1.echosign.com/public/esignWidget?wid=CBFCIBAA3AAABLblqZhBH-Mal45Altk9ZpKjo1B8NOnUohmFSu5uEpSq5mJoSsMUeQsbA0xUNvztdZHXKaaU*'
const ESIGN_ORIGIN = /^https:\/\/[\w.-]+\.(echosign|adobesign)\.com$/

function FpoaSignModal({
  open,
  signed,
  signing,
  liveSession,
  onConfirmSigned,
  onClose,
}: {
  open: boolean
  signed: boolean
  signing: boolean
  // False when the FPOA was signed on an earlier visit: Adobe's session is gone.
  liveSession: boolean
  onConfirmSigned: () => void
  onClose: () => void
}) {
  return (
    <div className={`fixed inset-0 z-50 justify-center bg-[#1c233e]/40 px-4 pb-6 pt-12 ${open ? 'flex' : 'hidden'}`}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="fpoa-modal-title"
        className="flex h-[740px] max-h-full w-[1024px] max-w-full flex-col overflow-hidden rounded-[16px] border border-[#e5e7eb] bg-white shadow-[0_25px_50px_-12px_rgba(0,0,0,0.25)]"
      >
        <div className="flex h-[68px] flex-shrink-0 items-center justify-between gap-4 border-b border-[#e5e7eb] px-5">
          <h2 id="fpoa-modal-title" className="truncate text-[16px] font-semibold leading-5 text-[#2d3145]">
            Funding Power of Attorney (FPOA)
          </h2>
          <div className="flex items-center gap-5">
            <a
              href={FPOA_ESIGN_URL}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1 text-[12px] font-medium leading-4 text-[#155dfc] hover:underline"
            >
              Open in new tab
              <img src={FIG('open-new-tab.svg')} alt="" className="h-3.5 w-3.5" />
            </a>
            <button onClick={onClose} aria-label="Close" className="flex h-6 w-6 items-center justify-center rounded-[4px] hover:bg-[#f5f6fc]">
              <img src={FIG('fpoa-close.svg')} alt="" className="h-4 w-4" />
            </button>
          </div>
        </div>

        {liveSession ? (
          <div className="flex min-h-0 flex-1">
            {/* Shown behind the frame until Acrobat Sign paints the document */}
            <div className="relative min-w-0 flex-1 bg-white">
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-center">
                <span className="h-6 w-6 animate-spin rounded-full border-2 border-[#e5e7eb] border-t-[#155dfc]" aria-hidden="true" />
                <p className="text-[14px] leading-5 text-[#4a5565]">Loading the FPOA from Adobe Acrobat Sign…</p>
                <p className="text-[12px] leading-4 text-[#6a7282]">
                  Not loading? Your browser may block embedded documents.{' '}
                  <a href={FPOA_ESIGN_URL} target="_blank" rel="noreferrer" className="text-[#155dfc] hover:underline">
                    Open it in a new tab
                  </a>
                </p>
              </div>
              <iframe title="FPOA document — Adobe Acrobat Sign" src={FPOA_ESIGN_URL} className="relative h-full w-full border-0" />
            </div>
            {!signed && (
              <aside className="w-[288px] flex-shrink-0 overflow-y-auto border-l border-[#e5e7eb] bg-[#fafafc] px-[19px] py-5">
                <h3 className="text-[14px] font-semibold leading-5 text-[#101828]">Taxpayer bank account</h3>
                <p className="mt-3 text-[12px] leading-5 text-[#71758f]">
                  Enter the account Avalara should debit for the tax due. Use the same account in the Bank account step.
                </p>
              </aside>
            )}
          </div>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 bg-[#fafafc] p-8 text-center">
            <p className="text-[14px] font-medium text-[#101828]">The signed FPOA is stored in Adobe Acrobat Sign</p>
            <p className="max-w-md text-[13px] text-[#4a5565]">
              Adobe emailed the signed copy to the signer. You can also download it from your Acrobat Sign account.
            </p>
          </div>
        )}

        <div className="flex h-[75px] flex-shrink-0 items-center justify-between gap-4 border-t border-[#e5e7eb] px-5">
          <div className="flex items-center gap-[10px]">
            {!signed && (
              <button
                onClick={onConfirmSigned}
                disabled={signing}
                className="inline-flex h-[35px] items-center rounded-[6px] bg-[#155dfc] px-[10px] text-[14px] font-medium leading-5 text-white hover:bg-[#0f4fdc] disabled:opacity-60"
              >
                {signing ? 'Confirming…' : "I've signed the document"}
              </button>
            )}
            <button
              onClick={onClose}
              className="inline-flex h-[35px] items-center rounded-[6px] border border-[#d1d5dc] bg-white px-[10px] text-[14px] font-medium leading-5 text-[#364153] hover:bg-[#f7f7fb]"
            >
              Close
            </button>
          </div>
          <p className="text-[12px] leading-4 text-[#6a6e85]">
            {signed
              ? 'Signed. Avalara is authorized to file and pay direct taxes on your behalf.'
              : 'Fill in and sign the document above. This updates as soon as Acrobat Sign confirms your signature.'}
          </p>
        </div>
      </div>
    </div>
  )
}

// ─── Questionnaire Modal ──────────────────────────────
const QUESTION_ENTITIES: { value: EntityType; label: string }[] = [
  { value: 'corporation', label: 'Corporation' },
  { value: 'llc', label: 'Limited Liability Company' },
  { value: 'partnership', label: 'Partnership' },
  { value: 'sole-proprietorship', label: 'Sole proprietorship' },
]
const QUESTION_RECEIPTS: { value: QuestionnaireAnswers['receipts']; label: string }[] = [
  { value: 'under-100k', label: 'Under $100K' },
  { value: '100k-1m', label: '$100K - $1M' },
  { value: 'over-1m', label: 'Over $1M' },
]

const DottedRule = () => <img src={FIG('q-divider.svg')} alt="" className="block h-px w-full" />

function Question({
  number,
  title,
  required,
  children,
}: {
  number: number
  title: string
  required?: boolean
  children: React.ReactNode
}) {
  return (
    <fieldset className="grid grid-cols-[24px_minmax(0,1fr)] gap-x-3 py-[15px] pr-[10px]">
      <span
        aria-hidden="true"
        className="mt-px flex h-6 w-6 items-center justify-center rounded-full border border-[#dfe0eb] text-[10px] font-semibold leading-4 text-[#4a5565]"
      >
        {number}
      </span>
      <div>
        <legend className="pt-[3px] text-[13px] font-medium leading-5 text-[#101828]">
          {title}
          {required && <span className="ml-1 text-[14px] text-[#fb2c36]">*</span>}
        </legend>
        <div className="mt-[10px]">{children}</div>
      </div>
    </fieldset>
  )
}

function QuestionnaireModal({
  regions,
  initialAnswers,
  onSubmit,
  onClose,
}: {
  regions: Region[]
  initialAnswers: QuestionnaireAnswers
  onSubmit: (answers: QuestionnaireAnswers) => void
  onClose: () => void
}) {
  const [answers, setAnswers] = useState<QuestionnaireAnswers>(initialAnswers)
  const canSubmit = answers.nexus.length > 0 && answers.entity !== ''

  const toggleNexus = (code: string) =>
    setAnswers((prev) => {
      const nexus = prev.nexus.includes(code) ? prev.nexus.filter((c) => c !== code) : [...prev.nexus, code]
      // A physical presence only counts in a region you have nexus in.
      return { ...prev, nexus, presence: prev.presence.filter((c) => nexus.includes(c)) }
    })
  const nexusRegions = regions.filter((r) => answers.nexus.includes(r.code))

  return (
    <Dialog
      titleId="questionnaire-title"
      title="Tax Questionnaire"
      icon={<img src={FIG('doc-icon.svg')} alt="" className="h-4 w-4 flex-shrink-0" />}
      onClose={onClose}
      footer={
        <>
          <button onClick={() => onSubmit(answers)} disabled={!canSubmit} className={D_SAVE}>
            Save
          </button>
          <button onClick={onClose} className={D_CANCEL}>
            Cancel
          </button>
          {!canSubmit && <span className="ml-auto text-[12px] text-[#6a6e85]">Answer questions 1 and 2 to continue.</span>}
        </>
      }
    >
      <div className="px-5 pb-[5px] pt-[18px]">
        <p className="text-[13px] leading-5 text-[#4a4d63]">
          Tell us about your registered regions and we'll suggest the tax form to file for each nexus
        </p>
        <div className="mt-[11px]">
          <DottedRule />
          <Question number={1} title="In which of your registered regions do you have nexus?" required>
            <div className="grid grid-cols-2 gap-[10px]">
              {regions.map((r) => (
                <OptionTile
                  key={r.code}
                  type="checkbox"
                  name="nexus"
                  checked={answers.nexus.includes(r.code)}
                  onChange={() => toggleNexus(r.code)}
                >
                  {r.name}
                </OptionTile>
              ))}
            </div>
          </Question>
          <DottedRule />
          <Question number={2} title="What is your business entity type?" required>
            <div className="grid grid-cols-2 gap-[10px]">
              {QUESTION_ENTITIES.map((o) => (
                <OptionTile
                  key={o.value}
                  type="radio"
                  name="entity"
                  checked={answers.entity === o.value}
                  onChange={() => setAnswers((prev) => ({ ...prev, entity: o.value }))}
                >
                  {o.label}
                </OptionTile>
              ))}
            </div>
          </Question>
          <DottedRule />
          <Question number={3} title="Where do you have a physical presence?">
            <MultiSelect
              id="presence"
              variant="question"
              options={nexusRegions.map((r) => ({ value: r.code, label: r.name }))}
              value={answers.presence}
              onChange={(presence) => setAnswers((prev) => ({ ...prev, presence }))}
              emptyText="Choose your nexus regions in question 1 first."
            />
          </Question>
          <DottedRule />
          <Question number={4} title="What were your gross receipts last fiscal year?">
            <div className="grid grid-cols-[1fr_1fr_1.07fr] gap-[10px]">
              {QUESTION_RECEIPTS.map((o) => (
                <OptionTile
                  key={o.value}
                  type="radio"
                  name="receipts"
                  checked={answers.receipts === o.value}
                  onChange={() => setAnswers((prev) => ({ ...prev, receipts: o.value }))}
                >
                  {o.label}
                </OptionTile>
              ))}
            </div>
          </Question>
        </div>
      </div>
    </Dialog>
  )
}

// ─── New Tax Form Modal ───────────────────────────────
// Pick a registered state and the forms Avalara files for it.
function NewTaxFormModal({
  registrations,
  taxForms,
  initialCode,
  onSave,
  onClose,
}: {
  registrations: Region[]
  taxForms: Record<string, string[]>
  initialCode: string
  onSave: (code: string, forms: string[]) => void
  onClose: () => void
}) {
  const [code, setCode] = useState(initialCode)
  const [forms, setForms] = useState<string[]>(taxForms[initialCode] ?? [])
  const [touched, setTouched] = useState(false)
  const missing = touched && forms.length === 0

  const changeRegistration = (next: string) => {
    setCode(next)
    setForms(taxForms[next] ?? [])
    setTouched(false)
  }
  const save = () => {
    setTouched(true)
    if (forms.length > 0) onSave(code, forms)
  }

  return (
    <Dialog
      titleId="new-tax-form-title"
      title="New Tax Form"
      onClose={onClose}
      footer={
        <>
          <button onClick={save} className={D_SAVE}>
            Save
          </button>
          <button onClick={onClose} className={D_CANCEL}>
            Cancel
          </button>
        </>
      }
    >
      <div className="px-5 pb-[25px] pt-[18px]">
        <p className="text-[13px] leading-5 text-[#2d3145]">
          Direct tax is filed only in the states you are registered in. Choose a registration and the forms to file for it.
        </p>
        <img src={FIG('dotted-divider.svg')} alt="" className="mt-4 block h-px w-full" />
        <div className="mt-[21px] grid grid-cols-[166px_minmax(0,1fr)] items-start gap-y-4">
          <label htmlFor="tax-form-registration" className="pt-2 text-[14px] leading-[18px] text-[#4c526c]">
            Registration
          </label>
          <div className="relative">
            <select
              id="tax-form-registration"
              value={code}
              onChange={(e) => changeRegistration(e.target.value)}
              className={`${FIELD} appearance-none pr-8`}
            >
              {registrations.map((r) => (
                <option key={r.code} value={r.code}>
                  {r.name}
                </option>
              ))}
            </select>
            <img
              src={FIG('select-chevron.svg')}
              alt=""
              className="pointer-events-none absolute right-[13px] top-1/2 h-[5.5px] w-[9.5px] -translate-y-1/2"
            />
          </div>

          <label htmlFor="tax-form-forms" className="flex items-center gap-[5px] pt-[6px] text-[14px] leading-[18px] text-[#4c526c]">
            Registration form
            <span className="text-[20px] font-medium leading-[20.8px] text-[#d6141d]" aria-hidden="true">
              *
            </span>
          </label>
          <div>
            <MultiSelect
              id="tax-form-forms"
              variant="field"
              options={formsForRegion(code).map((f) => ({ value: f.name, label: f.name, hint: f.description }))}
              value={forms}
              onChange={setForms}
              invalid={missing}
            />
            {missing && <p className="mt-1 text-[12px] text-[#d6141d]">Choose at least one form.</p>}
          </div>
        </div>
      </div>
    </Dialog>
  )
}

// ─── Disable Direct Return Filing ─────────────────────
function DisableDirectTaxModal({ onConfirm, onCancel }: { onConfirm: () => void; onCancel: () => void }) {
  return (
    <Dialog
      titleId="disable-title"
      title="Disable Direct Return Filing?"
      onClose={onCancel}
      footer={
        <>
          <button
            onClick={onConfirm}
            className="inline-flex h-[34px] items-center justify-center rounded-[6px] bg-[#d6141d] px-[10px] text-[13px] font-medium text-white hover:bg-[#b8111a]"
          >
            Disable
          </button>
          <button onClick={onCancel} className={D_CANCEL}>
            Cancel
          </button>
        </>
      }
    >
      <p className="px-5 pb-5 pt-[18px] text-[13px] leading-5 text-[#2d3145]">
        Avalara will stop filing direct tax returns for your business, and your FPOA and tax form setups will be removed. You
        can set it up again at any time.
      </p>
    </Dialog>
  )
}

// "More options" (⋯) menu next to the Direct Return Filing heading.
function DirectTaxMoreMenu({ onDisable }: { onDisable: () => void }) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onPointer = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div ref={rootRef} className="relative flex-shrink-0">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="More options for Direct Return Filing"
        className="flex h-7 w-7 items-center justify-center rounded-[6px] border border-[#dfe0eb] bg-white hover:bg-[#f5f6fc]"
      >
        <img src={FIG('more.svg')} alt="" className="h-3 w-3" />
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full z-20 mt-1 w-44 overflow-hidden rounded-[6px] border border-[#e9eaf5] bg-white py-1 shadow-[0_8px_24px_rgba(28,35,62,0.12)]"
        >
          <button
            role="menuitem"
            onClick={() => {
              setOpen(false)
              onDisable()
            }}
            className="block w-full px-3 py-2 text-left text-[13px] text-[#d6141d] hover:bg-[#fdf2f2]"
          >
            Disable
          </button>
        </div>
      )}
    </div>
  )
}

// ─── Business details ─────────────────────────────────
// Address and contact Avalara files under. Prefilled with sample values for the prototype.
interface BusinessDetails {
  address: { line: string; city: string; postalCode: string; country: string }
  person: {
    title: string
    firstName: string
    lastName: string
    email: string
    phoneNumber: string
    taxPayerIdNumber: string
  }
}

const SAMPLE_BUSINESS_DETAILS: BusinessDetails = {
  address: { line: 'line 14', city: 'AL', postalCode: '12227', country: 'US' },
  person: {
    title: 'Mr',
    firstName: 'Dewald',
    lastName: 'Brewis',
    email: 'dewald@gmail.com',
    phoneNumber: '4888999022',
    taxPayerIdNumber: '133456789',
  },
}

const PERSON_TITLES = ['Mr', 'Ms', 'Mrs', 'Dr']
const COUNTRIES = [{ code: 'US', name: 'United States' }]

function BusinessDetailsModal({
  initial,
  onSave,
  onClose,
}: {
  initial: BusinessDetails | null
  onSave: (details: BusinessDetails) => void
  onClose: () => void
}) {
  const [d, setD] = useState<BusinessDetails>(initial ?? SAMPLE_BUSINESS_DETAILS)
  const [touched, setTouched] = useState(false)
  const setAddress = (k: keyof BusinessDetails['address'], v: string) => setD((p) => ({ ...p, address: { ...p.address, [k]: v } }))
  const setPerson = (k: keyof BusinessDetails['person'], v: string) => setD((p) => ({ ...p, person: { ...p.person, [k]: v } }))

  // Every field is optional; a filled-in field still has to be in the right format.
  const errors: Record<string, string> = {}
  const zip = d.address.postalCode.trim()
  const email = d.person.email.trim()
  const phone = d.person.phoneNumber.replace(/\D/g, '')
  const tin = d.person.taxPayerIdNumber.replace(/\D/g, '')
  if (zip && !/^\d{5}(-\d{4})?$/.test(zip)) errors.postalCode = 'Enter a 5-digit ZIP code.'
  if (email && !/^\S+@\S+\.\S+$/.test(email)) errors.email = 'Enter a valid email address.'
  if (phone && phone.length !== 10) errors.phoneNumber = 'Enter a 10-digit phone number.'
  if (tin && tin.length !== 9) errors.taxPayerIdNumber = 'Enter the 9-digit taxpayer ID number.'
  const err = (k: string) => (touched ? errors[k] : undefined)

  const save = () => {
    setTouched(true)
    if (Object.keys(errors).length === 0) onSave(d)
  }

  const label = 'flex items-center gap-[5px] pt-2 text-[14px] leading-[18px] text-[#4c526c]'
  const field = (id: string, text: string, control: React.ReactNode) => (
    <>
      <label htmlFor={`bd-${id}`} className={label}>
        {text}
      </label>
      <div>
        {control}
        {err(id) && (
          <p id={`bd-${id}-error`} className="mt-1 text-[12px] text-[#d6141d]">
            {err(id)}
          </p>
        )}
      </div>
    </>
  )
  const input = (id: string, value: string, onChange: (v: string) => void, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <input
      id={`bd-${id}`}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-invalid={!!err(id)}
      aria-describedby={err(id) ? `bd-${id}-error` : undefined}
      className={`${FIELD} ${err(id) ? 'border-[#d6141d]' : ''}`}
      {...extra}
    />
  )
  const select = (id: string, value: string, onChange: (v: string) => void, options: { value: string; label: string }[]) => (
    <div className="relative">
      <select id={`bd-${id}`} value={value} onChange={(e) => onChange(e.target.value)} className={`${FIELD} appearance-none pr-8`}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <img
        src={FIG('select-chevron.svg')}
        alt=""
        className="pointer-events-none absolute right-[13px] top-1/2 h-[5.5px] w-[9.5px] -translate-y-1/2"
      />
    </div>
  )
  const heading = (text: string) => (
    <h3 className="col-span-2 border-b border-[#e9eaf5] pb-2 text-[12px] font-semibold uppercase tracking-[0.4px] text-[#282b3d]">
      {text}
    </h3>
  )

  return (
    <Dialog
      titleId="business-details-title"
      title="Business details"
      width="w-[620px]"
      onClose={onClose}
      footer={
        <>
          <button onClick={save} className={D_SAVE}>
            Save
          </button>
          <button onClick={onClose} className={D_CANCEL}>
            Cancel
          </button>
        </>
      }
    >
      <div className="px-5 pb-[25px] pt-[18px]">
        <p className="text-[13px] leading-5 text-[#2d3145]">
          Avalara files your returns under this address and contact. All fields are optional.
        </p>
        <div className="mt-5 grid grid-cols-[166px_minmax(0,1fr)] items-start gap-x-4 gap-y-4">
          {heading('Address')}
          {field('line', 'Address line', input('line', d.address.line, (v) => setAddress('line', v), { autoComplete: 'address-line1' }))}
          {field('city', 'City', input('city', d.address.city, (v) => setAddress('city', v), { autoComplete: 'address-level2' }))}
          {field(
            'postalCode',
            'ZIP code',
            input('postalCode', d.address.postalCode, (v) => setAddress('postalCode', v), { inputMode: 'numeric', autoComplete: 'postal-code' }),
          )}
          {field(
            'country',
            'Country',
            select('country', d.address.country, (v) => setAddress('country', v), COUNTRIES.map((c) => ({ value: c.code, label: c.name }))),
          )}

          <div className="col-span-2 h-1" aria-hidden="true" />
          {heading('Personal details')}
          {field(
            'title',
            'Title',
            <div className="w-[120px]">
              {select('title', d.person.title, (v) => setPerson('title', v), PERSON_TITLES.map((t) => ({ value: t, label: t })))}
            </div>,
          )}
          {field('firstName', 'First name', input('firstName', d.person.firstName, (v) => setPerson('firstName', v), { autoComplete: 'given-name' }))}
          {field('lastName', 'Last name', input('lastName', d.person.lastName, (v) => setPerson('lastName', v), { autoComplete: 'family-name' }))}
          {field('email', 'Email', input('email', d.person.email, (v) => setPerson('email', v), { type: 'email', autoComplete: 'email' }))}
          {field(
            'phoneNumber',
            'Phone number',
            input('phoneNumber', d.person.phoneNumber, (v) => setPerson('phoneNumber', v), { type: 'tel', autoComplete: 'tel' }),
          )}
          {field(
            'taxPayerIdNumber',
            'Taxpayer ID number',
            input('taxPayerIdNumber', d.person.taxPayerIdNumber, (v) => setPerson('taxPayerIdNumber', v), { inputMode: 'numeric' }),
          )}
        </div>
      </div>
    </Dialog>
  )
}

// ─── Per-form questionnaire ───────────────────────────
// Each tax form asks its own questions, picked by the kind of return it is.
type FormKind = 'corporate' | 'llc' | 'partnership' | 'individual' | 'privilege' | 'withholding' | 'estimated'

type FormQuestion = {
  id: string
  label: string
  type: 'text' | 'number' | 'date' | 'select' | 'yesno'
  options?: string[]
  hint?: string
}

const FORM_QUESTIONS: Record<FormKind, FormQuestion[]> = {
  corporate: [
    { id: 'federalIncome', label: 'Federal taxable income (USD)', type: 'number' },
    { id: 'apportionment', label: 'Apportionment method', type: 'select', options: ['Single sales factor', 'Three-factor formula', 'Separate accounting'] },
    { id: 'inStateSales', label: 'Sales in this state (%)', type: 'number' },
    { id: 'consolidated', label: 'Filing as part of a consolidated group?', type: 'yesno' },
  ],
  llc: [
    { id: 'classification', label: 'Federal tax classification', type: 'select', options: ['Disregarded entity', 'Partnership', 'C corporation', 'S corporation'] },
    { id: 'members', label: 'Number of members', type: 'number' },
    { id: 'grossReceipts', label: 'Gross receipts in this state (USD)', type: 'number' },
  ],
  partnership: [
    { id: 'partners', label: 'Number of partners', type: 'number' },
    { id: 'nonresident', label: 'Any nonresident partners?', type: 'yesno' },
    { id: 'composite', label: 'Filing a composite return for nonresident partners?', type: 'yesno' },
  ],
  individual: [
    { id: 'filingStatus', label: 'Filing status', type: 'select', options: ['Single', 'Married filing jointly', 'Married filing separately', 'Head of household'] },
    { id: 'residency', label: 'Residency in this state', type: 'select', options: ['Full-year resident', 'Part-year resident', 'Nonresident'] },
    { id: 'agi', label: 'Federal adjusted gross income (USD)', type: 'number' },
  ],
  privilege: [
    { id: 'netWorth', label: 'Net worth at year end (USD)', type: 'number' },
    { id: 'taxYearStart', label: 'Tax year start date', type: 'date' },
    { id: 'firstYear', label: 'Is this the first year filing in this state?', type: 'yesno' },
  ],
  withholding: [
    { id: 'employees', label: 'Employees working in this state', type: 'number' },
    { id: 'wages', label: 'Total wages paid in this state (USD)', type: 'number' },
    { id: 'frequency', label: 'Filing frequency', type: 'select', options: ['Monthly', 'Quarterly', 'Annually'] },
  ],
  estimated: [
    { id: 'expectedLiability', label: 'Expected tax for the year (USD)', type: 'number' },
    { id: 'priorYearTax', label: 'Prior-year tax (USD)', type: 'number' },
    { id: 'schedule', label: 'Payment schedule', type: 'select', options: ['Quarterly', 'Annually'] },
  ],
}

const formKindFor = (code: string, form: string): FormKind => {
  const description = formsForRegion(code).find((f) => f.name === form)?.description ?? ''
  if (description.includes('privilege')) return 'privilege'
  if (description.includes('withholding')) return 'withholding'
  if (description.includes('Estimated')) return 'estimated'
  if (description.includes('LLC')) return 'llc'
  if (description.includes('Partnership')) return 'partnership'
  if (description.includes('Individual')) return 'individual'
  return 'corporate'
}

// Answers keyed by "STATE:Form name", then by question id.
type FormAnswers = Record<string, Record<string, string>>
type FilingBasis = 'Cash' | 'Accrual'
// Sample basis for the prototype: picked at random but fixed per form, so it doesn't change between renders.
const basisFor = (key: string): FilingBasis => {
  let h = 0
  for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return h % 2 ? 'Cash' : 'Accrual'
}
const formAnswerKey = (code: string, form: string) => `${code}:${form}`
const isFormAnswered = (answers: FormAnswers, code: string, form: string) => {
  const a = answers[formAnswerKey(code, form)]
  return !!a && FORM_QUESTIONS[formKindFor(code, form)].every((q) => (a[q.id] ?? '').trim() !== '')
}

function FormQuestionnaireModal({
  row,
  answers,
  initialForm,
  onSave,
  onClose,
}: {
  row: NexusRow
  initialForm?: string
  answers: FormAnswers
  onSave: (updates: FormAnswers) => void
  onClose: () => void
}) {
  // Open on the form whose link was clicked, else the first form that still needs answers.
  const [form, setForm] = useState(
    () => initialForm ?? row.forms.find((f) => !isFormAnswered(answers, row.stateCode, f)) ?? row.forms[0],
  )
  // Drafts for every form touched while the dialog is open.
  const [drafts, setDrafts] = useState<FormAnswers>(() =>
    Object.fromEntries(row.forms.map((f) => [formAnswerKey(row.stateCode, f), { ...(answers[formAnswerKey(row.stateCode, f)] ?? {}) }])),
  )
  const key = formAnswerKey(row.stateCode, form)
  const draft = drafts[key] ?? {}
  const setAnswer = (id: string, value: string) => setDrafts((p) => ({ ...p, [key]: { ...p[key], [id]: value } }))
  const kind = formKindFor(row.stateCode, form)
  const description = formsForRegion(row.stateCode).find((f) => f.name === form)?.description
  const label = 'flex items-center pt-2 text-[14px] leading-[18px] text-[#4c526c]'

  const control = (q: FormQuestion) => {
    const id = `fq-${q.id}`
    const value = draft[q.id] ?? ''
    if (q.type === 'yesno')
      return (
        <div role="radiogroup" aria-labelledby={`${id}-label`} className="flex gap-2">
          {['Yes', 'No'].map((opt) => (
            <div key={opt} className="w-[110px]">
              <OptionTile type="radio" name={id} checked={value === opt} onChange={() => setAnswer(q.id, opt)}>
                {opt}
              </OptionTile>
            </div>
          ))}
        </div>
      )
    if (q.type === 'select')
      return (
        <div className="relative">
          <select id={id} value={value} onChange={(e) => setAnswer(q.id, e.target.value)} className={`${FIELD} appearance-none pr-8`}>
            <option value="">Select</option>
            {q.options!.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
          <img
            src={FIG('select-chevron.svg')}
            alt=""
            className="pointer-events-none absolute right-[13px] top-1/2 h-[5.5px] w-[9.5px] -translate-y-1/2"
          />
        </div>
      )
    return (
      <input
        id={id}
        type={q.type === 'date' ? 'date' : 'text'}
        inputMode={q.type === 'number' ? 'decimal' : undefined}
        value={value}
        onChange={(e) => setAnswer(q.id, q.type === 'number' ? e.target.value.replace(/[^\d.,]/g, '') : e.target.value)}
        className={FIELD}
      />
    )
  }

  return (
    <Dialog
      titleId="form-questionnaire-title"
      title={`Questionnaire · ${row.state}`}
      width="w-[620px]"
      onClose={onClose}
      footer={
        <>
          <button onClick={() => onSave(drafts)} className={D_SAVE}>
            Save
          </button>
          <button onClick={onClose} className={D_CANCEL}>
            Cancel
          </button>
        </>
      }
    >
      <div className="px-5 pb-[25px] pt-[18px]">
        <p className="text-[13px] leading-5 text-[#2d3145]">
          Answer these for each form so Avalara can prepare the return. Pick a form to see its questions.
        </p>
        <div className="mt-5 grid grid-cols-[200px_minmax(0,1fr)] items-start gap-x-4 gap-y-4">
          <label htmlFor="fq-form" className={`${label} gap-[5px]`}>
            Form
            <span className="text-[20px] font-medium leading-[20.8px] text-[#d6141d]" aria-hidden="true">
              *
            </span>
          </label>
          <div>
            <div className="relative">
              <select id="fq-form" value={form} onChange={(e) => setForm(e.target.value)} className={`${FIELD} appearance-none pr-8`}>
                {row.forms.map((f) => (
                  <option key={f} value={f}>
                    {f}
                    {isFormAnswered(drafts, row.stateCode, f) ? ' (answered)' : ''}
                  </option>
                ))}
              </select>
              <img
                src={FIG('select-chevron.svg')}
                alt=""
                className="pointer-events-none absolute right-[13px] top-1/2 h-[5.5px] w-[9.5px] -translate-y-1/2"
              />
            </div>
            {description && <p className="mt-1 text-[12px] text-[#6a6e85]">{description}</p>}
          </div>

          <div className="col-span-2 border-b border-[#e9eaf5] pb-2 pt-1 text-[12px] font-semibold uppercase tracking-[0.4px] text-[#282b3d]">
            Questions for {form}
          </div>
          {FORM_QUESTIONS[kind].map((q) => (
            <React.Fragment key={`${form}-${q.id}`}>
              <label id={`fq-${q.id}-label`} htmlFor={q.type === 'yesno' ? undefined : `fq-${q.id}`} className={label}>
                {q.label}
              </label>
              <div>{control(q)}</div>
            </React.Fragment>
          ))}
        </div>
      </div>
    </Dialog>
  )
}

// ─── Setup progress card ──────────────────────────────
// Blue header with the progress bar, then one row per step. It stays on the page,
// in the same form, after every step is done.
type StepButton = { label: string; onClick: () => void; variant: 'primary' | 'secondary' }

// Short labels for the completed-step badges shown when the card is collapsed.
const STEP_BADGES = ['Registrations', 'Business details', 'Avalara', 'FPOA', 'Bank', 'Tax forms']

function SetupProgressCard({ done, buttons }: { done: boolean[]; buttons: Partial<Record<number, StepButton>> }) {
  // Optional steps don't count towards completion or hold up the next step.
  const required = done.map((_, i) => !SETUP_STEPS[i]?.optional)
  const total = required.filter(Boolean).length
  const doneCount = done.filter((d, i) => d && required[i]).length
  const current = done.findIndex((d, i) => !d && required[i])
  const allDone = current === -1
  // Can be collapsed at any time; it also collapses on its own once every step is done.
  const [expanded, setExpanded] = useState(!allDone)
  useEffect(() => {
    setExpanded(!allDone)
  }, [allDone])
  const showSteps = expanded
  // The next step gets the solid button; secondary shortcuts show whenever they're available.
  const visibleButton = (i: number) => {
    const candidate = done[i] ? undefined : buttons[i]
    return candidate && (candidate.variant === 'secondary' || i === current) ? candidate : undefined
  }
  return (
    <section aria-labelledby="setup-progress-heading">
      <div className="flex h-[77px] items-start justify-between rounded-t-[12px] bg-[#2762D9] pl-4 pr-5 pt-[15px]">
        <h2 id="setup-progress-heading" className="text-[16px] font-semibold leading-6 text-white">
          Setup progress
        </h2>
        <div className="flex items-center gap-[14px] pt-1">
          <span
            role="progressbar"
            aria-label="Setup progress"
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={doneCount}
            className="relative h-2 w-16 overflow-hidden rounded-full bg-[#154B97]"
          >
            <span
              className="absolute inset-y-0 left-0 rounded-full bg-[#4CCE9A] transition-all duration-300"
              style={{ width: `max(8px, ${(doneCount / total) * 100}%)` }}
            />
          </span>
          <span className="text-[12px] font-medium tabular-nums text-white">
            {doneCount}/{total} Completed
          </span>
          <button
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={expanded}
            aria-controls="setup-progress-steps"
            className="inline-flex items-center gap-1 border-l border-white/30 pl-[14px] text-[12px] font-medium text-white hover:text-white/80"
          >
            {expanded ? 'Hide steps' : 'Show all steps'}
            <svg
              viewBox="0 0 24 24"
              className={`h-3.5 w-3.5 fill-current transition-transform duration-200 ${expanded ? 'rotate-180' : ''}`}
              aria-hidden="true"
            >
              <path d="M7.41 8.59 12 13.17l4.59-4.58L18 10l-6 6-6-6z" />
            </svg>
          </button>
        </div>
      </div>
      {/* Collapsed: one badge per step; the next step stays one click away */}
      {!showSteps && (
        <ul
          aria-label="Setup steps"
          className="relative -mt-[22px] flex flex-wrap items-center gap-2 rounded-[12px] border border-[#E3E7EF] bg-white px-4 py-[14px] shadow-[0_2px_6px_rgba(28,35,62,0.04)]"
        >
          {STEP_BADGES.map((label, i) => {
            const chip = 'inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-[12px] font-medium'
            if (done[i])
              return (
                <li key={label} className={`${chip} bg-[#f0fcf7] text-[#197B55]`}>
                  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 fill-current" aria-hidden="true">
                    <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41L9 16.17z" />
                  </svg>
                  {label}
                  <span className="sr-only"> (completed)</span>
                </li>
              )
            const button = visibleButton(i)
            if (!button)
              return (
                <li key={label} className={`${chip} bg-[#f5f6fc] font-normal text-[#71758f]`}>
                  {label}
                  <span className="sr-only"> (not started)</span>
                </li>
              )
            const isNext = button.variant === 'primary'
            return (
              <li key={label}>
                <button
                  onClick={button.onClick}
                  className={
                    isNext
                      ? `${chip} bg-[#2762D9] text-white hover:bg-[#1f55c2]`
                      : `${chip} border border-[#d1d1db] bg-white text-[#282b3d] hover:bg-[#f7f7fb]`
                  }
                >
                  {isNext && <span className="font-normal text-white/80">Next</span>}
                  {button.label}
                  {isNext && (
                    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 fill-current" aria-hidden="true">
                      <path d="M10 6 8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z" />
                    </svg>
                  )}
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {showSteps && (
      <ol
        id="setup-progress-steps"
        className="relative -mt-[22px] space-y-2 rounded-[12px] border border-[#E3E7EF] bg-white p-4 shadow-[0_2px_6px_rgba(28,35,62,0.04)]"
      >
        {SETUP_STEPS.map((step, i) => {
          const isDone = done[i]
          const button = visibleButton(i)
          const highlight = i === current && button?.variant === 'primary'
          return (
            <li
              key={step.short}
              className={`flex items-center gap-3 rounded-[10px] border px-3 py-2 ${
                highlight ? 'border-[#EDEDF7] bg-[#FAFAFF]' : 'border-transparent'
              }`}
            >
              <span className="relative h-5 w-5 flex-shrink-0 self-start">
                {isDone ? (
                  <img src={FIG('step-done.svg')} alt="" className="absolute inset-0 h-5 w-5" />
                ) : (
                  <img src={FIG('step-todo.svg')} alt="" className="absolute -inset-[0.75px] h-[21.5px] w-[21.5px] max-w-none" />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="text-[13px] font-medium leading-5 text-[#282b3d]">
                  {step.short}
                  {step.optional && (
                    <span className="ml-2 rounded-[4px] bg-[#f0f1fa] px-1.5 py-px text-[11px] font-medium text-[#6a6e85]">Optional</span>
                  )}
                  <span className="sr-only">{isDone ? ' (completed)' : ' (not completed)'}</span>
                </h3>
                <p className="mt-[3px] max-w-[483px] text-[12px] leading-[19.2px] text-[#6a6e85]">{step.description}</p>
              </div>
              {button && (
                <button onClick={button.onClick} className={`mr-2 ${button.variant === 'primary' ? STEP_PRIMARY : STEP_SECONDARY}`}>
                  {button.label}
                </button>
              )}
            </li>
          )
        })}
      </ol>
      )}
    </section>
  )
}

// ─── Direct tax returns ───────────────────────────────
// One return per tax form and filing year, generated by Avalara.
interface DirectTaxReturn {
  id: string
  stateCode: string
  state: string
  form: string
  filingYear: string
  dueDate: string
  filedOn: string
  generatedBy: string
  status: 'Draft' | 'Filed'
}

type NoticeStatus = 'Sent to Avalara' | 'Acknowledged by Avalara' | 'Addressed by Avalara'

interface TaxNotice {
  id: string
  title: string
  reason: string
  createdAt: Date
  status: NoticeStatus
}

const NOTICE_STATUS_STYLE: Record<NoticeStatus, string> = {
  'Sent to Avalara': 'bg-[#eef4ff] text-[#2762D9]',
  'Acknowledged by Avalara': 'bg-[#fcf6f0] text-[#9e4b03]',
  'Addressed by Avalara': 'bg-[#f0fcf7] text-[#197B55]',
}

// Sample history on filed returns, so the list shows each status Avalara reports.
function sampleNoticesFor(r: DirectTaxReturn): TaxNotice[] {
  if (r.status !== 'Filed') return []
  return [
    {
      id: `${r.id}:sample-1`,
      title: 'Notice of proposed adjustment',
      reason: 'Reported income differs from the amount on file with the state.',
      createdAt: new Date(2026, 5, 12),
      status: 'Addressed by Avalara',
    },
    {
      id: `${r.id}:sample-2`,
      title: 'Request for supporting documents',
      reason: 'The state asked for apportionment workpapers for the filing year.',
      createdAt: new Date(2026, 10, 18),
      status: 'Acknowledged by Avalara',
    },
  ]
}

// Side panel that slides in from the right, over a dimmed page.
function SidePanel({
  title,
  titleId,
  onClose,
  footer,
  children,
}: {
  title: React.ReactNode
  titleId: string
  onClose: () => void
  footer?: React.ReactNode
  children: React.ReactNode
}) {
  const [shown, setShown] = useState(false)
  useEffect(() => {
    const raf = requestAnimationFrame(() => setShown(true))
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    return () => {
      cancelAnimationFrame(raf)
      document.removeEventListener('keydown', onKey)
    }
  }, [onClose])

  return (
    <div className="fixed inset-0 z-50">
      <div
        aria-hidden="true"
        onClick={onClose}
        className={`absolute inset-0 bg-[#1c233e]/40 transition-opacity duration-200 ${shown ? 'opacity-100' : 'opacity-0'}`}
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`absolute inset-y-0 right-0 flex w-[480px] max-w-full flex-col bg-white shadow-[-16px_0_48px_rgba(15,23,42,0.18)] transition-transform duration-200 ease-out ${
          shown ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        <div className="flex h-[56px] flex-shrink-0 items-center gap-2 border-b border-[#EBEAF2] bg-[#F7F7FE] pl-5 pr-3">
          <h2 id={titleId} className="min-w-0 flex-1 text-[16px] font-semibold leading-6 text-[#101828]">
            {title}
          </h2>
          <button
            onClick={onClose}
            aria-label="Close"
            className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-[4px] hover:bg-[#ececf7]"
          >
            <img src={FIG('dialog-close.svg')} alt="" className="h-[9.2px] w-[9.2px]" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
        {footer && <div className="flex h-[68px] flex-shrink-0 items-center gap-[10px] border-t border-[#EBEAF2] px-5">{footer}</div>}
      </aside>
    </div>
  )
}

function ManageNoticesModal({
  taxReturn,
  notices,
  onCreateNotice,
  onClose,
}: {
  taxReturn: DirectTaxReturn
  notices: TaxNotice[]
  onCreateNotice: () => void
  onClose: () => void
}) {
  const fmt = (d: Date) => d.toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: 'numeric' })
  return (
    <SidePanel
      titleId="manage-notices-title"
      title="Manage Notices"
      onClose={onClose}
      footer={
        <>
          <button onClick={onCreateNotice} className={D_SAVE}>
            Create tax notice
          </button>
          <button onClick={onClose} className={D_CANCEL}>
            Close
          </button>
        </>
      }
    >
      <div className="px-5 py-4">
        <p className="text-[13px] leading-5 text-[#2d3145]">
          Notices sent to Avalara for{' '}
          <span className="font-medium">
            {taxReturn.form}, {taxReturn.state}
          </span>
        </p>
        <p className="text-[12px] leading-[18px] text-[#6a6e85]">Filing year {taxReturn.filingYear}</p>
        {notices.length === 0 ? (
          <p className="mt-6 rounded-[8px] border border-dashed border-[#D7D5E2] px-4 py-8 text-center text-[13px] text-[#6a6e85]">
            No notices sent to Avalara for this return yet.
          </p>
        ) : (
          <ul className="mt-4 flex flex-col gap-2.5" aria-label="Notices">
            {notices.map((n) => (
              <li key={n.id} className="rounded-[8px] border border-[#e9eaf5] px-4 py-3">
                <div className="flex items-start justify-between gap-3">
                  <p className="min-w-0 text-[13px] font-medium leading-5 text-[#222536]">{n.title}</p>
                  <span
                    className={`flex-shrink-0 rounded-[4px] px-2 py-0.5 text-[12px] font-medium leading-5 ${NOTICE_STATUS_STYLE[n.status]}`}
                  >
                    {n.status}
                  </span>
                </div>
                <p className="mt-1 text-[12px] leading-[18px] text-[#4a5565]">{n.reason}</p>
                <p className="mt-2 text-[12px] leading-4 text-[#6a6e85]">Sent on {fmt(n.createdAt)}</p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </SidePanel>
  )
}

function returnsFor(rows: NexusRow[], filedOn: Record<string, string> = {}): DirectTaxReturn[] {
  return rows
    .flatMap((row) =>
    row.forms.flatMap((form) => [
      {
        id: `${row.stateCode}:${form}:2026`,
        stateCode: row.stateCode,
        state: row.state,
        form,
        filingYear: '01/01/2026 - 12/31/2026',
        dueDate: '04/15/2027',
        filedOn: '',
        generatedBy: 'Avalara',
        status: 'Draft' as const,
      },
      {
        id: `${row.stateCode}:${form}:2025`,
        stateCode: row.stateCode,
        state: row.state,
        form,
        filingYear: '01/01/2025 - 12/31/2025',
        dueDate: '04/15/2026',
        filedOn: '04/02/2026',
        generatedBy: 'Avalara',
        status: 'Filed' as const,
      },
    ]),
    )
    .map((r) => (filedOn[r.id] ? { ...r, status: 'Filed' as const, filedOn: filedOn[r.id] } : r))
}

// ⋯ menu on each return row.
function ReturnRowMenu({
  label,
  onCreateNotice,
  onManageNotices,
  onFile,
}: {
  label: string
  onCreateNotice: () => void
  onManageNotices: () => void
  onFile?: () => void
}) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onPointer = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div ref={rootRef} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`More options for ${label}`}
        className="flex h-7 w-7 items-center justify-center rounded-[6px] border border-[#dfe0eb] bg-white hover:bg-[#f5f6fc]"
      >
        <img src={FIG('more.svg')} alt="" className="h-3 w-3" />
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full z-20 mt-1 w-44 overflow-hidden rounded-[6px] border border-[#e9eaf5] bg-white py-1 shadow-[0_8px_24px_rgba(28,35,62,0.12)]"
        >
          <button
            role="menuitem"
            onClick={() => {
              setOpen(false)
              onCreateNotice()
            }}
            className="block w-full px-3 py-2 text-left text-[13px] text-[#222536] hover:bg-[#f5f6fc]"
          >
            Create tax notice
          </button>
          <button
            role="menuitem"
            onClick={() => {
              setOpen(false)
              onManageNotices()
            }}
            className="block w-full px-3 py-2 text-left text-[13px] text-[#222536] hover:bg-[#f5f6fc]"
          >
            Manage notices
          </button>
          {onFile && (
            <button
              role="menuitem"
              onClick={() => {
                setOpen(false)
                onFile()
              }}
              className="block w-full border-t border-[#f0f1fa] px-3 py-2 text-left text-[13px] text-[#222536] hover:bg-[#f5f6fc]"
            >
              File return ({usd(PRICE_PER_FILING)})
            </button>
          )}
        </div>
      )}
    </div>
  )
}

function CreateTaxNoticeModal({
  taxReturn,
  onSave,
  onClose,
}: {
  taxReturn: DirectTaxReturn
  onSave: (notice: { title: string; reason: string }) => void
  onClose: () => void
}) {
  const [title, setTitle] = useState('')
  const [reason, setReason] = useState('')
  const [touched, setTouched] = useState(false)
  const titleMissing = touched && !title.trim()
  const reasonMissing = touched && !reason.trim()
  const save = () => {
    setTouched(true)
    if (title.trim() && reason.trim()) onSave({ title: title.trim(), reason: reason.trim() })
  }
  const label = 'flex items-center gap-[5px] pt-2 text-[14px] leading-[18px] text-[#4c526c]'
  const star = (
    <span className="text-[20px] font-medium leading-[20.8px] text-[#d6141d]" aria-hidden="true">
      *
    </span>
  )

  return (
    <Dialog
      titleId="tax-notice-title"
      title="Create Tax Notice"
      onClose={onClose}
      footer={
        <>
          <button onClick={save} className={D_SAVE}>
            Save
          </button>
          <button onClick={onClose} className={D_CANCEL}>
            Cancel
          </button>
        </>
      }
    >
      <div className="px-5 pb-[25px] pt-[18px]">
        <p className="text-[13px] leading-5 text-[#2d3145]">
          Record a notice received from the tax authority for{' '}
          <span className="font-medium">
            {taxReturn.form} ({taxReturn.filingYear})
          </span>
          .
        </p>
        <img src={FIG('dotted-divider.svg')} alt="" className="mt-4 block h-px w-full" />
        <div className="mt-[21px] grid grid-cols-[166px_minmax(0,1fr)] items-start gap-y-4">
          <label htmlFor="notice-title" className={label}>
            Title
            {star}
          </label>
          <div>
            <input
              id="notice-title"
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              aria-invalid={titleMissing}
              placeholder="e.g. Notice of proposed adjustment"
              className={`${FIELD} placeholder:text-[#aeb1c2] ${titleMissing ? 'border-[#d6141d]' : ''}`}
            />
            {titleMissing && <p className="mt-1 text-[12px] text-[#d6141d]">Enter a title.</p>}
          </div>

          <label htmlFor="notice-reason" className={label}>
            Notice reason
            {star}
          </label>
          <div>
            <textarea
              id="notice-reason"
              rows={4}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              aria-invalid={reasonMissing}
              placeholder="Why the notice was issued"
              className={`w-full resize-y rounded-[6px] border bg-white px-[11px] py-2 text-[14px] leading-5 text-[#202432] placeholder:text-[#aeb1c2] hover:border-[#b9bccb] ${
                reasonMissing ? 'border-[#d6141d]' : 'border-[#D1D1DB]'
              }`}
            />
            {reasonMissing && <p className="mt-1 text-[12px] text-[#d6141d]">Enter the notice reason.</p>}
          </div>
        </div>
      </div>
    </Dialog>
  )
}

// ─── Zoho Books module shell (outside Settings) ───────
// Line icons for the module sidebar and top bar.
const ICON_PATHS: Record<string, string> = {
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1v-9.5Z',
  items: 'M4 8h16l-1.2 11.1a1 1 0 0 1-1 .9H6.2a1 1 0 0 1-1-.9L4 8Zm4 0V6a4 4 0 0 1 8 0v2M4 12h16',
  inventory: 'M4 5h4l2 4h8l-2 7H8L4 5Zm5 15a1 1 0 1 0 0-2 1 1 0 0 0 0 2Zm7 0a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z',
  sales: 'M3 4h2l2.2 10.2a1 1 0 0 0 1 .8h8.9a1 1 0 0 0 1-.8L20 7H6m3 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2Zm8 0a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z',
  purchases: 'M6 8h12l1 12H5L6 8Zm3 0V6a3 3 0 0 1 6 0v2',
  time: 'M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm0-12v4l2.5 2.5M10 2h4',
  banking: 'M3 9 12 4l9 5M5 10v8m4.7-8v8m4.6-8v8M19 10v8M3 20h18',
  filing: 'M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Zm7 0v5h5M9.5 16.5l5-5m-4.5.5h.01m3.99 4h.01',
  accountant: 'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 10c0-3.9 3.1-7 7-7m4 3 1.5 1.5L20 16',
  reports: 'M5 20V10m5 10V4m5 16v-7m5 7V8',
  documents: 'M3 6a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6Z',
  rocket: 'M14 4c3-1 6-1 6-1s0 3-1 6l-6 6-4-4 5-7Zm-5 7-4 1 3 3m4 4 1-4-3-3m2 8-2-2M5 19l2-2',
  history: 'M4 12a8 8 0 1 0 2.3-5.6L4 8.7M4 4v4.7h4.7M12 8v4l3 2',
  search: 'M10.5 18a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15Zm5.3-2.2L21 21',
  users: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm-6 9c0-3.3 2.7-6 6-6s6 2.7 6 6m1-9a3 3 0 1 0 0-6m2 15c0-2.6-1.4-4.8-3.5-5.6',
  bell: 'M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15L6 16Zm4 4h4',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7.4-1.5 1.6 1.2-2 3.4-1.9-.7a7.6 7.6 0 0 1-2 1.2L14.8 21h-4l-.3-2.4a7.6 7.6 0 0 1-2-1.2l-1.9.7-2-3.4 1.6-1.2a7.7 7.7 0 0 1 0-3L4.6 9.3l2-3.4 1.9.7a7.6 7.6 0 0 1 2-1.2L10.8 3h4l.3 2.4a7.6 7.6 0 0 1 2 1.2l1.9-.7 2 3.4-1.6 1.2a7.7 7.7 0 0 1 0 3Z',
  chevron: 'M9 6l6 6-6 6',
  plus: 'M12 5v14M5 12h14',
}

function LineIcon({ name, className = 'h-5 w-5' }: { name: string; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={`${className} flex-shrink-0 fill-none stroke-current`}
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={ICON_PATHS[name]} />
    </svg>
  )
}

const BOOKS_NAV: { label: string; icon: string; expandable?: boolean; children?: string[] }[] = [
  { label: 'Home', icon: 'home' },
  { label: 'Items', icon: 'items', expandable: true },
  { label: 'Inventory', icon: 'inventory', expandable: true },
  { label: 'Sales', icon: 'sales', expandable: true },
  { label: 'Purchases', icon: 'purchases', expandable: true },
  { label: 'Time Tracking', icon: 'time', expandable: true },
  { label: 'Banking', icon: 'banking' },
  { label: 'Filing & Compliance', icon: 'filing', expandable: true, children: ['Direct Return Filing'] },
  { label: 'Accountant', icon: 'accountant', expandable: true },
  { label: 'Reports', icon: 'reports' },
  { label: 'Documents', icon: 'documents' },
]

type ModulePage = 'home' | 'returns'

function BooksShell({
  headerSlot,
  onOpenSettings,
  page,
  onNavigate,
  children,
}: {
  headerSlot?: React.ReactNode
  onOpenSettings: () => void
  page: ModulePage
  onNavigate: (page: ModulePage) => void
  children: React.ReactNode
}) {
  return (
    <div className="flex h-screen flex-col bg-white font-['Inter',sans-serif] text-[#21263c]">
      {/* Top bar */}
      <header className="flex h-12 flex-shrink-0 items-center gap-4 bg-[#21263c] pr-4 text-white">
        <div className="flex h-full w-[220px] flex-shrink-0 items-center gap-2.5 bg-[#1b1f31] px-4">
          <img src={FIG('logo.svg')} alt="" className="h-6 w-6 brightness-0 invert" />
          <span className="text-[18px] font-medium">Books</span>
        </div>
        <button aria-label="Recent activity" className="text-white/80 hover:text-white">
          <LineIcon name="history" />
        </button>
        <label className="flex h-9 w-[300px] items-center gap-2 rounded-[6px] border border-white/15 bg-white/5 px-3">
          <LineIcon name="search" className="h-4 w-4 text-white/70" />
          <input
            aria-label="Search"
            placeholder="Search in Customers ( / )"
            className="min-w-0 flex-1 border-0 bg-transparent text-[13px] text-white outline-none placeholder:text-white/50 focus-visible:outline-none"
          />
        </label>
        <div className="ml-auto flex items-center gap-4">
          {headerSlot}
          <button className="flex items-center gap-1 text-[14px] text-white">
            US - Corporation
            <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true">
              <path d="M7.41 8.59 12 13.17l4.59-4.58L18 10l-6 6-6-6z" />
            </svg>
          </button>
          <span className="h-5 w-px bg-white/20" aria-hidden="true" />
          <button aria-label="Create new" className="flex h-8 w-8 items-center justify-center rounded-[6px] bg-[#408dfb] hover:bg-[#2f7cf0]">
            <LineIcon name="plus" className="h-4 w-4" />
          </button>
          <button aria-label="Users" className="text-white/80 hover:text-white">
            <LineIcon name="users" />
          </button>
          <button aria-label="Notifications" className="text-white/80 hover:text-white">
            <LineIcon name="bell" />
          </button>
          <button onClick={onOpenSettings} aria-label="Settings" title="Settings" className="text-white/80 hover:text-white">
            <LineIcon name="gear" />
          </button>
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/90 text-[12px] font-semibold text-[#21263c]">
            R
          </span>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* Module navigation */}
        <nav aria-label="Modules" className="flex w-[220px] flex-shrink-0 flex-col overflow-y-auto border-r border-[#e9eaf5] bg-[#f7f7fb] px-2 pb-4 pt-3">
          <button className="mb-3 flex items-center gap-2.5 rounded-[8px] border border-[#e1e2ee] bg-[#eff0f8] px-3 py-3 text-left">
            <LineIcon name="rocket" className="h-4 w-4" />
            <span className="flex-1">
              <span className="block text-[13px] font-medium">Getting Started</span>
              <span className="mt-1.5 block h-[3px] w-24 rounded-full bg-white" aria-hidden="true" />
            </span>
            <LineIcon name="chevron" className="h-4 w-4" />
          </button>
          <ul className="space-y-0.5">
            {BOOKS_NAV.map((item) => (
              <li key={item.label}>
                <button
                  aria-expanded={item.children ? true : undefined}
                  aria-current={item.label === 'Home' && page === 'home' ? 'page' : undefined}
                  onClick={item.label === 'Home' ? () => onNavigate('home') : undefined}
                  className={`flex h-9 w-full items-center gap-2.5 rounded-[6px] pr-3 text-left text-[14px] ${
                    item.label === 'Home' && page === 'home'
                      ? 'bg-[#408dfb] font-medium text-white [&_svg]:text-white'
                      : item.children
                        ? 'bg-[#eceef7] font-medium'
                        : 'hover:bg-[#eceef7]'
                  }`}
                >
                  <span className="flex w-4 justify-center text-[#6a6e85]">
                    {item.expandable && (
                      <LineIcon name="chevron" className={`h-3 w-3 ${item.children ? 'rotate-90' : ''}`} />
                    )}
                  </span>
                  <LineIcon name={item.icon} className="h-[18px] w-[18px] text-[#3a3e53]" />
                  {item.label}
                </button>
                {item.children && (
                  <ul className="mt-0.5 space-y-0.5">
                    {item.children.map((child) => (
                      <li key={child}>
                        <button
                          aria-current={page === 'returns' ? 'page' : undefined}
                          onClick={() => onNavigate('returns')}
                          className={`flex h-9 w-full items-center rounded-[6px] pl-[52px] pr-3 text-left text-[14px] ${
                            page === 'returns' ? 'bg-[#408dfb] font-medium text-white' : 'hover:bg-[#eceef7]'
                          }`}
                        >
                          {child}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </nav>

        <main className="min-w-0 flex-1 overflow-y-auto">{children}</main>
      </div>
    </div>
  )
}

// ─── Home dashboard in the Books module ───────────────
const CHART_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function DashCard({
  title,
  action,
  className = '',
  children,
}: {
  title: string
  action?: React.ReactNode
  className?: string
  children: React.ReactNode
}) {
  return (
    <section className={`flex flex-col overflow-hidden rounded-[12px] border border-[#e9eaf5] bg-white ${className}`}>
      <div className="flex h-[52px] flex-shrink-0 items-center justify-between border-b border-[#e9eaf5] bg-[#f7f7fb] px-5">
        <h2 className="text-[16px] font-medium text-[#21263c]">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  )
}

function PeriodPicker({ label = 'This Fiscal Year' }: { label?: string }) {
  return (
    <button className="flex items-center gap-1 text-[13px] text-[#6a6e85] hover:text-[#21263c]">
      {label}
      <LineIcon name="chevron" className="h-3 w-3 rotate-90" />
    </button>
  )
}

function NewLink() {
  return (
    <button className="flex items-center gap-1 text-[13px] font-medium text-[#21263c]">
      <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#408dfb] text-white">
        <LineIcon name="plus" className="h-2.5 w-2.5" />
      </span>
      New
    </button>
  )
}

function ReceivablesCard({ title, label, total }: { title: string; label: string; total: string }) {
  return (
    <DashCard title={title} action={<NewLink />}>
      <div className="px-5 pb-5 pt-4">
        <p className="text-[13px] text-[#6a6e85]">{label}</p>
        <p className="mt-1 text-[20px] font-medium text-[#21263c]">{total}</p>
        <div className="mt-3 h-[10px] rounded-[2px] bg-[#f68a1f]" aria-hidden="true" />
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[13px]">
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-[2px] bg-[#408dfb]" aria-hidden="true" />
            Current : <span className="font-medium">$0.00</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-[2px] bg-[#f68a1f]" aria-hidden="true" />
            Overdue : <span className="font-medium">{total}</span>
          </span>
        </div>
      </div>
    </DashCard>
  )
}

function CashFlowCard() {
  // Closing balance per month, in thousands.
  const points = [-476, -476, -476, -477, -477, -478, -478, -479, -480, -484, -485, -485, -485]
  const w = 620
  const h = 180
  const y = (v: number) => (-v / 500) * h
  const path = points.map((v, i) => `${(i / (points.length - 1)) * w},${y(v)}`).join(' ')
  const stats = [
    { label: 'Cash as on 01 Jan 2026', value: '$-476,848.74', dot: 'bg-[#c3c5d3]' },
    { label: 'Incoming', value: '$3,830.40 ( + )', dot: 'bg-[#22A06B]' },
    { label: 'Outgoing', value: '$12,434.11 ( - )', dot: 'bg-[#e0475b]' },
    { label: 'Cash as on 31 Dec 2026', value: '$-485,452.45 ( = )', dot: 'bg-[#408dfb]' },
  ]
  return (
    <DashCard title="Cash Flow" action={<PeriodPicker />}>
      <div className="flex gap-6 px-5 py-5">
        <div className="min-w-0 flex-1">
          <svg viewBox={`-40 -10 ${w + 50} ${h + 34}`} className="h-[220px] w-full" aria-label="Cash flow chart" role="img">
            {[0, -100, -200, -300, -400].map((t) => (
              <g key={t}>
                <line x1={0} x2={w} y1={y(t)} y2={y(t)} stroke="#eef0f7" />
                <text x={-8} y={y(t) + 3} textAnchor="end" fontSize="9" fill="#6a6e85">
                  {t === 0 ? '0' : `${t} K`}
                </text>
              </g>
            ))}
            <polygon points={`0,0 ${path} ${w},0`} fill="#eaf2ff" />
            <polyline points={path} fill="none" stroke="#408dfb" strokeWidth="1.5" />
            {CHART_MONTHS.map((m, i) => (
              <text key={m} x={((i + 1) / 13) * w} y={h + 22} textAnchor="middle" fontSize="9" fill="#6a6e85">
                {m}
              </text>
            ))}
          </svg>
        </div>
        <ul className="flex w-[210px] flex-shrink-0 flex-col justify-center gap-4 text-right">
          {stats.map((s) => (
            <li key={s.label}>
              <p className="flex items-center justify-end gap-1.5 text-[12px] text-[#6a6e85]">
                <span className={`h-2 w-2 rounded-[2px] ${s.dot}`} aria-hidden="true" />
                {s.label}
              </p>
              <p className="mt-0.5 text-[15px] font-medium text-[#21263c]">{s.value}</p>
            </li>
          ))}
        </ul>
      </div>
    </DashCard>
  )
}

function IncomeExpenseCard() {
  const income = [0.5, 0, 0, 0, 0, 1.0, 0.2, 0, 0, 0, 0, 0]
  const expense = [0.7, 0.7, 1.4, 0.6, 0.6, 0.6, 0.7, 3.5, 8.4, 1.1, 1.2, 0.2]
  const max = 9
  return (
    <DashCard title="Income and Expense" action={<PeriodPicker />}>
      <div className="flex-1 px-5 pb-4 pt-4">
        <div className="flex gap-8">
          <div>
            <p className="flex items-center gap-1.5 text-[12px] text-[#6a6e85]">
              <span className="h-2 w-2 rounded-[2px] bg-[#22A06B]" aria-hidden="true" />
              Total Income
            </p>
            <p className="mt-0.5 text-[16px] font-medium">$880.11</p>
          </div>
          <div>
            <p className="flex items-center gap-1.5 text-[12px] text-[#6a6e85]">
              <span className="h-2 w-2 rounded-[2px] bg-[#e0475b]" aria-hidden="true" />
              Total Expenses
            </p>
            <p className="mt-0.5 text-[16px] font-medium">$21,025.57</p>
          </div>
        </div>
        <div className="mt-5 flex h-[150px] items-end gap-2 border-b border-[#e9eaf5]" role="img" aria-label="Income and expense by month">
          {CHART_MONTHS.map((m, i) => (
            <div key={m} className="flex h-full flex-1 items-end justify-center gap-[2px]">
              <span className="w-[8px] rounded-t-[1px] bg-[#22A06B]" style={{ height: `${(income[i] / max) * 100}%` }} />
              <span className="w-[8px] rounded-t-[1px] bg-[#e0475b]" style={{ height: `${(expense[i] / max) * 100}%` }} />
            </div>
          ))}
        </div>
        <div className="mt-1.5 flex gap-2 text-[10px] text-[#6a6e85]">
          {CHART_MONTHS.map((m) => (
            <span key={m} className="flex-1 text-center">
              {m}
            </span>
          ))}
        </div>
        <p className="mt-4 text-[11px] text-[#6a6e85]">* Income and expense values displayed are exclusive of taxes.</p>
      </div>
    </DashCard>
  )
}

const money = (n: number) => `\$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

function TopExpensesCard() {
  const items = [
    { label: 'Sales Tax Expense', value: 7900, color: '#22A06B' },
    { label: 'Inventory', value: 2800, color: '#f68a1f' },
    { label: 'Cost of Goods Sold', value: 2281.8, color: '#2b6fd6' },
    { label: 'Advertising And Marketing', value: 500, color: '#f2b51c' },
    { label: 'FreeLancer Account', value: 100, color: '#8e5bd1' },
    { label: 'Others', value: 173.75, color: '#3fc3e6' },
  ]
  const total = items.reduce((s, i) => s + i.value, 0)
  const r = 54
  const c = 2 * Math.PI * r
  let offset = 0
  return (
    <DashCard title="Top Expenses" action={<PeriodPicker />}>
      <div className="flex flex-1 items-center gap-6 px-5 py-5">
        <div className="relative h-[150px] w-[150px] flex-shrink-0">
          <svg viewBox="0 0 140 140" className="h-full w-full -rotate-90" aria-hidden="true">
            {items.map((it) => {
              const len = (it.value / total) * c
              const seg = (
                <circle
                  key={it.label}
                  cx="70"
                  cy="70"
                  r={r}
                  fill="none"
                  stroke={it.color}
                  strokeWidth="14"
                  strokeDasharray={`${Math.max(len - 1.5, 0.5)} ${c}`}
                  strokeDashoffset={-offset}
                />
              )
              offset += len
              return seg
            })}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-[10px] text-[#6a6e85]">All Expenses</span>
            <span className="text-[15px] font-medium">{money(total)}</span>
          </div>
        </div>
        <ul className="min-w-0 flex-1 space-y-2.5 text-[13px]">
          {items.map((it) => (
            <li key={it.label} className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 flex-shrink-0 rounded-[2px]" style={{ background: it.color }} aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate">{it.label}</span>
              <span className="font-medium">{money(it.value)}</span>
            </li>
          ))}
        </ul>
      </div>
    </DashCard>
  )
}

function BankAccountsCard() {
  const accounts = [
    { name: 'Bank-1', balance: '$-275,695.33', note: '29 Uncategorized Transactions' },
    { name: 'Business Checking', balance: '$-50,384.39' },
    { name: 'Bank Demo', balance: '$-1,779.45', note: '1 Uncategorized Transaction' },
    { name: 'Joint Savings - 7159', balance: '$-17,763.40' },
  ]
  return (
    <DashCard title="Bank and Credit Cards">
      <div className="flex items-center justify-between bg-[#fff6ec] px-5 py-2.5 text-[13px]">
        <span>⚠ 4343 Uncategorized Transactions</span>
        <button className="font-medium text-[#21263c] hover:underline">Categorize now ›</button>
      </div>
      <ul className="px-5">
        {accounts.map((a) => (
          <li key={a.name} className="flex justify-between gap-4 border-b border-[#f0f1fa] py-3 text-[14px] last:border-0">
            <span>
              {a.name}
              {a.note && <span className="block text-[13px] text-[#6a6e85]">{a.note}</span>}
            </span>
            <span className="font-medium">{a.balance}</span>
          </li>
        ))}
      </ul>
    </DashCard>
  )
}

// Monthly filing rules, dated from today to the next time each one applies.
interface ScheduleItem {
  id: string
  date: Date
  // Shown as "1–7" instead of a single day.
  dayLabel?: string
  title: string
  detail: string
  done?: boolean
  action?: { label: string; onClick: () => void }
}

function filingSchedule(today: Date, fpoaSigned: boolean, onOpenSettings: () => void): ScheduleItem[] {
  const y = today.getFullYear()
  const m = today.getMonth()
  const d = today.getDate()
  // This month's day, or next month's once it has passed.
  const next = (day: number) => (d <= day ? new Date(y, m, day) : new Date(y, m + 1, day))
  const items: ScheduleItem[] = [
    {
      id: 'fpoa',
      date: next(20),
      title: 'FPOA signing',
      detail: 'Sign the Filing Power of Attorney (FPOA) by the 20th of the current month to file the previous month’s returns.',
      done: fpoaSigned,
      action: fpoaSigned ? undefined : { label: 'Sign now', onClick: onOpenSettings },
    },
    {
      id: 'approval',
      date: new Date(y, m + 1, 0),
      title: 'Tax form approval',
      detail: 'Once configured, a tax form must be approved by the end of the current month to file the previous month’s returns.',
      action: { label: 'Review', onClick: onOpenSettings },
    },
    {
      id: 'push',
      date: next(7),
      dayLabel: '1–7',
      title: 'Transaction push',
      detail: 'The previous month’s transactions are pushed between the 1st and 7th of each month.',
    },
    {
      id: 'generation',
      date: next(10),
      title: 'Return generation',
      detail: 'Returns are generated on the 10th of every month.',
    },
  ]
  return items.sort((a, b) => a.date.getTime() - b.date.getTime())
}

function DateBox({ date, dayLabel }: { date: Date; dayLabel?: string }) {
  return (
    <span className="w-[56px] flex-shrink-0 self-start overflow-hidden rounded-[6px] border border-[#e1e2ee] text-center">
      <span className="block bg-[#f7f7fb] py-0.5 text-[11px] uppercase text-[#3a3e53]">
        {date.toLocaleDateString('en-US', { month: 'short' })}
      </span>
      <span className={`block py-1 font-semibold text-[#1c2a52] ${dayLabel ? 'text-[14px] leading-[25px]' : 'text-[17px]'}`}>
        {dayLabel ?? date.getDate()}
      </span>
    </span>
  )
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="bg-[#fbfbfd] px-5 pb-1.5 pt-3 text-[11px] font-semibold uppercase tracking-[0.4px] text-[#6a6e85]">{children}</h3>
  )
}

function UpcomingTaxDeadlinesCard({
  returns,
  setUp,
  fpoaSigned,
  onFile,
  onSetUp,
}: {
  returns: DirectTaxReturn[]
  setUp: boolean
  fpoaSigned: boolean
  onFile: () => void
  onSetUp: () => void
}) {
  const due = returns
    .filter((r) => r.status !== 'Filed')
    .sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime() || a.state.localeCompare(b.state))
  const schedule = filingSchedule(new Date(), fpoaSigned, onSetUp)
  const year = due.length ? new Date(due[0].dueDate).getFullYear() : new Date().getFullYear() + 1
  return (
    <DashCard title="Upcoming Tax Deadlines" className="h-full">
      <div className="flex flex-shrink-0 items-center gap-2 border-b border-[#e9eaf5] px-5 py-3 text-[13px] text-[#6a6e85]">
        <svg viewBox="0 0 24 24" className="h-4 w-4 fill-none stroke-current" strokeWidth="1.6" aria-hidden="true">
          <rect x="4" y="5" width="16" height="15" rx="2" />
          <path d="M4 10h16M8 3v4m8-4v4" strokeLinecap="round" />
        </svg>
        Filing Year - {year}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto" data-testid="deadlines-scroll">
        <section aria-label="Filing schedule">
          <SectionLabel>Filing schedule</SectionLabel>
          <ul>
            {schedule.map((s) => (
              <li key={s.id} className="flex gap-4 border-b border-[#f0f1fa] px-5 py-3.5">
                <DateBox date={s.date} dayLabel={s.dayLabel} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 text-[14px] leading-5 text-[#21263c]">
                    {s.title}
                    {s.done && (
                      <span className="rounded-[4px] bg-[#f0fcf7] px-1.5 text-[11px] font-medium leading-[18px] text-[#197B55]">Signed</span>
                    )}
                  </span>
                  <span className="mt-0.5 block text-[12px] leading-[18px] text-[#6a6e85]">{s.detail}</span>
                  {s.action && (
                    <button onClick={s.action.onClick} className="mt-1 flex items-center gap-0.5 text-[12px] font-medium text-[#408dfb] hover:underline">
                      {s.action.label}
                      <LineIcon name="chevron" className="h-3 w-3" />
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
          <p className="flex gap-2 border-b border-[#f0f1fa] bg-[#fff8ec] px-5 py-2.5 text-[12px] leading-[18px] text-[#7a4b00]">
            <svg viewBox="0 0 24 24" className="mt-px h-4 w-4 flex-shrink-0 fill-none stroke-current" strokeWidth="1.8" aria-hidden="true">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 8v5m0 3h.01" strokeLinecap="round" />
            </svg>
            <span>
              <span className="font-medium">Cancellation:</span> An approved tax form can’t be cancelled.
            </span>
          </p>
        </section>

        <section aria-label="Returns due">
          <SectionLabel>Returns due</SectionLabel>
          {due.length === 0 ? (
            <div className="px-6 py-8 text-center">
              <p className="text-[14px] font-medium text-[#21263c]">{setUp ? 'You’re all caught up' : 'No returns to track yet'}</p>
              <p className="mt-1 text-[13px] leading-5 text-[#6a6e85]">
                {setUp
                  ? 'Every direct tax return due this year has been filed.'
                  : 'Set up Direct Return Filing and add tax forms to see when your returns are due.'}
              </p>
              {!setUp && (
                <button onClick={onSetUp} className="mt-3 text-[13px] font-medium text-[#408dfb] hover:underline">
                  Set up Direct Return Filing
                </button>
              )}
            </div>
          ) : (
            <ul aria-label="Upcoming tax deadlines">
              {due.map((r) => (
                <li key={r.id} className="flex items-center gap-4 border-b border-[#f0f1fa] px-5 py-3.5 last:border-0">
                  <DateBox date={new Date(r.dueDate)} />
                  <span className="min-w-0 flex-1 text-[14px] leading-5 text-[#21263c]">
                    {r.form}
                    <span className="block text-[12px] text-[#6a6e85]">{r.state}</span>
                  </span>
                  <button
                    onClick={onFile}
                    className="flex flex-shrink-0 items-center gap-1 text-[13px] font-medium text-[#21263c] hover:text-[#408dfb]"
                  >
                    File Now
                    <LineIcon name="chevron" className="h-3.5 w-3.5 text-[#408dfb]" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </DashCard>
  )
}

function HomeDashboard({
  returns,
  setUp,
  fpoaSigned,
  onFile,
  onSetUp,
}: {
  returns: DirectTaxReturn[]
  setUp: boolean
  fpoaSigned: boolean
  onFile: () => void
  onSetUp: () => void
}) {
  const tabs = ['Dashboard', 'Getting Started', 'Recent Updates']
  return (
    <div className="min-h-full bg-[#fbfbfd]">
      <div className="border-b border-[#e9eaf5] bg-white px-6 pt-5">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-[8px] border border-[#e9eaf5] text-[13px] font-semibold text-[#21263c]">
            US
          </span>
          <div>
            <h1 className="text-[18px] font-medium text-[#21263c]">Hello, Rithika</h1>
            <p className="text-[13px] text-[#6a6e85]">US - Corporation</p>
          </div>
        </div>
        <div className="mt-4 flex gap-7">
          {tabs.map((t, i) => (
            <button
              key={t}
              aria-current={i === 0 ? 'page' : undefined}
              className={`-mb-px border-b-[3px] pb-2.5 text-[14px] ${
                i === 0 ? 'border-[#408dfb] font-medium text-[#21263c]' : 'border-transparent text-[#3a3e53] hover:text-[#21263c]'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-5 p-6">
        {/* First two rows, with the deadlines widget beside them. Its height follows those rows; longer lists scroll inside it. */}
        <div className="flex gap-5">
          <div className="grid min-w-0 flex-1 grid-cols-2 gap-5">
            <ReceivablesCard title="Total Receivables" label="Total Unpaid Invoices" total="$775,740.70" />
            <ReceivablesCard title="Total Payables" label="Total Unpaid Bills" total="$78,100.71" />
            <div className="col-span-2">
              <CashFlowCard />
            </div>
          </div>
          <aside className="relative w-[340px] flex-shrink-0">
            <div className="absolute inset-0">
              <UpcomingTaxDeadlinesCard returns={returns} setUp={setUp} fpoaSigned={fpoaSigned} onFile={onFile} onSetUp={onSetUp} />
            </div>
          </aside>
        </div>
        <div className="grid grid-cols-2 gap-5">
          <IncomeExpenseCard />
          <TopExpensesCard />
          <div className="col-span-2">
            <BankAccountsCard />
          </div>
        </div>
      </div>
    </div>
  )
}

const RETURN_COLUMNS = ['Filing year', 'Form', 'Filing due date', 'Filed on', 'Generated by', 'Status']

// Direct Return Filing in the Filing & Compliance module: the returns Avalara prepares.
function DirectReturnsPage({
  rows,
  setupState,
  notices,
  onCreateNotice,
  onOpenSettings,
  filedOn,
  onFileReturn,
}: {
  filedOn: Record<string, string>
  onFileReturn: (returnId: string) => void
  rows: NexusRow[]
  // inactive: not set up yet; no-forms: set up but no tax forms; ready: returns to show.
  setupState: 'inactive' | 'no-forms' | 'ready'
  notices: Record<string, TaxNotice[]>
  onCreateNotice: (returnId: string, notice: { title: string; reason: string }) => void
  onOpenSettings: () => void
}) {
  const [tab, setTab] = useState<'to-be-filed' | 'all'>('to-be-filed')
  const [noticeFor, setNoticeFor] = useState<DirectTaxReturn | null>(null)
  const [manageFor, setManageFor] = useState<DirectTaxReturn | null>(null)
  const noticesOf = (r: DirectTaxReturn) => [...(notices[r.id] ?? []), ...sampleNoticesFor(r)]
  const all = returnsFor(rows, filedOn)
  const list = tab === 'to-be-filed' ? all.filter((r) => r.status !== 'Filed') : all
  const tabs = [
    { id: 'to-be-filed' as const, label: 'To Be Filed' },
    { id: 'all' as const, label: 'All Filings' },
  ]
  const emptyText =
    setupState === 'inactive'
      ? 'Direct Return Filing isn’t set up yet. Set it up in Settings to have Avalara prepare your direct tax returns.'
      : setupState === 'no-forms'
        ? 'No returns yet. Add tax forms for your registered states in Settings, and Avalara prepares the returns here.'
        : tab === 'to-be-filed'
          ? 'No returns to file right now.'
          : 'No filings yet.'

  return (
    <div>
      <h1 className="sr-only">Direct Return Filing</h1>
      <div className="flex items-end justify-between gap-4 border-b border-[#e9eaf5] px-6">
        <div role="tablist" aria-label="Returns" className="flex gap-8">
          {tabs.map((t) => {
            const active = tab === t.id
            return (
              <button
                key={t.id}
                role="tab"
                aria-selected={active}
                onClick={() => setTab(t.id)}
                className={`-mb-px border-b-[3px] pb-3 pt-5 text-[17px] leading-6 ${
                  active ? 'border-[#408dfb] font-semibold text-[#21263c]' : 'border-transparent text-[#3a3e53] hover:text-[#21263c]'
                }`}
              >
                {t.label}
              </button>
            )
          })}
        </div>
        <button
          onClick={onOpenSettings}
          className="mb-3 inline-flex h-9 items-center gap-2 rounded-[6px] bg-[#408dfb] px-4 text-[14px] font-medium text-white hover:bg-[#2f7cf0]"
        >
          <LineIcon name="gear" className="h-4 w-4" />
          Direct Return Filing Settings
        </button>
      </div>

      <table className="w-full table-fixed text-left">
        <thead className="border-b border-[#e9eaf5] bg-[#fafafc]">
          <tr>
            {RETURN_COLUMNS.map((c) => (
              <th key={c} scope="col" className="px-4 py-3 text-[12px] font-medium uppercase tracking-[0.3px] text-[#6a6e85] first:pl-6">
                {c}
              </th>
            ))}
            <th scope="col" className="w-16 px-4">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {setupState !== 'ready' || list.length === 0 ? (
            <tr>
              <td colSpan={RETURN_COLUMNS.length + 1} className="px-6 py-16 text-center">
                <p className="mx-auto max-w-md text-[14px] leading-6 text-[#6a6e85]">{emptyText}</p>
                {setupState !== 'ready' && (
                  <button onClick={onOpenSettings} className="mt-3 text-[14px] font-medium text-[#408dfb] hover:underline">
                    Go to Direct Return Filing settings
                  </button>
                )}
              </td>
            </tr>
          ) : (
            list.map((r) => {
              return (
                <tr key={r.id} className="border-b border-[#f0f1fa] align-top hover:bg-[#fafafc]">
                  <td className="py-4 pl-6 pr-4 text-[14px] leading-6">{r.filingYear}</td>
                  <td className="px-4 py-4 text-[14px] leading-6">
                    {r.form}
                    <span className="block text-[12px] leading-5 text-[#6a6e85]">{r.state}</span>
                  </td>
                  <td className="px-4 py-4 text-[14px] leading-6">{r.dueDate}</td>
                  <td className="px-4 py-4 text-[14px] leading-6">{r.filedOn || ''}</td>
                  <td className="px-4 py-4 text-[14px] leading-6">{r.generatedBy}</td>
                  <td className="px-4 py-[14px]">
                    <span
                      className={`rounded-[4px] px-2 py-0.5 text-[13px] leading-6 ${
                        r.status === 'Filed' ? 'bg-[#f0fcf7] text-[#197B55]' : 'bg-[#f0f1fa] text-[#3a3e53]'
                      }`}
                    >
                      {r.status}
                    </span>
                  </td>
                  <td className="px-4 py-[14px] text-right">
                    <ReturnRowMenu
                      label={`${r.form}, ${r.filingYear}`}
                      onCreateNotice={() => setNoticeFor(r)}
                      onManageNotices={() => setManageFor(r)}
                      onFile={r.status === 'Draft' ? () => onFileReturn(r.id) : undefined}
                    />
                  </td>
                </tr>
              )
            })
          )}
        </tbody>
      </table>

      {manageFor && !noticeFor && (
        <ManageNoticesModal
          taxReturn={manageFor}
          notices={noticesOf(manageFor)}
          onCreateNotice={() => setNoticeFor(manageFor)}
          onClose={() => setManageFor(null)}
        />
      )}

      {noticeFor && (
        <CreateTaxNoticeModal
          taxReturn={noticeFor}
          onSave={(notice) => {
            onCreateNotice(noticeFor.id, notice)
            setNoticeFor(null)
          }}
          onClose={() => setNoticeFor(null)}
        />
      )}
    </div>
  )
}

// ─── Direct Tax: active page (after connecting Avalara) ─
function DirectTaxActivePage({
  rows,
  setupDone,
  bankAccount,
  onSaveBankAccount,
  fpoaStatus,
  onFpoaSign,
  questionnaire,
  onQuestionnaireSubmit,
  taxForms,
  onSaveTaxForms,
  onRemoveTaxForms,
  onDisable,
  banner,
  onAddBusinessDetails,
  formAnswers,
  onSaveFormAnswers,
}: {
  formAnswers: FormAnswers
  onSaveFormAnswers: (updates: FormAnswers) => void
  onAddBusinessDetails: () => void
  banner?: React.ReactNode
  rows: NexusRow[]
  setupDone: boolean[]
  bankAccount: BankAccount | null
  onSaveBankAccount: (account: BankAccount) => void
  fpoaStatus: FpoaStatus
  onFpoaSign: () => void
  questionnaire: QuestionnaireAnswers | null
  onQuestionnaireSubmit: (answers: QuestionnaireAnswers) => void
  taxForms: Record<string, string[]>
  onSaveTaxForms: (code: string, forms: string[]) => void
  onRemoveTaxForms: (code: string) => void
  onDisable: () => void
}) {
  const [showBankModal, setShowBankModal] = useState(false)
  const [showQuestionnaire, setShowQuestionnaire] = useState(false)
  const [confirmDisable, setConfirmDisable] = useState(false)
  // State code the New Tax Form dialog opens on; null when closed.
  const [taxFormFor, setTaxFormFor] = useState<string | null>(null)
  // Adding a tax form asks for confirmation first; holds the state to open the picker on.
  const [confirmAdd, setConfirmAdd] = useState<{ code: string | null } | null>(null)
  // Row whose per-form questionnaire is open.
  const [questionsFor, setQuestionsFor] = useState<{ row: NexusRow; form: string } | null>(null)
  // States whose forms table is collapsed; every table starts open.
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})
  const [fpoaModalOpen, setFpoaModalOpen] = useState(false)
  // Once opened, the Acrobat Sign frame stays mounted so the signed agreement can be
  // reopened in the same session (with Adobe's download option).
  const [fpoaFrameMounted, setFpoaFrameMounted] = useState(false)
  const openFpoa = () => {
    setFpoaFrameMounted(true)
    setFpoaModalOpen(true)
  }
  // Acrobat Sign posts an ESIGN event to the parent page once the form is signed.
  useEffect(() => {
    if (fpoaStatus !== 'idle' || !fpoaFrameMounted) return
    const onMessage = (e: MessageEvent) => {
      if (!ESIGN_ORIGIN.test(e.origin)) return
      try {
        const data = typeof e.data === 'string' ? JSON.parse(e.data) : e.data
        if (data?.type === 'ESIGN') onFpoaSign()
      } catch {
        // Not an Acrobat Sign event.
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [fpoaStatus, fpoaFrameMounted])

  const signed = fpoaStatus === 'processing'
  // Tax forms only wait for registrations, business details, Avalara and the FPOA; the bank account can come later.
  const formsReady = [0, 2, 3].every((i) => setupDone[i])
  const rowsWithForms = rows.filter((r) => r.forms.length > 0)
  const openNewTaxForm = (code?: string) =>
    setTaxFormFor(code ?? rows.find((r) => r.forms.length === 0)?.stateCode ?? rows[0]?.stateCode ?? null)
  // Adding (not editing) a tax form goes through the filing confirmation first.
  const addTaxForm = () => setConfirmAdd({ code: null })
  // Offered once the FPOA is signed; gone once answered or once any state has forms.
  const showQuestionnaireBanner = signed && rows.length > 0 && !questionnaire && rowsWithForms.length === 0

  const stepButtons: Partial<Record<number, StepButton>> = {
    1: { label: 'Add Business Details', onClick: onAddBusinessDetails, variant: 'secondary' },
    3: { label: 'Sign FPOA', onClick: openFpoa, variant: 'primary' },
    4: { label: 'Configure Bank Account', onClick: () => setShowBankModal(true), variant: 'primary' },
    ...(formsReady && rows.length > 0
      ? { 5: { label: 'Add Tax Form', onClick: addTaxForm, variant: 'secondary' as const } }
      : {}),
  }

  const formsSubtitle = !formsReady
    ? 'Available once the FPOA above is signed.'
    : rowsWithForms.length === 0
      ? 'Choose the tax forms Avalara files for each registered state.'
      : rowsWithForms.length < rows.length
        ? `${rowsWithForms.length} of ${rows.length} registered states have tax forms.`
        : 'Every registered state has its tax forms.'

  return (
    <div>
      <PageHeader actions={<DirectTaxMoreMenu onDisable={() => setConfirmDisable(true)} />}>
        <h1 id="direct-tax-status" className="text-[18px] font-medium leading-6 text-[#222536]">
          Direct Return Filing
        </h1>
        <span className="ml-[5px] rounded-[3.9px] bg-[#197b55] px-[5px] text-[13px] font-medium leading-[20.8px] text-white">
          Active
        </span>
      </PageHeader>

      <div className="space-y-5 p-5">
        {banner}
        <SetupProgressCard done={setupDone} buttons={stepButtons} />

        <section
          id="segment-forms"
          aria-labelledby="tax-forms-heading"
          className="overflow-hidden rounded-[12px] border border-[#E3E7EF] bg-white shadow-[0_2px_6px_rgba(28,35,62,0.04)]"
        >
          {showQuestionnaireBanner && (
            <div className="flex items-center gap-2 border-b border-[#dfe0eb] bg-[#f7f8fc] px-3 py-[10px]">
              <img src={FIG('questionnaire-icon.svg')} alt="" className="h-4 w-4 flex-shrink-0" />
              <p className="min-w-0 flex-1 text-[13px] leading-5 text-[#6a6e85]">
                <span className="font-semibold text-[#143025]">Tax questionnaire : </span>
                Answer a few questions about your registered states to get suggested tax forms for each nexus.{' '}
                <button onClick={() => setShowQuestionnaire(true)} className="font-medium text-[#2762d9] hover:underline">
                  Answer Questionnaire
                </button>
              </p>
            </div>
          )}

          <div className="flex items-center justify-between gap-4 p-4">
            <div>
              <h2 id="tax-forms-heading" className="text-[13px] font-semibold leading-5 text-[#2d3145]">
                Tax forms by nexus
              </h2>
              <p className="mt-0.5 text-[12px] leading-4 text-[#6a6e85]">{formsSubtitle}</p>
            </div>
            {formsReady ? (
              <button
                onClick={addTaxForm}
                disabled={rows.length === 0}
                className="inline-flex h-[30px] flex-shrink-0 items-center gap-[6px] rounded-[6px] border border-[#d1d5dc] bg-white pl-3 pr-4 text-[14px] font-medium leading-5 text-[#364153] hover:bg-[#f7f7fb] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <img src={FIG('plus.svg')} alt="" className="h-4 w-4" />
                Add tax Form
              </button>
            ) : (
              <span className="inline-flex flex-shrink-0 items-center gap-1 rounded-full border border-[#e9eaf5] bg-[#f5f6fc] px-[6px] py-1 text-[12px] leading-4 text-[#71758f]">
                <img src={FIG('lock.svg')} alt="" className="h-3 w-3" />
                After FPOA
              </span>
            )}
          </div>

          <div className="border-t border-[#F0F1FA]">
            {rowsWithForms.length === 0 ? (
              <div className="flex flex-col items-center px-6 pb-[66px] pt-[59px] text-center">
                <img src={FIG('empty-map.svg')} alt="" className="h-[60px] w-[87.5px]" />
                <p className="mt-[2px] text-[13px] font-medium leading-5 text-[#3a3e53]">No nexus regions yet</p>
                <p className="mt-1 w-[273px] text-[12px] leading-[18px] text-[#71758f]">
                  Add a tax registration for each region you file in, then choose the tax forms for it here.
                </p>
              </div>
            ) : (
              <div>
                {rowsWithForms.map((row) => {
                  const catalog = formsForRegion(row.stateCode)
                  const open = !collapsed[row.stateCode]
                  const tableId = `forms-table-${row.stateCode}`
                  // Forms the questionnaire suggested for this state (only states it marked as having nexus).
                  const suggested =
                    questionnaire && questionnaire.nexus.includes(row.stateCode) ? suggestFormsFor(questionnaire, row.stateCode) : []
                  return (
                    <div key={row.id} className="border-b border-[#F0F1FA] last:border-b-0">
                      <div className="flex items-center gap-3 px-4 py-3">
                        <button
                          onClick={() => setCollapsed((c) => ({ ...c, [row.stateCode]: open }))}
                          aria-expanded={open}
                          aria-controls={tableId}
                          className="flex min-w-0 flex-1 items-center gap-3 text-left"
                        >
                          <svg
                            viewBox="0 0 24 24"
                            className={`h-4 w-4 flex-shrink-0 fill-[#71758f] transition-transform duration-200 ${open ? 'rotate-90' : ''}`}
                            aria-hidden="true"
                          >
                            <path d="M10 6 8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z" />
                          </svg>
                          <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-[6px] bg-[#f0f1fa] text-[11px] font-semibold text-[#3a3e53]">
                            {row.stateCode}
                          </span>
                          <span className="min-w-0">
                            <span className="text-[13px] font-medium leading-5 text-[#282b3d]">{row.state}</span>
                            {row.registeredOn && (
                              <span className="ml-2 text-[12px] text-[#6a6e85]">Registered {formatIsoDate(row.registeredOn)}</span>
                            )}
                          </span>
                          <span className="rounded-[4px] bg-[#f0f1fa] px-1.5 text-[12px] leading-5 text-[#3a3e53]">
                            {row.forms.length} form{row.forms.length !== 1 ? 's' : ''}
                          </span>
                        </button>
                        <div className="flex flex-shrink-0 items-center gap-4">
                          <button onClick={() => openNewTaxForm(row.stateCode)} className={LINK_BLUE}>
                            Edit
                          </button>
                          <button
                            onClick={() => onRemoveTaxForms(row.stateCode)}
                            className="text-[13px] font-medium text-[#d6141d] hover:underline"
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                      {open && (
                        <div id={tableId} className="px-4 pb-4">
                          <table className="w-full table-fixed overflow-hidden rounded-[8px] border border-[#e9eaf5] text-left">
                            <caption className="sr-only">Tax forms for {row.state}</caption>
                            <thead className="bg-[#fafafc]">
                              <tr className="border-b border-[#e9eaf5]">
                                <th scope="col" className="w-[22%] px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.4px] text-[#6a6e85]">
                                  Form
                                </th>
                                <th scope="col" className="px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.4px] text-[#6a6e85]">
                                  Type
                                </th>
                                <th scope="col" className="w-[15%] px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.4px] text-[#6a6e85]">
                                  Basis
                                </th>
                                <th scope="col" className="w-[18%] px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.4px] text-[#6a6e85]">
                                  Status
                                </th>
                                <th scope="col" className="w-[22%] px-3 py-2">
                                  <span className="sr-only">Actions</span>
                                </th>
                              </tr>
                            </thead>
                            <tbody>
                              {row.forms.map((form) => {
                                const done = isFormAnswered(formAnswers, row.stateCode, form)
                                return (
                                  <tr key={form} className="border-b border-[#f0f1fa] last:border-b-0">
                                    <td className="px-3 py-2.5 text-[13px] font-medium leading-5 text-[#202432]">
                                      <span className="inline-flex flex-wrap items-center gap-1.5">
                                        {form}
                                        {suggested.includes(form) && (
                                          <span
                                            title="Suggested by the tax questionnaire"
                                            className="rounded-[4px] bg-[#f4f0ff] px-1.5 text-[11px] font-medium leading-[18px] text-[#6941c6]"
                                          >
                                            Suggested
                                          </span>
                                        )}
                                      </span>
                                    </td>
                                    <td className="px-3 py-2.5 text-[13px] leading-5 text-[#4a5565]">
                                      {catalog.find((f) => f.name === form)?.description ?? '—'}
                                    </td>
                                    <td className="px-3 py-2.5 text-[13px] leading-5 text-[#202432]">
                                      {basisFor(formAnswerKey(row.stateCode, form))}
                                    </td>
                                    <td className="px-3 py-2.5">
                                      <span
                                        className={`inline-flex items-center gap-1 rounded-[4px] px-1.5 text-[12px] font-medium leading-5 ${
                                          done ? 'bg-[#f0fcf7] text-[#197B55]' : 'bg-[#f0f1fa] text-[#6a6e85]'
                                        }`}
                                      >
                                        {done && (
                                          <svg viewBox="0 0 24 24" className="h-3 w-3 fill-current" aria-hidden="true">
                                            <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41L9 16.17z" />
                                          </svg>
                                        )}
                                        {done ? 'Configured' : 'Not configured'}
                                      </span>
                                    </td>
                                    <td className="px-3 py-2.5 text-right">
                                      <button
                                        onClick={() => setQuestionsFor({ row, form })}
                                        aria-label={`${done ? 'Edit answers' : 'Answer questionnaire'} for ${form}`}
                                        className={LINK_BLUE}
                                      >
                                        {done ? 'Edit answers' : 'Answer questionnaire'}
                                      </button>
                                    </td>
                                  </tr>
                                )
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </section>

      </div>

      {questionsFor && (
        <FormQuestionnaireModal
          row={questionsFor.row}
          initialForm={questionsFor.form}
          answers={formAnswers}
          onSave={(updates) => {
            onSaveFormAnswers(updates)
            setQuestionsFor(null)
          }}
          onClose={() => setQuestionsFor(null)}
        />
      )}

      {showQuestionnaire && (
        <QuestionnaireModal
          regions={rows.map((r) => ({ code: r.stateCode, name: r.state }))}
          initialAnswers={questionnaire ?? EMPTY_ANSWERS}
          onSubmit={(answers) => {
            onQuestionnaireSubmit(answers)
            setShowQuestionnaire(false)
          }}
          onClose={() => setShowQuestionnaire(false)}
        />
      )}

      {confirmAdd && (
        <FilingConfirmModal
          onProceed={() => {
            const { code } = confirmAdd
            setConfirmAdd(null)
            openNewTaxForm(code ?? undefined)
          }}
          onCancel={() => setConfirmAdd(null)}
        />
      )}
      {taxFormFor && (
        <NewTaxFormModal
          registrations={rows.map((r) => ({ code: r.stateCode, name: r.state }))}
          taxForms={taxForms}
          initialCode={taxFormFor}
          onSave={(code, forms) => {
            onSaveTaxForms(code, forms)
            setTaxFormFor(null)
          }}
          onClose={() => setTaxFormFor(null)}
        />
      )}

      {showBankModal && (
        <BankAccountModal
          current={bankAccount}
          onSave={(account) => {
            onSaveBankAccount(account)
            setShowBankModal(false)
          }}
          onClose={() => setShowBankModal(false)}
        />
      )}

      {(fpoaFrameMounted || (fpoaModalOpen && signed)) && (
        <FpoaSignModal
          open={fpoaModalOpen}
          signed={signed}
          signing={fpoaStatus === 'signing'}
          liveSession={fpoaFrameMounted}
          onConfirmSigned={onFpoaSign}
          onClose={() => setFpoaModalOpen(false)}
        />
      )}

      {confirmDisable && (
        <DisableDirectTaxModal
          onConfirm={() => {
            setConfirmDisable(false)
            onDisable()
          }}
          onCancel={() => setConfirmDisable(false)}
        />
      )}
    </div>
  )
}


// ─── Tax Registration section ─────────────────────────
function TaxRegistrationSection({
  registrations,
  onAdd,
}: {
  registrations: TaxRegistration[]
  onAdd: (registration: TaxRegistration) => void
}) {
  const [creating, setCreating] = useState(false)

  if (creating) {
    return (
      <NewTaxRegistrationForm
        registeredCodes={registrations.map((r) => r.code)}
        onSave={(registration) => {
          onAdd(registration)
          setCreating(false)
        }}
        onCancel={() => setCreating(false)}
      />
    )
  }

  const findAccountants = (
    <button className={LINK}>
      <svg viewBox="0 0 24 24" className="h-4 w-4 fill-none stroke-current" strokeWidth="1.75" aria-hidden="true">
        <circle cx="12" cy="7" r="3.5" />
        <path d="M5 20c0-3.6 3.1-6 7-6s7 2.4 7 6" strokeLinecap="round" />
      </svg>
      Find Accountants
    </button>
  )

  return (
    <div className="flex min-h-full flex-col bg-white">
      <div className="flex items-center justify-between gap-4 border-b border-gray-200 px-6 py-4">
        <h1 className="text-lg font-semibold text-gray-900">Tax Registration</h1>
        <div className="flex items-center gap-4">
          {registrations.length > 0 && (
            <button onClick={() => setCreating(true)} className={BTN_PRIMARY}>
              <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true">
                <path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z" />
              </svg>
              New Tax Registration
            </button>
          )}
          <span className="h-6 w-px bg-gray-200" aria-hidden="true" />
          {findAccountants}
        </div>
      </div>

      {registrations.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
          <h2 className="text-xl font-medium text-gray-900">Create Tax Registration in Zoho Books</h2>
          <p className="mt-2 max-w-xl text-sm leading-6 text-gray-600">
            If your business is registered for Tax, you can configure it in your organization. Once configured, you can set
            up and manage the applicable Taxes for your transactions.
          </p>
          <button onClick={() => setCreating(true)} className={`mt-6 ${BTN_PRIMARY}`}>
            <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true">
              <path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z" />
            </svg>
            New Tax Registration
          </button>
        </div>
      ) : (
        <table className="w-full text-left">
          <thead className="border-b border-gray-200 bg-gray-50">
            <tr>
              {['State', 'Local jurisdiction count', 'Tax registered on', 'Status', 'Tax deregistered on'].map((h) => (
                <th key={h} scope="col" className="whitespace-nowrap px-6 py-2.5 text-xs font-medium text-gray-500">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {registrations.map((r) => (
              <tr key={r.id}>
                <td className="px-6 py-3.5 text-sm text-gray-900">{r.name}</td>
                <td className="px-6 py-3.5 text-sm text-gray-800 tabular-nums">{r.jurisdictions.length}</td>
                <td className="px-6 py-3.5 text-sm text-gray-800 whitespace-nowrap">{formatIsoDate(r.registeredOn)}</td>
                <td className="px-6 py-3.5">
                  <StatusPill tone="success">Active</StatusPill>
                </td>
                <td className="px-6 py-3.5 text-sm text-gray-400">—</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}

function NewTaxRegistrationForm({
  registeredCodes,
  onSave,
  onCancel,
  asModal = false,
}: {
  // The first registration happens in a modal; later ones on the Tax Registration page.
  asModal?: boolean
  registeredCodes: string[]
  onSave: (registration: TaxRegistration) => void
  onCancel: () => void
}) {
  const available = US_STATES.filter((st) => !registeredCodes.includes(st.code))
  const [code, setCode] = useState(available[0]?.code ?? '')
  const [registeredOn, setRegisteredOn] = useState(todayIso())
  const [jurisdictions, setJurisdictions] = useState<{ name: string; registeredOn: string }[]>([])
  const [touched, setTouched] = useState(false)
  const state = US_STATES.find((st) => st.code === code)
  const options = jurisdictionsFor(code)
  const dateMissing = touched && !registeredOn

  const changeState = (next: string) => {
    setCode(next)
    setJurisdictions([]) // jurisdictions belong to the previous state
  }

  const save = () => {
    setTouched(true)
    if (!state || !registeredOn) return
    onSave({
      id: `reg-${code}-${Date.now()}`,
      code,
      name: state.name,
      registeredOn,
      jurisdictions: jurisdictions.filter((j) => j.name),
    })
  }

  const fieldClass = FIELD

  const fields = (
        <div className={`space-y-6 ${asModal ? '' : 'max-w-2xl'}`}>
          <div className={`grid ${asModal ? 'grid-cols-[166px_1fr]' : 'grid-cols-[12rem_1fr]'} items-center gap-4`}>
            <label htmlFor="reg-state" className="text-[14px] leading-[18px] text-[#4c526c]">
              State
            </label>
            <select id="reg-state" value={code} onChange={(e) => changeState(e.target.value)} className={fieldClass}>
              {available.map((st) => (
                <option key={st.code} value={st.code}>
                  {st.name}
                </option>
              ))}
            </select>

            <label htmlFor="reg-date" className="flex items-center gap-[5px] text-[14px] leading-[18px] text-[#4c526c]">
              Registration Date
              <span className="text-[20px] font-medium leading-[20.8px] text-[#d6141d]" aria-hidden="true">
                *
              </span>
            </label>
            <div>
              <input
                id="reg-date"
                type="date"
                value={registeredOn}
                onChange={(e) => setRegisteredOn(e.target.value)}
                aria-invalid={dateMissing}
                className={`${fieldClass} ${dateMissing ? 'border-red-500' : ''}`}
              />
              {dateMissing && <p className="mt-1 text-xs text-red-600">Enter the registration date.</p>}
            </div>
          </div>

          <div>
            <h2 className="text-sm font-semibold text-gray-900">Local Tax Registration Details</h2>
            <p className="mt-1 text-sm text-gray-600">
              If your business is registered with local tax authorities in the state of {state?.name}, add those details
              below.
            </p>

            <div className="mt-3 overflow-hidden rounded-lg border border-gray-200">
              <table className="w-full text-left">
                <thead className="border-b border-gray-200 bg-gray-50">
                  <tr>
                    <th scope="col" className="w-1/2 px-4 py-2.5 text-xs font-medium text-gray-500">Local jurisdiction</th>
                    <th scope="col" className="px-4 py-2.5 text-xs font-medium text-gray-500">Tax registration date</th>
                    <th scope="col" className="w-10 px-2"><span className="sr-only">Remove</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  {jurisdictions.map((j, i) => (
                    <tr key={i}>
                      <td className="px-4 py-2">
                        <select
                          aria-label="Local jurisdiction"
                          value={j.name}
                          onChange={(e) =>
                            setJurisdictions((prev) => prev.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)))
                          }
                          className={fieldClass}
                        >
                          {options.map((o) => (
                            <option key={o} value={o}>
                              {o}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-4 py-2">
                        <input
                          type="date"
                          aria-label="Tax registration date"
                          value={j.registeredOn}
                          onChange={(e) =>
                            setJurisdictions((prev) =>
                              prev.map((x, k) => (k === i ? { ...x, registeredOn: e.target.value } : x)),
                            )
                          }
                          className={fieldClass}
                        />
                      </td>
                      <td className="px-2 py-2">
                        <button
                          onClick={() => setJurisdictions((prev) => prev.filter((_, k) => k !== i))}
                          aria-label="Remove jurisdiction"
                          className={`${BTN_ICON} hover:text-red-500`}
                        >
                          <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true">
                            <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
                          </svg>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className={`px-4 py-3 ${jurisdictions.length ? 'border-t border-gray-200' : ''}`}>
                <button
                  onClick={() => setJurisdictions((prev) => [...prev, { name: options[0], registeredOn: '' }])}
                  className={`${BTN_GHOST} bg-gray-50 text-gray-800`}
                >
                  <svg viewBox="0 0 24 24" className="h-4 w-4 fill-blue-600" aria-hidden="true">
                    <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2Zm5 11h-4v4h-2v-4H7v-2h4V7h2v4h4v2Z" />
                  </svg>
                  Add Jurisdiction
                </button>
              </div>
            </div>
          </div>
        </div>
  )

  const actions = (
    <>
      <button onClick={save} disabled={!state} className={D_SAVE}>
        Save
      </button>
      <button onClick={onCancel} className={D_CANCEL}>
        Cancel
      </button>
    </>
  )

  if (asModal) {
    return (
      <Dialog titleId="new-registration-title" title="New Tax Registration" width="w-[640px]" onClose={onCancel} footer={actions}>
        <div className="max-h-[65vh] overflow-y-auto px-5 pb-5 pt-[18px]">
          <p className="text-[13px] leading-5 text-[#2d3145]">
            Direct tax is filed only in the states you are registered in.
            {registeredCodes.length === 0 ? ' Add your first registration to get started.' : ''}
          </p>
          <img src={FIG('dotted-divider.svg')} alt="" className="my-4 block h-px w-full" />
          {fields}
        </div>
      </Dialog>
    )
  }

  return (
    <div className="flex min-h-full flex-col bg-white">
      <div className="border-b border-gray-200 px-6 py-4">
        <h1 className="text-lg font-semibold text-gray-900">New Tax Registration Settings</h1>
      </div>
      <div className="flex-1 px-6 py-6">{fields}</div>
      <div className="sticky bottom-0 flex items-center gap-2 border-t border-gray-200 bg-white px-6 py-4">{actions}</div>
    </div>
  )
}

// ─── Tax Sections List (Middle Column) ────────────────
const TAX_SECTIONS = [
  { id: 'tax-rates', label: 'Tax Rates' },
  { id: 'tax-exemptions', label: 'Tax Exemptions' },
  { id: 'tax-authorities', label: 'Tax Authorities' },
  { id: 'tax-registration', label: 'Tax Registration' },
  { id: 'tax-settings', label: 'Tax Settings' },
  { id: 'direct-tax', label: 'Direct Return Filing', icon: '⚡' },
  { id: 'tax-automation', label: 'Tax Automation Settings' },
]

// ─── How setup works ──────────────────────────────────
const SETUP_STEPS: { title: string; short: string; description: string; icon: string; optional?: boolean }[] = [
  {
    title: 'Add your tax registrations',
    short: 'Tax registrations',
    description:
      'Add every state where your business is registered for tax. Direct Return Filing only files returns for the states you add here.',
    icon: 'M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7Zm0 9.5a2.5 2.5 0 0 1 0-5 2.5 2.5 0 0 1 0 5Z',
  },
  {
    title: 'Add business details',
    short: 'Business details',
    description:
      'Add your business address and the contact person, with their taxpayer ID number. Avalara files your returns under these details. You can skip this step.',
    optional: true,
    icon: 'M12 7V3H2v18h20V7H12ZM6 19H4v-2h2v2Zm0-4H4v-2h2v2Zm0-4H4V9h2v2Zm0-4H4V5h2v2Zm4 12H8v-2h2v2Zm0-4H8v-2h2v2Zm0-4H8V9h2v2Zm0-4H8V5h2v2Zm10 12h-8v-2h2v-2h-2v-2h2v-2h-2V9h8v10Zm-2-8h-2v2h2v-2Zm0 4h-2v2h2v-2Z',
  },
  {
    title: 'Connect to Avalara',
    short: 'Connect Avalara',
    description:
      'Accept the Zoho Books and Avalara terms to connect your account. Avalara is the certified partner that prepares and files your returns.',
    icon: 'M3.9 12c0-1.71 1.39-3.1 3.1-3.1h4V7H7c-2.76 0-5 2.24-5 5s2.24 5 5 5h4v-1.9H7c-1.71 0-3.1-1.39-3.1-3.1ZM8 13h8v-2H8v2Zm9-6h-4v1.9h4c1.71 0 3.1 1.39 3.1 3.1s-1.39 3.1-3.1 3.1h-4V17h4c2.76 0 5-2.24 5-5s-2.24-5-5-5Z',
  },
  {
    title: 'Sign the FPOA',
    short: 'Sign FPOA',
    description:
      'Review and sign the Funding Power of Attorney in Adobe Acrobat Sign. It authorizes Avalara to file returns and pay the tax due on your behalf.',
    icon: 'M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34c-.39-.39-1.02-.39-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z',
  },
  {
    title: 'Connect a bank account',
    short: 'Bank account',
    description:
      'Connect the bank account you named on the FPOA. Avalara debits it to pay the tax due on each return. Nothing is debited until a return is filed.',
    icon: 'M4 10h3v7H4v-7Zm6.5 0h3v7h-3v-7ZM2 19h20v3H2v-3Zm15-9h3v7h-3v-7ZM12 1 2 6v2h20V6L12 1Z',
  },
  {
    title: 'Choose forms for each state',
    short: 'Tax forms',
    description:
      'Pick the returns to file for each registered state. Available once the FPOA is signed, even before the bank account is connected; an optional tax questionnaire can suggest them for you.',
    icon: 'M14 2H6c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V8l-6-6Zm2 16H8v-2h8v2Zm0-4H8v-2h8v2Zm-3-5V3.5L18.5 9H13Z',
  },
]

// ─── How your tax is calculated ───────────────────────
const TAX_CALCULATION_FACTORS = [
  {
    id: 'registered',
    title: "Where You're Registered",
    body: 'Returns are filed only in the regions where you are registered and have nexus.',
  },
  {
    id: 'business',
    title: 'How Your Business Is Set Up',
    body: 'Your entity type — corporation, LLC, partnership or sole proprietorship — decides which return forms apply.',
  },
  {
    id: 'operate',
    title: 'Where You Operate',
    body: 'An office, employees or inventory in a region can add withholding and estimated-payment filings there.',
  },
]


// Light bulb from the design, rebuilt from its exported pieces.
function BulbIcon() {
  return (
    <span className="relative block h-[12.6px] w-[8.2px] flex-shrink-0" aria-hidden="true">
      <img src={FIG('bulb-mask.svg')} alt="" className="absolute left-0 top-0 h-[9.705px] w-[8.164px] max-w-none" />
      <img src={FIG('bulb-1.svg')} alt="" className="absolute left-[1.94px] top-[8.34px] h-[1.399px] w-[4.217px] max-w-none -rotate-[15deg]" />
      <img src={FIG('bulb-2.svg')} alt="" className="absolute left-[3.4px] top-[11.03px] h-[1.33px] w-[1.365px] max-w-none -rotate-[15deg]" />
      <img src={FIG('bulb-3.svg')} alt="" className="absolute left-[1.9px] top-[9.17px] h-[2.753px] w-[4.365px] max-w-none" />
      <img src={FIG('bulb-4.svg')} alt="" className="absolute left-[2.51px] top-[2.1px] h-[4.179px] w-[3.163px] max-w-none -rotate-[15deg]" />
    </span>
  )
}

function TaxCalculationAccordion() {
  const [openId, setOpenId] = useState<string | null>(TAX_CALCULATION_FACTORS[0].id)
  return (
    <div>
      <p className="flex items-center gap-2 border-b border-[#e5e7eb] pb-[10px] text-[12px] font-semibold uppercase leading-4 tracking-[0.4px] text-[#9e4b03]">
        <BulbIcon />
        How your tax is calculated
      </p>
      <ul className="mt-[10px] border-l border-[#e5e7eb]">
        {TAX_CALCULATION_FACTORS.map((f) => {
          const open = openId === f.id
          return (
            <li key={f.id} className={`-ml-px border-l-2 ${open ? 'border-[#9e4b03]' : 'border-transparent'}`}>
              <button
                onClick={() => setOpenId(open ? null : f.id)}
                aria-expanded={open}
                aria-controls={`tax-factor-${f.id}`}
                className="flex w-full items-center gap-2 py-2 pl-3 text-left"
              >
                <img
                  src={FIG(open ? 'acc-open.svg' : 'acc-closed.svg')}
                  alt=""
                  className={`h-4 w-4 flex-shrink-0 ${open ? 'rotate-90' : ''}`}
                />
                <span className={`text-[14px] leading-5 ${open ? 'font-semibold text-[#2d3145]' : 'text-[#364153]'}`}>{f.title}</span>
              </button>
              {open && (
                <p id={`tax-factor-${f.id}`} className="pb-3 pl-9 pr-2 text-[13px] leading-5 text-[#4a5565]">
                  {f.body}
                </p>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

// Configure Direct Return Filing: what it is. The details open on the first visit only;
// on later visits they start collapsed.
function ConfigureCard({
  onSetUp,
  firstVisit,
  onSeen,
}: {
  onSetUp?: () => void
  firstVisit: boolean
  onSeen: () => void
}) {
  const [showDetails, setShowDetails] = useState(firstVisit)
  useEffect(() => {
    onSeen()
  }, [])
  return (
    <section aria-labelledby="configure-heading" className="overflow-hidden rounded-[8px] border border-[#e5e7eb] bg-white">
      <div className="flex items-center gap-[10px] py-[14px] pl-3 pr-4">
        <div className="flex h-[46px] w-[46px] flex-shrink-0 items-center justify-center rounded-[8px] border border-[#f0f5fc] bg-[#f7faff]">
          <img src={FIG('configure-icon.svg')} alt="" className="h-5 w-[16.3px]" />
        </div>
        <div className="min-w-0 flex-1 pt-[2px]">
          <h2 id="configure-heading" className="text-[16px] font-semibold leading-6 text-[#101828]">
            Configure Direct Return Filing
          </h2>
          <p className="mt-[2px] flex flex-wrap items-center gap-x-1 text-[12px] leading-4 text-[#4a5565]">
            Set up automatic direct tax calculation by integrating with Zoho Books or Avalara.
            <button
              onClick={() => setShowDetails((v) => !v)}
              aria-expanded={showDetails}
              aria-controls="direct-tax-details"
              className="inline-flex items-center gap-1 font-medium text-[#155dfc] hover:underline"
            >
              {showDetails ? 'Hide details' : 'Show details'}
              <img src={FIG('link-chevron.svg')} alt="" className={`h-3.5 w-3.5 ${showDetails ? 'rotate-180' : ''}`} />
            </button>
          </p>
        </div>
        {onSetUp && (
          <button onClick={onSetUp} className={`${D_SAVE} px-3`}>
            Set up Direct Return Filing
          </button>
        )}
      </div>

      {showDetails && (
        <div
          id="direct-tax-details"
          className="grid grid-cols-[minmax(0,525px)_352px] justify-between gap-x-6 border-t border-[#e5e7eb] pb-5 pl-3 pr-[22px] pt-5"
        >
          <div>
            <p className="border-b border-[#e5e7eb] pb-[10px] text-[12px] font-semibold uppercase leading-4 tracking-[0.4px] text-[#282b3d]">
              What you get
            </p>
            <ul className="mt-[11px] flex flex-col gap-[5px]">
              {DIRECT_TAX_CARD_BENEFITS.map((benefit, i) => (
                <li key={benefit} className={`flex items-start gap-[10px] ${i === 2 ? '' : 'pt-[6px]'}`}>
                  <span className="mt-[7px] h-[5px] w-[5px] flex-shrink-0 rounded-full bg-[#1c3466] opacity-20" aria-hidden="true" />
                  <span className="max-w-[437px] text-[13px] leading-5 text-[#3a3e53]">{benefit}</span>
                </li>
              ))}
            </ul>
          </div>
          <TaxCalculationAccordion />
        </div>
      )}
    </section>
  )
}

// ─── Direct Return Filing add-on ──────────────────────
// Filing is paid per return: each filed return uses one credit from the add-on.
const PRICE_PER_FILING = 25
const LOW_CREDITS = 3
const ADDON_PACKS = [10, 25, 50].map((credits) => ({ credits, price: credits * PRICE_PER_FILING, note: '' }))
const usd = (n: number) => `$${n.toLocaleString('en-US')}`

interface AddonState {
  availed: boolean
  credits: number
  // Credits in the current pack, for the meter.
  total: number
}

function CreditsBanner({ addon, onRenew }: { addon: AddonState; onRenew: () => void }) {
  const { credits, total } = addon
  const empty = credits === 0
  const low = !empty && credits <= LOW_CREDITS
  const pct = total ? Math.round((credits / total) * 100) : 0
  return (
    <section aria-label="Direct Return Filing add-on credits" className="overflow-hidden rounded-[8px] border border-[#e5e7eb] bg-white">
      <div className="flex items-center gap-4 px-4 py-3">
        <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-[8px] bg-[#f0fcf7] text-[#197B55]">
          <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
            <ellipse cx="12" cy="6" rx="7" ry="3" />
            <path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6" />
          </svg>
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] leading-5 text-[#4a5565]">
            Available credits{' '}
            <span className={`text-[15px] font-semibold ${empty ? 'text-[#d6141d]' : low ? 'text-[#9e4b03]' : 'text-[#101828]'}`}>
              {credits}
            </span>
            <span className="text-[#6a6e85]"> / {total} returns</span>
          </p>
          <div
            role="meter"
            aria-label="Credits left"
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={credits}
            className="mt-2 h-1.5 w-full max-w-[420px] overflow-hidden rounded-full bg-[#eef0f6]"
          >
            <div
              className={`h-full rounded-full transition-[width] duration-300 ${empty ? 'bg-[#d6141d]' : low ? 'bg-[#e8890c]' : 'bg-[#22A06B]'}`}
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
        <button onClick={onRenew} className={`${D_CANCEL} flex-shrink-0 font-medium text-[#2762D9]`}>
          Renew add-on
        </button>
      </div>
      {(low || empty) && (
        <div
          role="status"
          className={`flex items-center gap-2 border-t px-4 py-2 text-[12px] leading-5 ${
            empty ? 'border-[#fbd5d5] bg-[#fef3f2] text-[#b42318]' : 'border-[#fbe3c7] bg-[#fffaf3] text-[#9e4b03]'
          }`}
        >
          <img src={FIG('warning.svg')} alt="" className="h-3.5 w-3.5" />
          {empty
            ? 'Credits used up. Returns can’t be filed until you renew the add-on.'
            : `Only ${credits} credit${credits !== 1 ? 's' : ''} left. Renew the add-on, or filings can’t be made once credits run out.`}
        </div>
      )}
    </section>
  )
}

function AddonPurchaseModal({
  mode,
  onPurchase,
  onClose,
}: {
  mode: 'avail' | 'renew'
  onPurchase: (credits: number) => void
  onClose: () => void
}) {
  const [pack, setPack] = useState(0)
  return (
    <Dialog
      titleId="addon-title"
      title={mode === 'avail' ? 'Avail Direct Return Filing add-on' : 'Renew Direct Return Filing add-on'}
      onClose={onClose}
      footer={
        <>
          <button onClick={() => onPurchase(ADDON_PACKS[pack].credits)} className={D_SAVE}>
            Pay {usd(ADDON_PACKS[pack].price)}
          </button>
          <button onClick={onClose} className={D_CANCEL}>
            Cancel
          </button>
        </>
      }
    >
      <div className="px-5 pb-6 pt-[18px]">
        <p className="text-[13px] leading-5 text-[#2d3145]">
          Each return Avalara files uses one credit. Pick a credit pack{mode === 'renew' ? '; unused credits carry over' : ''}.
        </p>
        <fieldset className="mt-4 flex flex-col gap-2">
          <legend className="sr-only">Credit pack</legend>
          {ADDON_PACKS.map((p, i) => (
            <label
              key={p.credits}
              className={`flex cursor-pointer items-center gap-3 rounded-[8px] border px-4 py-3 has-focus-visible:ring-2 has-focus-visible:ring-[#2762D9]/30 ${
                pack === i ? 'border-[#2762D9] bg-[#f7faff]' : 'border-[#e9eaf5] hover:border-[#d7d9e8]'
              }`}
            >
              <input type="radio" name="addon-pack" checked={pack === i} onChange={() => setPack(i)} className="sr-only" />
              <RadioDot checked={pack === i} />
              <span className="flex-1 text-[14px] leading-5 text-[#1e2939]">
                <span className="font-medium">{p.credits} returns</span>
                <span className="ml-2 text-[12px] text-[#6a6e85]">{usd(Math.round(p.price / p.credits))} per return</span>
              </span>
              {p.note && <span className="rounded-[4px] bg-[#f0fcf7] px-1.5 text-[12px] font-medium leading-5 text-[#197B55]">{p.note}</span>}
              <span className="w-16 text-right text-[14px] font-semibold text-[#101828]">{usd(p.price)}</span>
            </label>
          ))}
        </fieldset>
      </div>
    </Dialog>
  )
}

// Shown over the blurred page when the add-on isn't availed.
function AddonEmptyState({ onAvail }: { onAvail: () => void }) {
  return (
    <div className="absolute inset-0 z-20 flex items-start justify-center bg-white/40 px-6 pt-24">
      <div className="w-[520px] max-w-full rounded-[12px] border border-[#e5e7eb] bg-white px-10 py-9 text-center shadow-[0_24px_60px_rgba(28,35,62,0.16)]">
        <svg viewBox="0 0 160 110" className="mx-auto h-[110px] w-[160px]" aria-hidden="true">
          <ellipse cx="80" cy="100" rx="58" ry="6" fill="#eef0f6" />
          <rect x="40" y="14" width="66" height="82" rx="6" fill="#fff" stroke="#d7dcef" strokeWidth="2" />
          <rect x="50" y="28" width="34" height="5" rx="2.5" fill="#c9d6f5" />
          <rect x="50" y="40" width="46" height="4" rx="2" fill="#e5e9f5" />
          <rect x="50" y="50" width="40" height="4" rx="2" fill="#e5e9f5" />
          <rect x="50" y="60" width="44" height="4" rx="2" fill="#e5e9f5" />
          <rect x="50" y="76" width="22" height="8" rx="4" fill="#2762D9" opacity=".15" />
          <circle cx="112" cy="70" r="20" fill="#2762D9" />
          <text x="112" y="77" textAnchor="middle" fontSize="20" fontWeight="700" fill="#fff" fontFamily="Inter, sans-serif">
            $
          </text>
          <circle cx="128" cy="30" r="4" fill="#ffd166" />
          <circle cx="30" cy="40" r="3" fill="#c9d6f5" />
        </svg>
        <h1 className="mt-5 text-[20px] font-semibold leading-7 text-[#101828]">File direct tax returns with Avalara</h1>
        <h2 className="mt-2 text-[14px] font-normal leading-[22px] text-[#4a5565]">
          Get the Direct Return Filing add-on and Avalara prepares and files your state income and franchise tax returns. You pay{' '}
          {usd(PRICE_PER_FILING)} for each return filed.
        </h2>
        <button onClick={onAvail} className={`${D_SAVE} mt-6 px-4`}>
          Avail add-on
        </button>
      </div>
    </div>
  )
}

// Blurs the page underneath and puts the empty state on top.
function AddonGate({ availed, onAvail, children }: { availed: boolean; onAvail: () => void; children: React.ReactNode }) {
  if (availed) return <>{children}</>
  return (
    <div className="relative min-h-full">
      <div aria-hidden="true" inert className="pointer-events-none select-none blur-[3px]">
        {children}
      </div>
      <AddonEmptyState onAvail={onAvail} />
    </div>
  )
}

// Prototype-only controls, bottom-left.
function AddonSimulator({ availed, onChange, onFile }: { availed: boolean; onChange: (availed: boolean) => void; onFile: () => void }) {
  const opts = [
    { v: true, label: 'Add-on availed' },
    { v: false, label: 'Add-on not availed' },
  ]
  return (
    <div className="fixed bottom-4 left-4 z-[60] w-[208px] rounded-[10px] bg-[#1c1f2e] p-3 text-white shadow-[0_12px_32px_rgba(0,0,0,0.3)]">
      <p className="text-[10px] font-semibold uppercase tracking-[0.8px] text-white/50">Simulator</p>
      <div role="radiogroup" aria-label="Add-on simulator" className="mt-2 flex flex-col gap-1">
        {opts.map((o) => (
          <button
            key={o.label}
            role="radio"
            aria-checked={availed === o.v}
            onClick={() => onChange(o.v)}
            className={`flex items-center gap-2 rounded-[6px] px-2 py-1.5 text-left text-[12px] ${
              availed === o.v ? 'bg-white/15 font-medium' : 'text-white/70 hover:bg-white/10'
            }`}
          >
            <span className={`h-2.5 w-2.5 rounded-full ${availed === o.v ? 'border-[3px] border-[#5b9bff] bg-white' : 'border border-white/40'}`} />
            {o.label}
          </button>
        ))}
      </div>
      {availed && (
        <button onClick={onFile} className="mt-2 w-full rounded-[6px] border border-white/20 px-2 py-1.5 text-[12px] text-white/90 hover:bg-white/10">
          File a return (−1 credit)
        </button>
      )}
    </div>
  )
}

// First page: what Direct Return Filing is, and the steps before connecting.
function DirectTaxOverviewPage({
  setupDone,
  hasRegistrations,
  onAddRegistration,
  onAddBusinessDetails,
  onConnect,
  configureFirstVisit,
  onConfigureSeen,
  banner,
}: {
  banner?: React.ReactNode
  setupDone: boolean[]
  hasRegistrations: boolean
  onAddRegistration: () => void
  onAddBusinessDetails: () => void
  onConnect: () => void
  configureFirstVisit: boolean
  onConfigureSeen: () => void
}) {
  return (
    <div>
      <PageHeader>
        <h1 className="text-[18px] font-medium leading-6 text-[#222536]">Direct Return Filing</h1>
      </PageHeader>
      <div className="space-y-5 p-5">
        {banner}
        <ConfigureCard
          onSetUp={hasRegistrations ? onConnect : undefined}
          firstVisit={configureFirstVisit}
          onSeen={onConfigureSeen}
        />
        <SetupProgressCard
          done={setupDone}
          buttons={{
            0: { label: 'Add Tax Registration', onClick: onAddRegistration, variant: 'primary' },
            1: { label: 'Add Business Details', onClick: onAddBusinessDetails, variant: 'secondary' },
            2: { label: 'Connect Avalara', onClick: onConnect, variant: 'primary' },
          }}
        />
      </div>
    </div>
  )
}

// ─── Taxes column and content area ────────────────────
function DirectTaxSettings({
  selectedSection,
  onSelectSection,
  showRegistrationTab,
  directTaxPage,
  registrationPage,
}: {
  selectedSection: string
  onSelectSection: (id: string) => void
  showRegistrationTab: boolean
  directTaxPage: React.ReactNode
  registrationPage: React.ReactNode
}) {
  const sections = TAX_SECTIONS.filter((s) => s.id !== 'tax-registration' || showRegistrationTab)
  return (
    <>
      <nav aria-label="Taxes" className="flex w-[240px] flex-shrink-0 flex-col overflow-y-auto border-r border-[#e9eaf5]">
        <h2 className="px-5 pb-[10px] pt-5 text-[18px] font-medium leading-6 text-[#222536]">Taxes</h2>
        <ul className="pt-[10px]">
          {sections.map((s) => {
            const active = s.id === selectedSection
            return (
              <li key={s.id}>
                <button
                  onClick={() => onSelectSection(s.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`flex w-full items-center border-y px-5 py-[6px] text-left text-[13px] leading-5 text-[#222536] ${
                    active ? 'border-[#e9eaf5] bg-[#fafafc] font-medium' : 'border-transparent hover:bg-[#fafafc]'
                  }`}
                >
                  {s.label}
                </button>
              </li>
            )
          })}
        </ul>
      </nav>

      <div className="min-w-0 flex-1 overflow-y-auto">
        {selectedSection === 'direct-tax' ? (
          directTaxPage
        ) : selectedSection === 'tax-registration' ? (
          registrationPage
        ) : (
          <div>
            <PageHeader>
              <h1 className="text-[18px] font-medium leading-6 text-[#222536]">
                {TAX_SECTIONS.find((s) => s.id === selectedSection)?.label}
              </h1>
            </PageHeader>
            <p className="p-5 text-[13px] text-[#6a6e85]">
              This section is coming soon. Select "Direct Return Filing" to configure your tax settings.
            </p>
          </div>
        )}
      </div>
    </>
  )
}

// ─── App Wrapper ──────────────────────────────────────
// `headerSlot` lets the version switcher sit in the top banner next to Close Settings.
// ─── Out-of-scope clicks ──────────────────────────────
// A control is part of the prototype when React wired a handler to it (or to a
// close ancestor, for wrappers that handle their children's clicks).
const HANDLER_PROPS = ['onClick', 'onMouseDown', 'onPointerDown', 'onChange', 'onInput', 'onKeyDown']

function reactProps(el: Element): Record<string, unknown> | undefined {
  const key = Object.keys(el).find((k) => k.startsWith('__reactProps$'))
  return key ? (el as unknown as Record<string, Record<string, unknown>>)[key] : undefined
}

function isOutsidePrototype(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false
  const el = target.closest('button, a, [role="button"], [role="tab"], [role="menuitem"], input, select, textarea, label')
  if (!el || (el as HTMLButtonElement).disabled) return false
  if (el.tagName === 'LABEL' || el.hasAttribute('aria-current')) return false
  if (el.tagName === 'A' && (el as HTMLAnchorElement).getAttribute('href')?.replace('#', '')) return false
  if ((el as HTMLButtonElement).type === 'submit' && el.closest('form')) return false
  if (el.closest('label') && el.matches('input[type="checkbox"], input[type="radio"]')) return false
  let node: Element | null = el
  for (let depth = 0; node && depth < 4; depth++, node = node.parentElement) {
    const props = reactProps(node)
    if (props && HANDLER_PROPS.some((h) => typeof props[h] === 'function')) return false
  }
  return true
}

export default function AppCanonical({ headerSlot }: { headerSlot?: React.ReactNode } = {}) {
  const [appPage, setAppPage] = useState<AppPage>('overview')
  // Settings (where Direct Return Filing is set up) or the Books module (where its returns are filed).
  const [view, setView] = useState<'settings' | 'module'>('settings')
  const [modulePage, setModulePage] = useState<ModulePage>('returns')
  const openDirectTaxSettings = () => {
    setSelectedSection('direct-tax')
    setView('settings')
  }
  const [selectedSection, setSelectedSection] = useState('direct-tax')
  const [showAvalaraModal, setShowAvalaraModal] = useState(false)
  const [fpoaStatus, setFpoaStatus] = useState<FpoaStatus>('idle')
  // Tax registrations are the source of truth for which states Direct Tax files in.
  const [registrations, setRegistrations] = useState<TaxRegistration[]>([])
  const [taxForms, setTaxForms] = useState<Record<string, string[]>>({})
  const [savedQuestionnaire, setSavedQuestionnaire] = useState<QuestionnaireAnswers | null>(null)
  const [bankAccount, setBankAccount] = useState<BankAccount | null>(null)
  const [businessDetails, setBusinessDetails] = useState<BusinessDetails | null>(null)
  const [formAnswers, setFormAnswers] = useState<FormAnswers>({})
  const [showBusinessDetails, setShowBusinessDetails] = useState(false)
  const [showFirstRegistration, setShowFirstRegistration] = useState(false)
  // Opened from the setup steps: stay on the page after saving instead of jumping to the tab.
  const [stayAfterRegistration, setStayAfterRegistration] = useState(false)
  const hasRegistrations = registrations.length > 0
  // The Configure card's details open on the first visit only.
  const [configureSeen, setConfigureSeen] = useState(false)

  // The Tax Registration tab stays hidden until the first registration is saved from the modal.
  const openTaxRegistration = (fromSteps = false) => {
    if (hasRegistrations) {
      setSelectedSection('tax-registration')
      return
    }
    setStayAfterRegistration(fromSteps)
    setShowFirstRegistration(true)
  }

  const registeredRows: NexusRow[] = registrations.map((r) => ({
    id: r.code,
    state: r.name,
    stateCode: r.code,
    forms: taxForms[r.code] ?? [],
    registeredOn: r.registeredOn,
  }))

  const setupDone = [
    hasRegistrations,
    businessDetails !== null,
    appPage === 'active',
    fpoaStatus === 'processing',
    bankAccount !== null,
    registeredRows.length > 0 && registeredRows.every((r) => r.forms.length > 0),
  ]

  const [toast, setToast] = useState<{ message: string; tone: 'success' | 'info' } | null>(null)
  const toastTimer = useRef<number | undefined>(undefined)
  const showToast = (message: string, tone: 'success' | 'info' = 'success') => {
    setToast({ message, tone })
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(null), 2500)
  }

  // Clicks on controls that aren't wired up (nav items, header icons, search…)
  // say so, instead of doing nothing.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (isOutsidePrototype(e.target)) {
        e.preventDefault()
        showToast('This is not a part of this prototype', 'info')
      }
    }
    document.addEventListener('click', onClick, true)
    return () => document.removeEventListener('click', onClick, true)
  }, [])

  const handleAvalaraConnect = () => {
    setShowAvalaraModal(false)
    setAppPage('active')
  }

  const handleFpoaSign = () => {
    setFpoaStatus('signing')
    setTimeout(() => setFpoaStatus('processing'), 1500)
  }

  // Answers fill in suggested forms for each nexus state.
  const handleQuestionnaireSubmit = (answers: QuestionnaireAnswers) => {
    const suggested = registeredRows.filter((r) => answers.nexus.includes(r.stateCode))
    setSavedQuestionnaire(answers)
    setTaxForms((prev) => ({
      ...prev,
      ...Object.fromEntries(suggested.map((r) => [r.stateCode, suggestFormsFor(answers, r.stateCode)])),
    }))
    showToast(`Suggested forms added for ${suggested.length} state${suggested.length !== 1 ? 's' : ''}`)
  }

  const handleSaveTaxForms = (code: string, forms: string[]) => {
    setTaxForms((prev) => ({ ...prev, [code]: forms }))
    showToast('Tax forms saved')
  }

  const handleRemoveTaxForms = (code: string) => {
    setTaxForms((prev) => ({ ...prev, [code]: [] }))
    showToast('Tax forms removed')
  }

  // Tax notices recorded against a return, by return id.
  const [notices, setNotices] = useState<Record<string, TaxNotice[]>>({})
  const handleCreateNotice = (returnId: string, notice: { title: string; reason: string }) => {
    const created: TaxNotice = { ...notice, id: `${returnId}:${Date.now()}`, createdAt: new Date(), status: 'Sent to Avalara' }
    setNotices((prev) => ({ ...prev, [returnId]: [created, ...(prev[returnId] ?? [])] }))
    showToast('Tax notice sent to Avalara')
  }

  // Direct Return Filing add-on: credits pay for each filed return.
  const DEFAULT_ADDON: AddonState = { availed: true, credits: 6, total: 10 }
  const [addon, setAddon] = useState<AddonState>(DEFAULT_ADDON)
  const [purchase, setPurchase] = useState<'avail' | 'renew' | null>(null)
  const [filedOn, setFiledOn] = useState<Record<string, string>>({})
  const today = () => new Date().toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: 'numeric' })
  // Uses one credit; returns false when there's none left.
  const spendCredit = () => {
    if (!addon.availed || addon.credits === 0) {
      showToast('No credits left. Renew the add-on to file returns.', 'info')
      return false
    }
    setAddon((a) => ({ ...a, credits: a.credits - 1 }))
    return true
  }
  const handleFileReturn = (returnId: string) => {
    if (!spendCredit()) return
    setFiledOn((prev) => ({ ...prev, [returnId]: today() }))
    showToast(`Return filed · ${usd(PRICE_PER_FILING)} credit used`)
  }
  const handleSimulatedFiling = () => {
    if (spendCredit()) showToast(`Return filed · ${usd(PRICE_PER_FILING)} credit used`)
  }
  const handlePurchase = (credits: number) => {
    const availing = purchase === 'avail'
    setAddon((a) =>
      availing ? { availed: true, credits, total: credits } : { availed: true, credits: a.credits + credits, total: a.credits + credits },
    )
    setPurchase(null)
    showToast(availing ? `Add-on availed · ${credits} credits added` : `Add-on renewed · ${credits} credits added`)
  }
  const handleSimulate = (availed: boolean) => setAddon(availed ? DEFAULT_ADDON : { availed: false, credits: 0, total: 0 })
  const creditsBanner = addon.availed ? <CreditsBanner addon={addon} onRenew={() => setPurchase('renew')} /> : null
  const addonOverlays = (
    <>
      <AddonSimulator availed={addon.availed} onChange={handleSimulate} onFile={handleSimulatedFiling} />
      {purchase && <AddonPurchaseModal mode={purchase} onPurchase={handlePurchase} onClose={() => setPurchase(null)} />}
    </>
  )

  const handleDisable = () => {
    setAppPage('overview')
    setFpoaStatus('idle')
    setBankAccount(null)
    setTaxForms({})
    setSavedQuestionnaire(null)
    showToast('Direct Return Filing disabled')
  }

  const toastEl = toast && (
    <div
      role="status"
      className={`fixed bottom-6 left-1/2 z-[70] flex -translate-x-1/2 items-center gap-2 rounded-[8px] px-4 py-2.5 text-[13px] text-white shadow-lg ${
        toast.tone === 'info' ? 'bg-black' : 'bg-[#222536]'
      }`}
    >
      {toast.tone === 'success' && (
        <svg viewBox="0 0 24 24" className="h-4 w-4 fill-[#4CCE9A]" aria-hidden="true">
          <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41L9 16.17z" />
        </svg>
      )}
      {toast.message}
    </div>
  )

  if (view === 'module') {
    const rowsWithForms = registeredRows.filter((r) => r.forms.length > 0)
    return (
      <>
        <BooksShell headerSlot={headerSlot} onOpenSettings={openDirectTaxSettings} page={modulePage} onNavigate={setModulePage}>
          {modulePage === 'home' ? (
            <HomeDashboard
              returns={appPage === 'active' ? returnsFor(rowsWithForms, filedOn) : []}
              setUp={appPage === 'active' && rowsWithForms.length > 0}
              fpoaSigned={fpoaStatus === 'processing'}
              onFile={() => setModulePage('returns')}
              onSetUp={openDirectTaxSettings}
            />
          ) : (
          <AddonGate availed={addon.availed} onAvail={() => setPurchase('avail')}>
            <DirectReturnsPage
              rows={rowsWithForms}
              setupState={appPage !== 'active' ? 'inactive' : rowsWithForms.length === 0 ? 'no-forms' : 'ready'}
              notices={notices}
              onCreateNotice={handleCreateNotice}
              onOpenSettings={openDirectTaxSettings}
              filedOn={filedOn}
              onFileReturn={handleFileReturn}
            />
          </AddonGate>
          )}
        </BooksShell>
        {addonOverlays}
        {toastEl}
      </>
    )
  }

  return (
    <div className="flex h-screen flex-col bg-[#f0f1fa] font-['Inter',sans-serif] text-[#222536]">
      <SettingsBanner headerSlot={headerSlot} onClose={() => setView('module')} />

      <div className="flex min-h-0 flex-1 gap-[2px] px-[2px] pt-[2px]">
        <aside className="w-[240px] flex-shrink-0 overflow-y-auto rounded-t-[12px] bg-white">
          <SettingsNav />
        </aside>
        <main className="flex min-w-0 flex-1 overflow-hidden rounded-t-[12px] bg-white">
          <DirectTaxSettings
            selectedSection={selectedSection}
            onSelectSection={setSelectedSection}
            showRegistrationTab={hasRegistrations}
            registrationPage={
              <TaxRegistrationSection
                registrations={registrations}
                onAdd={(r) => setRegistrations((prev) => [...prev, r])}
              />
            }
            directTaxPage={
              <AddonGate availed={addon.availed} onAvail={() => setPurchase('avail')}>
              {appPage === 'active' ? (
                <DirectTaxActivePage
                  rows={registeredRows}
                  setupDone={setupDone}
                  bankAccount={bankAccount}
                  onSaveBankAccount={setBankAccount}
                  fpoaStatus={fpoaStatus}
                  onFpoaSign={handleFpoaSign}
                  questionnaire={savedQuestionnaire}
                  onQuestionnaireSubmit={handleQuestionnaireSubmit}
                  taxForms={taxForms}
                  onSaveTaxForms={handleSaveTaxForms}
                  onRemoveTaxForms={handleRemoveTaxForms}
                  onDisable={handleDisable}
                  banner={creditsBanner}
                  onAddBusinessDetails={() => setShowBusinessDetails(true)}
                  formAnswers={formAnswers}
                  onSaveFormAnswers={(updates) => {
                    setFormAnswers((prev) => ({ ...prev, ...updates }))
                    showToast('Questionnaire answers saved')
                  }}
                />
              ) : (
                <DirectTaxOverviewPage
                  setupDone={setupDone}
                  hasRegistrations={hasRegistrations}
                  onAddRegistration={() => openTaxRegistration(true)}
                  onAddBusinessDetails={() => setShowBusinessDetails(true)}
                  onConnect={() => setShowAvalaraModal(true)}
                  configureFirstVisit={!configureSeen}
                  onConfigureSeen={() => setConfigureSeen(true)}
                  banner={creditsBanner}
                />
              )}
              </AddonGate>
            }
          />
        </main>
      </div>

      {/* Modals */}
      {showFirstRegistration && (
        <NewTaxRegistrationForm
          asModal
          registeredCodes={[]}
          onSave={(r) => {
            setRegistrations([r])
            setShowFirstRegistration(false)
            if (!stayAfterRegistration) setSelectedSection('tax-registration')
          }}
          onCancel={() => setShowFirstRegistration(false)}
        />
      )}

      {showBusinessDetails && (
        <BusinessDetailsModal
          initial={businessDetails}
          onSave={(d) => {
            setBusinessDetails(d)
            setShowBusinessDetails(false)
            showToast('Business details saved')
          }}
          onClose={() => setShowBusinessDetails(false)}
        />
      )}

      {showAvalaraModal && <AvalaraModal onConnect={handleAvalaraConnect} onCancel={() => setShowAvalaraModal(false)} />}

      {addonOverlays}
      {toastEl}
    </div>
  )
}

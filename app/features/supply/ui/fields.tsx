'use client'

import { useTranslations } from 'next-intl'

import { useState } from 'react'

import type { Reading } from '@/contracts/supply'

import type { useOptions } from '../api/supply'

import { READINGS } from '../model/supply'

// 几处表单共用的输入：读法、类型、最晚时间
export const fieldClass = 'flex flex-col gap-1 text-sm'
export const inputClass =
  'border-input bg-background h-8 rounded-lg border px-2.5 text-sm outline-none focus-visible:ring-3'

export function ReadingsField({
  value,
  onChange,
  name,
}: {
  value: Reading[]
  onChange: (next: Reading[]) => void
  name: string
}) {
  const t = useTranslations('supply.readings')
  return (
    <fieldset className={fieldClass}>
      <legend className="mb-1 font-medium">{t('label')}</legend>
      <div className="flex flex-wrap gap-3">
        {READINGS.map((reading) => (
          <label key={reading} className="flex items-center gap-1">
            <input
              type="checkbox"
              name={name}
              checked={value.includes(reading)}
              onChange={(e) =>
                onChange(
                  e.target.checked ? [...value, reading] : value.filter((r) => r !== reading),
                )
              }
            />
            {t(reading)}
          </label>
        ))}
      </div>
      {value.length === 0 ? <p role="alert">{t('required')}</p> : null}
    </fieldset>
  )
}

export function useDocType(initial: string, { data, isError }: ReturnType<typeof useOptions>) {
  const [selected, onChange] = useState(initial)
  const types = data?.doc_types ?? {}
  const groups = new Map<string, string[]>()
  for (const [type, group] of Object.entries(types)) {
    const list = groups.get(group) ?? []
    list.push(type)
    groups.set(group, list)
  }
  const value = !isError && Object.hasOwn(types, selected) ? selected : ''
  return { groups, value, onChange, isError }
}

export function DocTypeSelect({
  id,
  groups,
  value,
  onChange,
  isError,
}: { id: string } & ReturnType<typeof useDocType>) {
  const t = useTranslations('supply')
  if (isError) return <span role="alert">{t('failed')}</span>
  return (
    <select
      id={id}
      className={inputClass}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      required
    >
      {!value && <option value="">{t('selectType')}</option>}
      {Array.from(groups, ([cls, types]) => (
        <optgroup key={cls} label={t.has(`docClass.${cls}`) ? t(`docClass.${cls}`) : cls}>
          {types.map((type) => (
            <option key={type} value={type}>
              {t.has(`docType.${type}`) ? t(`docType.${type}`) : type}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  )
}

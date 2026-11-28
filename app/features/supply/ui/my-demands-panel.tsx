'use client'

import { useFormatter, useNow, useTranslations } from 'next-intl'
import { useRef, useState } from 'react'

import { Button } from '@/components/ui/button'
import type { Demand, DemandItem } from '@/contracts/supply'

import { DEMANDS_PAGE_SIZE, useCancelDemand, useDemands, useRetryItem } from '../api/supply'
import {
  awaitingReceipt,
  canRetry,
  deadlineIso,
  defaultDeadlineLocal,
  keyText,
  newIdempotencyKey,
  receiptSummary,
} from '../model/supply'
import { useErrorText } from './error-text'

// 我的需求（SDD 0045 第 2.5 节）：本人名下的全部需求单，能看、取消、再试一次
export function MyDemandsPanel({ csrfToken }: { csrfToken: string }) {
  const t = useTranslations('supply')
  const [offset, setOffset] = useState(0)
  const demands = useDemands(offset)
  const now = useNow({ updateInterval: 60_000 }).getTime()
  if (demands.isPending) return <p role="status">{t('loading')}</p>
  if (demands.isError) return <p role="alert">{t('failed')}</p>
  if (offset === 0 && demands.data.length === 0) return <p role="status">{t('demands.none')}</p>
  return (
    <>
      <ul className="flex flex-col gap-4" aria-label={t('demands.title')}>
        {demands.data.slice(0, DEMANDS_PAGE_SIZE).map((demand) => (
          <DemandCard key={demand.demand_id} demand={demand} csrfToken={csrfToken} now={now} />
        ))}
      </ul>
      {offset > 0 || demands.data.length > DEMANDS_PAGE_SIZE ? (
        <div className="flex gap-2">
          <Button
            variant="outline"
            disabled={!offset}
            onClick={() => setOffset(offset - DEMANDS_PAGE_SIZE)}
          >
            {t('demands.previous')}
          </Button>
          <Button
            variant="outline"
            disabled={demands.data.length <= DEMANDS_PAGE_SIZE}
            onClick={() => setOffset(offset + DEMANDS_PAGE_SIZE)}
          >
            {t('demands.next')}
          </Button>
        </div>
      ) : null}
    </>
  )
}

function DemandCard({ demand, csrfToken, now }: { demand: Demand; csrfToken: string; now: number }) {
  const t = useTranslations('supply')
  const format = useFormatter()
  const errorText = useErrorText()
  const cancel = useCancelDemand(csrfToken)
  const when = (at: string) =>
    format.dateTime(new Date(at), { dateStyle: 'medium', timeStyle: 'short' })
  return (
    <li className="rounded-lg border p-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-medium">{t(`status.${demand.status}`)}</span>
        <span className="text-muted-foreground">{t(`proposer.${demand.proposer}`)}</span>
        <span className="text-muted-foreground">
          {t('demands.createdAt', { at: when(demand.created_at) })}
        </span>
        {demand.deadline ? (
          <span className="text-muted-foreground">
            {t('demands.deadline', { at: when(demand.deadline) })}
          </span>
        ) : null}
        <span className="flex-1" />
        {demand.items.some(awaitingReceipt) ? (
          <Button
            variant="outline"
            size="sm"
            disabled={cancel.isPending}
            onClick={() => cancel.mutate(demand.demand_id)}
          >
            {t('demands.cancel')}
          </Button>
        ) : null}
      </div>
      {demand.note ? <p className="mt-1 text-sm">{demand.note}</p> : null}
      {cancel.isError ? <p role="alert">{errorText(cancel.error)}</p> : null}
      <ul className="mt-3 flex flex-col gap-2">
        {demand.items.map((item) => (
          <ItemRow key={item.item_id} item={item} csrfToken={csrfToken} now={now} />
        ))}
      </ul>
    </li>
  )
}

function ItemRow({ item, csrfToken, now }: { item: DemandItem; csrfToken: string; now: number }) {
  const t = useTranslations('supply')
  const errorText = useErrorText()
  const retry = useRetryItem(csrfToken)
  const [requestedDate, setRequestedDate] = useState('')
  const pending = useRef<{ deadline: string; idempotencyKey: string } | null>(null)
  const { materials, notTaken, failedLinks } = receiptSummary(item.receipt)

  function retryItem() {
    const deadline = deadlineIso(requestedDate || defaultDeadlineLocal(new Date()))
    if (!deadline || Date.parse(deadline) <= Date.now()) return
    if (!pending.current || Date.parse(pending.current.deadline) <= Date.now()) {
      pending.current = { deadline, idempotencyKey: newIdempotencyKey() }
    }
    retry.mutate(
      { itemId: item.item_id, ...pending.current },
      {
        onSuccess: () => {
          pending.current = null
        },
      },
    )
  }
  return (
    <li className="flex flex-col gap-1 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-xs">{item.url ?? keyText(item.key)}</span>
        <span>{t(`status.${item.status}`)}</span>
        {item.reason && t.has(`reason.${item.reason}`) ? (
          <span className="text-muted-foreground">{t(`reason.${item.reason}`)}</span>
        ) : null}
        {item.retry_of ? (
          <span className="text-muted-foreground">{t('demands.retryOf')}</span>
        ) : null}
        {materials ? (
          <span className="text-muted-foreground">
            {t('demands.materials', { count: materials })}
          </span>
        ) : null}
        {notTaken ? (
          <span className="text-muted-foreground">
            {t('demands.notTaken', { count: notTaken })}
          </span>
        ) : null}
        {canRetry(item.status) ? (
          <>
            <label>
              {t('demands.retryDeadline')}
              <input
                type="datetime-local"
                value={requestedDate}
                disabled={retry.isPending}
                onChange={(e) => {
                  setRequestedDate(e.target.value)
                  pending.current = null
                }}
              />
            </label>
            <Button
              variant="outline"
              size="xs"
              disabled={
                retry.isPending || Boolean(requestedDate && Date.parse(requestedDate) <= now)
              }
              onClick={retryItem}
            >
              {t('demands.retry')}
            </Button>
          </>
        ) : null}
      </div>
      {failedLinks.length ? (
        <ul aria-label={t('demands.failedLinks')}>
          {failedLinks.map(({ url, reason }, index) => (
            <li key={index}>
              {url} · {t.has(`reason.${reason}`) ? t(`reason.${reason}`) : reason}
            </li>
          ))}
        </ul>
      ) : null}
      {retry.isSuccess ? (
        <p role="status">
          {retry.data.demand
            ? t('demands.retried')
            : t('new.alreadyReady', { count: retry.data.already_ready.length })}
        </p>
      ) : null}
      {retry.isError ? <p role="alert">{errorText(retry.error)}</p> : null}
    </li>
  )
}

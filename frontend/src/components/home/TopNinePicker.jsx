import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, Image as ImageIcon, Search } from 'lucide-react'
import { motion } from 'framer-motion'

const BATCH_SIZE = 12
const COVER_FALLBACK = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="240" height="360"%3E%3Crect width="100%25" height="100%25" fill="%2310182b"/%3E%3Cpath d="M60 70h120v190H60zM120 70v190" fill="none" stroke="%2334d058" stroke-width="12"/%3E%3C/svg%3E'
const coverError = (event) => { if (event.currentTarget.src !== COVER_FALLBACK) event.currentTarget.src = COVER_FALLBACK }

export default function TopNinePicker({ anchor, entries, pending, onPending, onConfirm, pickerRef }) {
  const [search, setSearch] = useState('')
  const [position, setPosition] = useState(null)
  const [visibleCount, setVisibleCount] = useState(BATCH_SIZE)
  const gridRef = useRef(null)
  const loadMoreRef = useRef(null)
  const query = search.trim().toLocaleLowerCase('es')
  const filtered = useMemo(() => entries.filter((entry) => !query || entry.title.toLocaleLowerCase('es').includes(query)
    || entry.romajiTitle?.toLocaleLowerCase('es').includes(query)), [entries, query])
  const visible = filtered.slice(0, visibleCount)
  const hasMore = visibleCount < filtered.length
  const positioned = position !== null

  useEffect(() => {
    const root = gridRef.current
    const target = loadMoreRef.current
    if (!root || !target || !hasMore) return undefined
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setVisibleCount((current) => Math.min(filtered.length, current + BATCH_SIZE))
    }, { root, rootMargin: '260px 0px' })
    observer.observe(target)
    return () => observer.disconnect()
  }, [filtered.length, hasMore, positioned, visibleCount])

  useLayoutEffect(() => {
    const place = () => {
      if (!anchor) return
      const rect = anchor.getBoundingClientRect()
      const width = Math.min(560, window.innerWidth - 24)
      const height = Math.min(640, window.innerHeight - 24)
      const gap = 16
      const margin = 12
      const opensLeft = rect.right + gap + width > window.innerWidth - margin
      const left = opensLeft ? Math.max(margin, rect.left - gap - width) : Math.min(window.innerWidth - width - margin, rect.right + gap)
      const top = Math.max(margin, Math.min(window.innerHeight - height - margin, rect.top + rect.height / 2 - height / 2))
      const connectorY = Math.max(20, Math.min(height - 20, rect.top + rect.height / 2 - top))
      setPosition({ height, left, opensLeft, top, width, connectorY })
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [anchor])

  if (!position) return null
  return createPortal(<motion.div ref={pickerRef} style={{ height: position.height, left: position.left, top: position.top, width: position.width, '--connector-y': `${position.connectorY}px` }} className={`top-nine-picker${position.opensLeft ? ' opens-left' : ''}`} onPointerDown={(event) => {
    if (!event.target.closest('.top-nine-candidate')) onPending(null)
  }} initial={{ opacity: 0, scale: .94, x: position.opensLeft ? 12 : -12 }} animate={{ opacity: 1, scale: 1, x: 0 }} exit={{ opacity: 0, scale: .95 }} transition={{ duration: .18, ease: 'easeOut' }}>
    <label className="top-nine-search"><Search /><input value={search} onChange={(event) => {
      setSearch(event.target.value)
      setVisibleCount(BATCH_SIZE)
      gridRef.current?.scrollTo({ top: 0 })
    }} placeholder="Buscar en tu biblioteca…" autoFocus /></label>
    <div className="top-nine-picker-grid" ref={gridRef}>
      {visible.map((entry, index) => <motion.div className={`top-nine-candidate${pending?.id === entry.id ? ' selected' : ''}`} key={entry.id} initial={{ opacity: 0, y: 10, scale: .97 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: .18, delay: Math.min(index % BATCH_SIZE, 5) * .018, ease: 'easeOut' }}>
        <button type="button" className="top-nine-candidate-cover" title={entry.title} aria-label={`Seleccionar ${entry.title}`} onClick={() => onPending(pending?.id === entry.id ? null : entry)}>
          <img src={entry.coverImage || COVER_FALLBACK} onError={coverError} alt="" loading="lazy" decoding="async" />
        </button>
        {pending?.id === entry.id && <button type="button" className="top-nine-confirm-cover" onClick={() => onConfirm(entry)} aria-label={`Confirmar ${entry.title}`}><Check /></button>}
      </motion.div>)}
      {hasMore && <div className="top-nine-load-more" ref={loadMoreRef} aria-hidden="true" />}
      {!filtered.length && <div className="top-nine-picker-empty"><ImageIcon /><span>No hay obras que coincidan.</span></div>}
    </div>
  </motion.div>, document.body)
}

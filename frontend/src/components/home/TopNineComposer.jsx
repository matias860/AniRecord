import useModalFocus from '../../lib/useModalFocus.js'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { RotateCcw, Send, X } from 'lucide-react'
import { AnimatePresence, motion } from 'framer-motion'
import { useDispatch, useSelector } from 'react-redux'
import { publishTopNine } from '../../features/topNine/topNineSlice.js'
import { backdropMotion, modalMotion } from '../../lib/motionVariants.js'
import TopNinePicker from './TopNinePicker.jsx'
import TopNineSlot from './TopNineSlot.jsx'
import './TopNine.css'

const EMPTY = Array(9).fill(null)

function restoreSlots(library, mine, draftKey) {
  const byId = new Map(library.map((entry) => [entry.id, entry]))
  let ids = []
  try { ids = JSON.parse(window.localStorage.getItem(draftKey) || '[]') } catch { ids = [] }
  if (!ids.length && mine) ids = mine.selections.map((entry) => entry.libraryEntryId)
  return EMPTY.map((_, index) => byId.get(ids[index]) || null)
}

function matchesPrompt(entry, prompt) {
  if (prompt.requiresStarted && entry.trackingStatus === 'PLANNED') return false
  if (prompt.mediaType && entry.mediaType !== prompt.mediaType) return false
  if (prompt.format && entry.mediaFormat?.toUpperCase() !== prompt.format.toUpperCase()) return false
  if (!prompt.genre) return true
  return entry.genres?.split('|').some((genre) => genre.trim().toLowerCase() === prompt.genre.toLowerCase())
}

export default function TopNineComposer({ prompt, mine, onClose }) {
  const dialogRef = useModalFocus(true)
  const dispatch = useDispatch()
  const library = useSelector((state) => state.library.items)
  const userId = useSelector((state) => state.auth.userId)
  const publishing = useSelector((state) => state.topNine.publishStatus === 'loading')
  const draftKey = `anirecord:top-nine:${userId}:${prompt.key}`
  const [slots, setSlots] = useState(() => restoreSlots(library, mine, draftKey))
  const [activeSlot, setActiveSlot] = useState(null)
  const [activeAnchor, setActiveAnchor] = useState(null)
  const [pending, setPending] = useState(null)
  const pickerRef = useRef(null)
  const slotsRef = useRef(slots)

  useEffect(() => {
    slotsRef.current = slots
  }, [slots])

  useEffect(() => {
    const ids = slots.map((entry) => entry?.id ?? null)
    if (ids.some(Boolean)) window.localStorage.setItem(draftKey, JSON.stringify(ids))
    else window.localStorage.removeItem(draftKey)
  }, [draftKey, slots])

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key !== 'Escape' || publishing) return
      if (activeSlot !== null) { setActiveSlot(null); setActiveAnchor(null); setPending(null) } else onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [activeSlot, onClose, publishing])

  useEffect(() => {
    if (activeSlot === null) return undefined
    const onPointerDown = (event) => {
      if (pickerRef.current?.contains(event.target) || event.target.closest('.top-nine-slot-shell')) return
      setActiveSlot(null)
      setActiveAnchor(null)
      setPending(null)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [activeSlot])

  const eligible = useMemo(() => library.filter((entry) => matchesPrompt(entry, prompt)), [library, prompt])
  const completed = slots.filter(Boolean).length
  const pickerEntries = useMemo(() => {
    if (activeSlot === null) return []
    const used = new Set(slots.map((entry, index) => index === activeSlot ? null : entry?.id).filter(Boolean))
    return eligible.filter((entry) => !used.has(entry.id))
  }, [activeSlot, eligible, slots])
  const openSlot = useCallback((index, anchor) => {
    setActiveSlot((current) => {
      const closing = current === index
      setActiveAnchor(closing ? null : anchor)
      setPending(closing ? null : slotsRef.current[index])
      return closing ? null : index
    })
  }, [])
  const removeSlot = useCallback((index) => {
    setSlots((current) => current.map((value, position) => position === index ? null : value))
    setActiveSlot((current) => {
      if (current !== index) return current
      setActiveAnchor(null)
      setPending(null)
      return null
    })
  }, [])
  const confirm = useCallback((entry) => {
    setSlots((current) => current.map((value, index) => index === activeSlot ? entry : value))
    setActiveSlot(null)
    setActiveAnchor(null)
    setPending(null)
  }, [activeSlot])
  const reset = () => {
    setSlots([...EMPTY])
    setActiveSlot(null)
    setActiveAnchor(null)
    setPending(null)
  }
  const publish = async () => {
    if (completed !== 9) return
    try {
      await dispatch(publishTopNine(slots.map((entry) => entry.id))).unwrap()
      window.localStorage.removeItem(draftKey)
      onClose()
    } catch { /* El toast global presenta el error. */ }
  }

  return createPortal(<motion.div {...backdropMotion} className="top-nine-modal-backdrop" onPointerDown={(event) => {
    if (event.target === event.currentTarget && !publishing && activeSlot === null) onClose()
  }}>
  <motion.section {...modalMotion} ref={dialogRef} className="top-nine-composer" role="dialog" aria-modal="true" aria-labelledby="top-nine-composer-title">
    <button className="top-nine-close" type="button" onClick={onClose} disabled={publishing} aria-label="Cerrar el 3×3"><X /></button>
    <header>
      <span className="eyebrow">Consigna quincenal</span>
      <h2 id="top-nine-composer-title">{prompt.title}</h2>
      <p>{prompt.description}</p>
      {(prompt.genre || prompt.format || prompt.mediaType) && <small>{prompt.genre ? `Solo obras de ${prompt.genre}` : prompt.format ? `Solo formato ${prompt.format}` : prompt.mediaType === 'ANIME' ? 'Solo anime' : 'Solo manga'} · {eligible.length} disponibles</small>}
    </header>
    <div className="top-nine-builder">
      {slots.map((entry, index) => <TopNineSlot active={activeSlot === index} entry={entry} index={index} key={index} onOpen={openSlot} onRemove={removeSlot} />)}
    </div>
    <AnimatePresence>{activeSlot !== null && <TopNinePicker key={activeSlot} anchor={activeAnchor} entries={pickerEntries} pending={pending} onPending={setPending} onConfirm={confirm} pickerRef={pickerRef} />}</AnimatePresence>
    {eligible.length < 9 && <p className="top-nine-warning">Esta consigna necesita nueve obras compatibles y actualmente tenés {eligible.length}.</p>}
    <footer>
      <button type="button" className="top-nine-reset" onClick={reset} disabled={!completed || publishing}><RotateCcw /> Resetear</button>
      <span>{completed} / 9</span>
      <button type="button" className="primary-button" onClick={publish} disabled={completed !== 9 || publishing}><Send /> {publishing ? 'Publicando…' : mine ? 'Actualizar publicación' : 'Publicar'}</button>
    </footer>
  </motion.section>
  </motion.div>, document.body)
}

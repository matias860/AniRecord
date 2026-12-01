import { memo } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Plus, X } from 'lucide-react'

const COVER_FALLBACK = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="240" height="360"%3E%3Crect width="100%25" height="100%25" fill="%2310182b"/%3E%3Cpath d="M60 70h120v190H60zM120 70v190" fill="none" stroke="%2334d058" stroke-width="12"/%3E%3C/svg%3E'
const coverError = (event) => { if (event.currentTarget.src !== COVER_FALLBACK) event.currentTarget.src = COVER_FALLBACK }

function TopNineSlot({ active, entry, index, onOpen, onRemove }) {
  return <div className={`top-nine-slot-shell${active ? ' active' : ''}`}>
    <button type="button" className={`top-nine-slot${entry ? ' filled' : ''}`} onClick={(event) => onOpen(index, event.currentTarget)} aria-label={entry ? `Cambiar ${entry.title}` : `Elegir obra para el espacio ${index + 1}`}>
      <AnimatePresence mode="wait" initial={false}>
        {entry
          ? <motion.img key={entry.id} src={entry.coverImage || COVER_FALLBACK} onError={coverError} alt={entry.title} initial={{ opacity: 0, scale: .88 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: .76, y: 18, rotate: -3 }} transition={{ duration: .24, ease: 'easeInOut' }} />
          : <motion.span className="top-nine-empty" key="empty" initial={{ opacity: 0, scale: .8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: .8 }} transition={{ duration: .2 }}><Plus /><small>{index + 1}</small></motion.span>}
      </AnimatePresence>
    </button>
    {entry && <button type="button" className="top-nine-remove" onClick={() => onRemove(index)} aria-label={`Quitar ${entry.title}`}><X /></button>}
  </div>
}

export default memo(TopNineSlot)

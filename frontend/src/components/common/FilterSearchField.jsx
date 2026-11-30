import { Search, X } from 'lucide-react'

export default function FilterSearchField({ className = '', label, value, onChange, maxLength }) {
  return <label className={`filter-search-field ${className}`.trim()} data-field-label="Buscar">
    <Search aria-hidden="true" />
    <input
      aria-label={label}
      value={value}
      maxLength={maxLength}
      onChange={(event) => onChange(event.target.value)}
      placeholder="Título..."
      autoComplete="off"
    />
    {value && <button className="filter-search-clear" type="button" aria-label="Limpiar búsqueda" onClick={() => onChange('')}><X /></button>}
  </label>
}

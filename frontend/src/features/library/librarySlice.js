import { createAsyncThunk, createSlice } from '@reduxjs/toolkit'
import apiClient from '../../api/apiClient.js'
import { fetchPersonFavorites } from '../favorites/favoritesSlice.js'

export const fetchLibrary = createAsyncThunk(
  'library/fetchAll',
  async (filters = {}, { signal }) => {
    const params = Object.fromEntries(
      Object.entries(filters).filter(([, value]) => value),
    )
    const { data } = await apiClient.get('/library', { params, signal })
    return data
  },
  {
    condition: (_, { getState }) => getState().library.status !== 'loading',
  },
)

export const addToLibrary = createAsyncThunk(
  'library/add',
  async ({ anilistId, trackingStatus = 'PLANNED' }) => {
    const { data } = await apiClient.post('/library', { anilistId, trackingStatus })
    return data
  },
)

export const updateLibraryEntry = createAsyncThunk(
  'library/update',
  async ({ id, changes }) => {
    const { data } = await apiClient.patch(`/library/${id}`, changes)
    return data
  },
)

export const incrementProgress = createAsyncThunk(
  'library/increment',
  async (id) => {
    const { data } = await apiClient.post(`/library/${id}/progress/increment`)
    return data
  },
  {
    condition: (id, { getState }) => !getState().library.pendingIncrements[id],
  },
)

export const removeFromLibrary = createAsyncThunk(
  'library/remove',
  async (id) => {
    await apiClient.delete(`/library/${id}`)
    return id
  },
)

export const synchronizeAniListLibrary = createAsyncThunk(
  'library/synchronizeAniList',
  async (_, { dispatch }) => {
    const { data } = await apiClient.post('/library/import/anilist')
    await Promise.all([
      dispatch(fetchLibrary()).unwrap(),
      dispatch(fetchPersonFavorites(true)).unwrap(),
    ])
    return data
  },
)

const replaceEntry = (state, entry) => {
  const index = state.items.findIndex((item) => item.id === entry.id)
  if (index >= 0) state.items[index] = entry
  else state.items.unshift(entry)
}

const librarySlice = createSlice({
  name: 'library',
  initialState: {
    items: [], status: 'idle', mutationStatus: 'idle', syncStatus: 'idle', syncResult: null, error: null, pendingIncrements: {},
    filters: { mediaType: 'ANIME', trackingStatus: 'ALL', search: '', year: '', season: '', genre: [], country: '', format: '', releaseStatus: '', score: '' },
  },
  reducers: {
    setLibraryMediaType: (state, action) => {
      if (state.filters.mediaType !== action.payload) state.filters.format = ''
      state.filters.mediaType = action.payload
      if (action.payload === 'MANGA') state.filters.season = ''
      else state.filters.country = ''
    },
    setLibraryTrackingStatus: (state, action) => { state.filters.trackingStatus = action.payload },
    setLibraryFilter: (state, action) => { state.filters[action.payload.key] = action.payload.value },
    resetLibraryFilters: (state) => {
      state.filters.search = ''; state.filters.year = ''; state.filters.season = ''
      state.filters.genre = []; state.filters.country = ''; state.filters.format = ''; state.filters.releaseStatus = ''; state.filters.score = ''
    },
    resetLibraryAdvancedFilters: (state) => {
      state.filters.year = ''; state.filters.season = ''; state.filters.genre = []
      state.filters.country = ''; state.filters.format = ''; state.filters.releaseStatus = ''; state.filters.score = ''
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchLibrary.pending, (state, action) => {
        state.status = 'loading'
        state.error = null
        state.requestId = action.meta.requestId
      })
      .addCase(fetchLibrary.fulfilled, (state, action) => {
        if (state.requestId !== action.meta.requestId) return
        state.status = 'succeeded'
        state.items = action.payload
      })
      .addCase(fetchLibrary.rejected, (state, action) => {
        if (state.requestId !== action.meta.requestId || action.meta.aborted) return
        state.status = 'failed'
        state.error = action.error.message
      })
      .addCase(removeFromLibrary.fulfilled, (state, action) => {
        state.mutationStatus = 'succeeded'
        state.items = state.items.filter((item) => item.id !== action.payload)
      })
      .addCase(incrementProgress.pending, (state, action) => {
        const item = state.items.find((entry) => entry.id === action.meta.arg)
        if (!item) return
        state.mutationStatus = 'loading'
        state.error = null
        state.pendingIncrements[item.id] = { requestId: action.meta.requestId, progress: item.progress }
        item.progress = Number(item.progress || 0) + 1
      })
      .addCase(incrementProgress.fulfilled, (state, action) => {
        const pending = state.pendingIncrements[action.meta.arg]
        if (!pending || pending.requestId !== action.meta.requestId) return
        delete state.pendingIncrements[action.meta.arg]
        state.mutationStatus = Object.keys(state.pendingIncrements).length ? 'loading' : 'succeeded'
        replaceEntry(state, action.payload)
      })
      .addCase(incrementProgress.rejected, (state, action) => {
        const pending = state.pendingIncrements[action.meta.arg]
        if (!pending || pending.requestId !== action.meta.requestId) return
        const item = state.items.find((entry) => entry.id === action.meta.arg)
        if (item) item.progress = pending.progress
        delete state.pendingIncrements[action.meta.arg]
        state.mutationStatus = Object.keys(state.pendingIncrements).length ? 'loading' : 'failed'
        state.error = action.error.message
      })
      .addCase(synchronizeAniListLibrary.pending, (state) => {
        state.syncStatus = 'loading'
        state.syncResult = null
        state.error = null
      })
      .addCase(synchronizeAniListLibrary.fulfilled, (state, action) => {
        state.syncStatus = 'succeeded'
        state.syncResult = action.payload
      })
      .addCase(synchronizeAniListLibrary.rejected, (state, action) => {
        state.syncStatus = 'failed'
        state.error = action.error.message
      })
      .addMatcher(
        (action) =>
          [addToLibrary.pending.type, updateLibraryEntry.pending.type, removeFromLibrary.pending.type].includes(action.type),
        (state) => {
          state.mutationStatus = 'loading'
          state.error = null
        },
      )
      .addMatcher(
        (action) =>
          [addToLibrary.fulfilled.type, updateLibraryEntry.fulfilled.type].includes(action.type),
        (state, action) => {
          state.mutationStatus = 'succeeded'
          replaceEntry(state, action.payload)
        },
      )
      .addMatcher(
        (action) =>
          [addToLibrary.rejected.type, updateLibraryEntry.rejected.type, removeFromLibrary.rejected.type].includes(action.type),
        (state, action) => {
          state.mutationStatus = 'failed'
          state.error = action.error.message
        },
      )
  },
})

export const { resetLibraryAdvancedFilters, resetLibraryFilters, setLibraryFilter, setLibraryMediaType, setLibraryTrackingStatus } = librarySlice.actions
export default librarySlice.reducer

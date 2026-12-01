import { createAsyncThunk, createSlice } from '@reduxjs/toolkit'
import apiClient from '../../api/apiClient.js'

export function shouldFetchCurrentTopNine({ viewerKey = 'guest', force = false } = {}, state) {
  if (state.status === 'loading' && state.requestViewerKey === viewerKey) return false
  return force || state.viewerKey !== viewerKey || !state.fetchedAt || Date.now() - state.fetchedAt > 2 * 60 * 1000
}

export const fetchCurrentTopNine = createAsyncThunk(
  'topNine/fetchCurrent',
  async () => {
    const { data } = await apiClient.get('/top-nine')
    return data
  },
  {
    condition: ({ viewerKey = 'guest', force = false } = {}, { getState }) => {
      return shouldFetchCurrentTopNine({ viewerKey, force }, getState().topNine)
    },
  },
)

export const publishTopNine = createAsyncThunk(
  'topNine/publish',
  async (libraryEntryIds) => {
    const { data } = await apiClient.post('/top-nine', { libraryEntryIds })
    return data
  },
)

const topNineSlice = createSlice({
  name: 'topNine',
  initialState: {
    prompt: null, mine: null, submissions: [], status: 'idle', publishStatus: 'idle', error: null,
    fetchedAt: null, viewerKey: null, requestViewerKey: null, requestId: null,
  },
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchCurrentTopNine.pending, (state, action) => {
        state.status = 'loading'
        state.error = null
        state.requestId = action.meta.requestId
        state.requestViewerKey = action.meta.arg?.viewerKey ?? 'guest'
      })
      .addCase(fetchCurrentTopNine.fulfilled, (state, action) => {
        if (state.requestId !== action.meta.requestId) return
        state.status = 'succeeded'
        state.prompt = action.payload.prompt
        state.mine = action.payload.mine
        state.submissions = action.payload.submissions
        state.fetchedAt = Date.now()
        state.viewerKey = state.requestViewerKey
        state.requestViewerKey = null
        state.requestId = null
      })
      .addCase(fetchCurrentTopNine.rejected, (state, action) => {
        if (state.requestId !== action.meta.requestId) return
        state.status = 'failed'
        state.error = action.error.message
        state.requestViewerKey = null
        state.requestId = null
      })
      .addCase(publishTopNine.pending, (state) => { state.publishStatus = 'loading'; state.error = null })
      .addCase(publishTopNine.fulfilled, (state, action) => {
        state.publishStatus = 'succeeded'
        state.mine = action.payload
        state.submissions = [action.payload, ...state.submissions.filter((entry) => entry.userId !== action.payload.userId)]
        state.fetchedAt = Date.now()
      })
      .addCase(publishTopNine.rejected, (state, action) => {
        state.publishStatus = 'failed'
        state.error = action.error.message
      })
  },
})

export default topNineSlice.reducer

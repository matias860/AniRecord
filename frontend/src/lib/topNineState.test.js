import test from 'node:test'
import assert from 'node:assert/strict'
import topNineReducer, { fetchCurrentTopNine, shouldFetchCurrentTopNine } from '../features/topNine/topNineSlice.js'

const response = (mine) => ({ prompt: { key: 'period' }, mine, submissions: mine ? [mine] : [] })

test('descarta una respuesta anónima si la sesión cambió mientras cargaba', () => {
  let state = topNineReducer(undefined, fetchCurrentTopNine.pending('guest-request', { viewerKey: 'guest' }))
  state = topNineReducer(state, fetchCurrentTopNine.pending('user-request', { viewerKey: 'user:7' }))
  state = topNineReducer(state, fetchCurrentTopNine.fulfilled(response(null), 'guest-request', { viewerKey: 'guest' }))

  assert.equal(state.status, 'loading')
  assert.equal(state.requestViewerKey, 'user:7')

  const mine = { id: 12, userId: 7, selections: [] }
  state = topNineReducer(state, fetchCurrentTopNine.fulfilled(response(mine), 'user-request', { viewerKey: 'user:7' }))

  assert.equal(state.status, 'succeeded')
  assert.equal(state.viewerKey, 'user:7')
  assert.deepEqual(state.mine, mine)
})

test('una sesión nueva no reutiliza el resultado del invitado', () => {
  const guestState = {
    ...topNineReducer(undefined, { type: 'init' }),
    status: 'succeeded',
    fetchedAt: Date.now(),
    viewerKey: 'guest',
  }
  assert.equal(shouldFetchCurrentTopNine({ viewerKey: 'user:7' }, guestState), true)
})
